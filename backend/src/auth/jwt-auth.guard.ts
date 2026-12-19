import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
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

export type AuthenticatedRequest = Request & {
  user?: AccessTokenPayload;
};

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly config: ConfigService,
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
    @Optional() private readonly integrationKeys?: IntegrationKeysService,
  ) {}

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
      
      // Verify session + membership in parallel (was 2 sequential DB trips
      // on every request). The previous access token is accepted inside the
      // 60s rotation-grace window so parallel tabs don't 401 after a refresh.
      const tokenHash = require('node:crypto').createHash('sha256').update(token).digest('hex');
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

      // Organization role is owned by OrganizationMembership. Refresh the
      // derived JWT claim so role changes take effect without stale sessions.
      request.user = {
        ...payload,
        role: membership.role,
        membershipId: membership.id,
        membershipStatus: membership.status,
        templateAdmin: membership.isTemplateAdmin || membership.role === OrgRole.ADMIN || membership.role === OrgRole.SUPER_ADMIN,
      };

      // Throttle lastSeenAt writes: at most once a minute per session
      // (was a DB write on EVERY authenticated request).
      if (Date.now() - new Date(session.lastSeenAt).getTime() > 60_000) {
        void this.prisma.session.update({ where: { id: session.id }, data: { lastSeenAt: new Date() } }).catch(() => undefined);
      }
      return true;
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        throw error;
      }
      throw new UnauthorizedException('Invalid token');
    }
  }
}
