import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { createHash } from 'node:crypto';
import { Request } from 'express';
import * as jwt from 'jsonwebtoken';
import { IS_PUBLIC_KEY } from './public.decorator';
import { AccessTokenPayload, JWT_SECRET_ENV } from './jwt.types';
import { PrismaService } from '../prisma/prisma.service';
import { OrgRole } from '@prisma/client';
import { Optional } from '@nestjs/common';
import { IntegrationKeysService } from '../integration-keys/integration-keys.service';
import { INTEGRATION_KEY_ACCESS, IntegrationKeyAccessRule } from '../integration-keys/integration-key-access.decorator';
import { isIntegrationKeyToken } from '../integration-keys/integration-key.crypto';
import { ForbiddenException } from '@nestjs/common';
import { impersonationAllows } from '../platform/platform-ops-logic';

export type AuthenticatedRequest = Request & {
  user?: AccessTokenPayload;
};

type CachedMembership = {
  id: string;
  role: OrgRole;
  status: string;
  isTemplateAdmin: boolean;
};

type CachedSessionMembership = {
  sessionId: string;
  lastSeenAtMs: number;
  membership: CachedMembership;
  /** Epoch ms after which the entry must be re-read from the DB. */
  freshUntilMs: number;
};

const DEFAULT_CACHE_TTL_MS = 5_000;
const MAX_CACHE_TTL_MS = 30_000;
const MAX_CACHE_ENTRIES = 5_000;

@Injectable()
export class JwtAuthGuard implements CanActivate {
  /**
   * Short-TTL cache of the session+membership DB lookup only.
   *
   * Every request still runs full JWT verification (signature + expiry)
   * BEFORE the cache is consulted, so an expired or forged token is never
   * served from cache. What is cached is "this exact token's session was
   * live and this membership was ACTIVE with this role", keyed by
   * sha256(token) + sub + org_id (+ membershipId when present), so an
   * entry can never answer for another user, tenant, or token — including
   * the previous token inside the rotation-grace window, which hashes
   * differently and gets its own entry.
   *
   * Trade-off, bounded by the TTL (default 5s, env
   * AUTH_GUARD_CACHE_TTL_MS, clamped 0..30s; 0 disables): a session
   * revocation/expiry, membership deactivation, or role change can take up to
   * one TTL to bite on already-issued tokens. Failures are never cached.
   * Callers that revoke in-process can drop entries immediately via
   * invalidateSessionCache().
   */
  private readonly cache = new Map<string, CachedSessionMembership>();
  private readonly inFlight = new Map<string, Promise<CachedSessionMembership>>();
  private readonly cacheTtlMs: number;

  constructor(
    private readonly config: ConfigService,
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
    @Optional() private readonly integrationKeys?: IntegrationKeysService,
  ) {
    const configured = Number(
      this.config.get<string>('AUTH_GUARD_CACHE_TTL_MS') ??
        process.env.AUTH_GUARD_CACHE_TTL_MS,
    );
    this.cacheTtlMs = Number.isFinite(configured) && configured >= 0
      ? Math.min(configured, MAX_CACHE_TTL_MS)
      : DEFAULT_CACHE_TTL_MS;
  }

  /**
   * Drop cached session/membership entries, e.g. right after an
   * in-process logout/revoke/role change. With no selector, clears all.
   */
  invalidateSessionCache(selector: { sub?: string; orgId?: string; jti?: string } = {}): void {
    if (!selector.sub && !selector.orgId && !selector.jti) {
      this.cache.clear();
      return;
    }
    for (const [key, entry] of this.cache) {
      const [, sub, orgId] = key.split(':');
      if (selector.sub && sub !== selector.sub) continue;
      if (selector.orgId && orgId !== selector.orgId) continue;
      if (selector.jti && entry.sessionId !== selector.jti) continue;
      this.cache.delete(key);
    }
  }

  private cacheKey(tokenHash: string, payload: AccessTokenPayload): string {
    return [tokenHash, payload.sub, payload.org_id, payload.membershipId ?? ''].join(':');
  }

  private async loadSessionMembership(
    token: string,
    payload: AccessTokenPayload,
  ): Promise<CachedSessionMembership> {
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const key = this.cacheKey(tokenHash, payload);

    if (this.cacheTtlMs > 0) {
      const cached = this.cache.get(key);
      if (cached && cached.freshUntilMs > Date.now()) return cached;
      if (cached) this.cache.delete(key);
      // Coalesce parallel bursts (presence + autosave + polling from
      // several tabs) into one DB round-trip per token.
      const pending = this.inFlight.get(key);
      if (pending) return pending;
    }

    const load = (async (): Promise<CachedSessionMembership> => {
      // Verify session + membership in parallel (was 2 sequential DB trips
      // on every request). The previous access token is accepted inside the
      // 60s rotation-grace window so parallel tabs don't 401 after a refresh.
      const [session, membership] = await Promise.all([
        this.prisma.session.findFirst({
          where: {
            id: payload.jti,
            userId: payload.sub,
            orgId: payload.org_id,
            revokedAt: null,
            OR: [
              { tokenHash, expiresAt: { gt: new Date() } },
              { prevTokenHash: tokenHash, prevTokenGraceUntil: { gt: new Date() } },
            ],
          },
          select: { id: true, lastSeenAt: true },
        }),
        this.prisma.organizationMembership.findFirst({
          where: {
            userId: payload.sub,
            organizationId: payload.org_id,
            status: 'ACTIVE',
            ...(payload.membershipId ? { id: payload.membershipId } : {}),
          },
          select: { id: true, role: true, status: true, isTemplateAdmin: true },
        }),
      ]);
      if (!session) throw new UnauthorizedException('Session is no longer valid');
      if (!membership) throw new UnauthorizedException('Organization membership is no longer active');

      const entry: CachedSessionMembership = {
        sessionId: session.id,
        lastSeenAtMs: new Date(session.lastSeenAt).getTime(),
        membership: {
          id: membership.id,
          role: membership.role,
          status: membership.status,
          isTemplateAdmin: membership.isTemplateAdmin,
        },
        freshUntilMs: Date.now() + this.cacheTtlMs,
      };
      if (this.cacheTtlMs > 0) {
        if (this.cache.size >= MAX_CACHE_ENTRIES) {
          // Evict oldest-inserted entries; expired ones go first is not
          // worth a scan on the hot path at this size.
          for (const oldest of this.cache.keys()) {
            this.cache.delete(oldest);
            if (this.cache.size < MAX_CACHE_ENTRIES) break;
          }
        }
        this.cache.set(key, entry);
      }
      return entry;
    })();

    if (this.cacheTtlMs > 0) {
      this.inFlight.set(key, load);
      void load
        .catch(() => undefined)
        .finally(() => {
          if (this.inFlight.get(key) === load) this.inFlight.delete(key);
        });
    }
    return load;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const header = request.headers.authorization;
    if (!header?.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing bearer token');
    }

    const bearer = header.slice('Bearer '.length).trim();
    if (isIntegrationKeyToken(bearer)) {
      if (!this.integrationKeys) throw new UnauthorizedException('Integration keys are not enabled');
      const rule = this.reflector.getAllAndOverride<IntegrationKeyAccessRule | undefined>(INTEGRATION_KEY_ACCESS, [
        context.getHandler(),
        context.getClass(),
      ]);
      request.user = await this.integrationKeys.authenticate(bearer, rule, request);
      return true;
    }

    const secret = this.config.get<string>(JWT_SECRET_ENV);
    if (!secret) {
      throw new UnauthorizedException('JWT is not configured');
    }

    const token = header.slice('Bearer '.length);
    try {
      const payload = jwt.verify(token, secret) as AccessTokenPayload;
      if (!payload.sub || !payload.org_id || !payload.jti) {
        throw new UnauthorizedException('Token is missing tenant claims');
      }
      
      // Impersonation tokens (§13.3): re-validate the imp claim against
      // its DB row on EVERY request — approval, timebox, mode and
      // revocation are enforced here, never trusted from the JWT alone.
      if (payload.imp) {
        const db = this.prisma as any;
        const row = db.impersonationSession
          ? await db.impersonationSession.findUnique({ where: { id: payload.imp.sid } }).catch(() => null)
          : null;
        if (
          !row ||
          row.status !== 'ACTIVE' ||
          row.staffUserId !== payload.imp.staffUserId ||
          row.orgId !== payload.org_id ||
          row.targetUserId !== payload.sub ||
          !row.expiresAt ||
          new Date(row.expiresAt) <= new Date()
        ) {
          throw new UnauthorizedException('Impersonation session is no longer active');
        }
        const path = (request.url ?? '').split('?')[0];
        if (!impersonationAllows(row.mode, request.method, path)) {
          throw new ForbiddenException({
            code: 'IMPERSONATION_FORBIDDEN',
            message:
              row.mode === 'WRITE'
                ? 'This action is forbidden during a support session'
                : 'Support session is read-only',
          });
        }
      }

      const entry = await this.loadSessionMembership(token, payload);
      const { sessionId, membership } = entry;

      // Organization role is owned by OrganizationMembership. Refresh the
      // derived JWT claim so role changes take effect without stale sessions
      // (within one cache TTL when the lookup above was cached).
      request.user = {
        ...payload,
        role: membership.role,
        membershipId: membership.id,
        membershipStatus: membership.status,
        templateAdmin: membership.isTemplateAdmin || membership.role === OrgRole.ADMIN || membership.role === OrgRole.SUPER_ADMIN,
      };

      // Throttle lastSeenAt writes: at most once a minute per session
      // (was a DB write on EVERY authenticated request).
      if (Date.now() - entry.lastSeenAtMs > 60_000) {
        // Mark before writing so parallel/cached requests in this TTL
        // window do not each fire the same update.
        entry.lastSeenAtMs = Date.now();
        void this.prisma.session.update({ where: { id: sessionId }, data: { lastSeenAt: new Date() } }).catch(() => undefined);
      }
      return true;
    } catch (error) {
      if (error instanceof UnauthorizedException || error instanceof ForbiddenException) {
        throw error;
      }
      throw new UnauthorizedException('Invalid token');
    }
  }
}
