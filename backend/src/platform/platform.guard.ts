import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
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

    const staff = await this.prisma.platformStaff.findUnique({
      where: { userId: user!.sub },
      select: {
        id: true,
        userId: true,
        role: true,
        status: true,
        user: { select: { email: true, name: true } },
      },
    });

    if (!staff || staff.status !== 'ACTIVE') deny();
    if (!canAccessPlatform(staff!.role, access)) deny();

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
