import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import type { AccessTokenPayload } from '../auth/jwt.types';
import {
  canAccessPlatform,
  type PlatformAccess,
  type PlatformRoleName,
} from './platform-roles';
import { ipAllowed, normalizeIpRules } from './platform-ops-logic';
import { ConfigService } from '@nestjs/config';
import { PlatformBootstrapService } from './platform-bootstrap.service';
import { Optional } from '@nestjs/common';
import * as jwt from 'jsonwebtoken';

export const PLATFORM_ACCESS_KEY = 'platform_access';

/** Declare which slice of the platform role matrix a route needs. */
export const PlatformAccessRequired = (access: PlatformAccess) =>
  SetMetadata(PLATFORM_ACCESS_KEY, access);

export type PlatformStaffContext = {
  staffId: string;
  userId: string;
  role: PlatformRoleName;
  email: string;
  name: string | null;
};

export type PlatformRequest = Request & {
  user?: AccessTokenPayload;
  platformStaff?: PlatformStaffContext;
};

export const PLATFORM_FORBIDDEN_CODE = 'FORBIDDEN_NOT_PLATFORM_STAFF';

/**
 * Server-side gate for every /platform/* route (plan §3.3).
 *
 * Runs after the global JwtAuthGuard. Access comes only from an ACTIVE
 * PlatformStaff row for the authenticated user — organization roles
 * (including SUPER_ADMIN) grant nothing here, integration keys (wdk_)
 * are rejected, and disabled staff are rejected. Hiding the UI is not
 * the security boundary; this guard is.
 */
@Injectable()
export class PlatformGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reflector: Reflector,
    @Optional() private readonly config?: ConfigService,
    @Optional() private readonly bootstrap?: PlatformBootstrapService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const access =
      this.reflector.getAllAndOverride<PlatformAccess | undefined>(
        PLATFORM_ACCESS_KEY,
        [context.getHandler(), context.getClass()],
      ) ?? 'read';

    const request = context.switchToHttp().getRequest<PlatformRequest>();
    const user = request.user;

    const deny = (): never => {
      throw new ForbiddenException({
        statusCode: 403,
        code: PLATFORM_FORBIDDEN_CODE,
        message: 'Platform staff access required',
      });
    };

    if (!user?.sub || user.integrationKey) deny();

    const findStaff = () => this.prisma.platformStaff.findUnique({
      where: { userId: user!.sub },
      select: {
        id: true,
        userId: true,
        role: true,
        status: true,
        ipAllowlist: true,
        mfaEnabledAt: true,
        user: { select: { email: true, name: true } },
      },
    });
    let staff: Awaited<ReturnType<typeof findStaff>>;
    try {
      staff = await findStaff();
    } catch {
      // e.g. platform_staff table not yet pushed to the production DB:
      // a clear 503, not an opaque 500 the UI renders as generic error.
      throw new ServiceUnavailableException({
        statusCode: 503,
        code: 'PLATFORM_NOT_READY',
        message: 'Platform administration is not ready yet; the backend deploy or database push has not completed.',
      });
    }
    if ((!staff || staff.status !== 'ACTIVE') && this.bootstrap) {
      // Owner bootstrap re-evaluation: account/env may have been set
      // after boot. Grants only the signed-in configured email.
      await this.bootstrap.evaluateForAuthenticatedUser(user!.sub);
      staff = await findStaff();
    }

    if (!staff || staff.status !== 'ACTIVE') deny();
    if (!canAccessPlatform(staff!.role, access)) deny();

    // Optional per-staff IP allowlist (§15): enforced whenever the staff
    // member configured rules; empty list = unrestricted.
    const ipRules = normalizeIpRules((staff as any).ipAllowlist);
    if (ipRules.length && !ipAllowed(request.ip, ipRules)) {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'PLATFORM_IP_NOT_ALLOWED',
        message: 'This IP address is not on your platform allowlist',
      });
    }

    // MFA step-up (§15): when PLATFORM_MFA_ENFORCEMENT=on, enrolled staff
    // must present the short-lived token issued by MFA verify. Default
    // off so enrollment can roll out before enforcement; the security
    // endpoints themselves stay reachable to enroll/verify.
    const enforcement =
      this.config?.get<string>('PLATFORM_MFA_ENFORCEMENT') ??
      process.env.PLATFORM_MFA_ENFORCEMENT;
    const path = (request.url ?? '').split('?')[0];
    const isSecurityPath = path.startsWith('/platform/operations/security');
    if (
      (enforcement === 'on' || enforcement === 'true' || enforcement === '1') &&
      (staff as any).mfaEnabledAt &&
      !isSecurityPath
    ) {
      const header = request.headers['x-platform-mfa-token'];
      const secret = this.config?.get<string>('JWT_SECRET') ?? process.env.JWT_SECRET;
      let ok = false;
      if (typeof header === 'string' && secret) {
        try {
          const payload = jwt.verify(header, secret) as any;
          ok = payload?.purpose === 'platform_mfa' && payload?.sub === staff!.userId;
        } catch {
          ok = false;
        }
      }
      if (!ok) {
        throw new ForbiddenException({
          statusCode: 403,
          code: 'PLATFORM_MFA_REQUIRED',
          message: 'MFA verification required for platform access',
        });
      }
    }

    request.platformStaff = {
      staffId: staff!.id,
      userId: staff!.userId,
      role: staff!.role,
      email: staff!.user.email,
      name: staff!.user.name,
    };

    // Throttled last-active stamp: fire and forget, never block the request.
    void this.prisma.platformStaff
      .updateMany({
        where: {
          id: staff!.id,
          OR: [
            { lastActiveAt: null },
            { lastActiveAt: { lt: new Date(Date.now() - 5 * 60_000) } },
          ],
        },
        data: { lastActiveAt: new Date() },
      })
      .catch(() => undefined);

    return true;
  }
}
