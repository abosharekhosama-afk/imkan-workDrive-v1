import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { writePlatformAudit } from './platform-audit';

/**
 * Safe first-owner bootstrap (plan Phase 1: "منح مالك أول بطريقة آمنة
 * موثقة").
 *
 * If PLATFORM_OWNER_EMAIL is set AND no active PLATFORM_OWNER exists yet
 * AND a user with that email already has an account, that user is granted
 * PLATFORM_OWNER once, audited as `platform_staff.bootstrap_grant`.
 * Idempotent: once any active owner exists this is a no-op, so leaving
 * the variable set cannot mint extra owners, and no email or credential
 * is hardcoded in code. Remove the variable after first boot anyway.
 */
@Injectable()
export class PlatformBootstrapService implements OnModuleInit {
  private readonly logger = new Logger(PlatformBootstrapService.name);

  constructor(private readonly prisma: PrismaService) {}

  async onModuleInit(): Promise<void> {
    try {
      const result = await this.bootstrapFirstOwner(
        process.env.PLATFORM_OWNER_EMAIL,
      );
      if (result === 'granted') {
        this.logger.log(
          'Platform owner bootstrapped from PLATFORM_OWNER_EMAIL; remove the variable now.',
        );
      } else if (result === 'user-not-found') {
        this.logger.warn(
          'PLATFORM_OWNER_EMAIL is set but no user with that email exists yet; no platform owner granted.',
        );
      }
    } catch (error) {
      // Never block application startup on bootstrap (e.g. migration not
      // applied yet); platform routes simply stay closed until it runs.
      this.logger.warn(
        `Platform owner bootstrap skipped: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  async bootstrapFirstOwner(
    emailRaw: string | undefined,
  ): Promise<
    'granted' | 'already-owner' | 'not-configured' | 'user-not-found'
  > {
    const email = emailRaw?.trim().toLowerCase();
    if (!email) return 'not-configured';

    const activeOwners = await this.prisma.platformStaff.count({
      where: { role: 'PLATFORM_OWNER', status: 'ACTIVE' },
    });
    if (activeOwners > 0) return 'already-owner';

    const user = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true },
    });
    if (!user) return 'user-not-found';

    const existing = await this.prisma.platformStaff.findUnique({
      where: { userId: user.id },
      select: { id: true, role: true, status: true },
    });

    await this.prisma.$transaction(async (tx) => {
      const staff = existing
        ? await tx.platformStaff.update({
            where: { id: existing.id },
            data: { role: 'PLATFORM_OWNER', status: 'ACTIVE' },
            select: { id: true },
          })
        : await tx.platformStaff.create({
            data: {
              userId: user.id,
              role: 'PLATFORM_OWNER',
              status: 'ACTIVE',
              grantedById: null,
            },
            select: { id: true },
          });
      await writePlatformAudit(
        tx,
        { userId: user.id, role: 'PLATFORM_OWNER' },
        {
          action: 'platform_staff.bootstrap_grant',
          targetType: 'platform_staff',
          targetId: staff.id,
          before: existing
            ? { role: existing.role, status: existing.status }
            : null,
          after: { userId: user.id, role: 'PLATFORM_OWNER', status: 'ACTIVE' },
          reason: 'First platform owner bootstrap via PLATFORM_OWNER_EMAIL',
        },
      );
    });
    return 'granted';
  }
}
