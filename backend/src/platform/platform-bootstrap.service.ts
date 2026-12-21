import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { writePlatformAudit } from './platform-audit';

export type BootstrapResult =
  | 'granted'
  | 'already-owner'
  | 'not-configured'
  | 'user-not-found'
  | 'email-mismatch';

const normalizeEmail = (value: unknown): string =>
  typeof value === 'string' ? value.trim().toLowerCase() : '';

/**
 * Safe platform-owner bootstrap via PLATFORM_OWNER_EMAIL.
 *
 * Evaluated at boot AND on authenticated platform access (PlatformGuard),
 * because the live failure mode was: account created / env set after the
 * boot that evaluated it, so /platform stayed denied forever. Rules:
 * - Configured and account emails are trimmed + compared case-insensitively.
 * - Boot grants only when no active owner exists yet.
 * - Authenticated access grants only the signed-in account whose email
 *   matches the configured value (recovery if its owner row is missing,
 *   disabled or demoted); no other account can be minted owner here.
 * - Idempotent: an already-active matching owner is a no-op; every
 *   actual grant is audited in the same transaction.
 * - Log lines state the outcome only, never the email value.
 * Remove PLATFORM_OWNER_EMAIL after the owner is granted.
 */
@Injectable()
export class PlatformBootstrapService implements OnModuleInit {
  private readonly logger = new Logger(PlatformBootstrapService.name);

  constructor(private readonly prisma: PrismaService) {}

  async onModuleInit(): Promise<void> {
    try {
      const result = await this.bootstrapFirstOwner(process.env.PLATFORM_OWNER_EMAIL);
      this.logResult('boot', result);
    } catch (error) {
      this.logger.warn(
        `Platform owner bootstrap skipped at boot: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  private logResult(where: string, result: BootstrapResult): void {
    if (result === 'granted') {
      this.logger.log(`Platform owner bootstrap (${where}): granted to the configured account; remove PLATFORM_OWNER_EMAIL now.`);
    } else if (result === 'user-not-found') {
      this.logger.warn(`Platform owner bootstrap (${where}): configured account does not exist yet; no owner granted. It will be re-evaluated on authenticated platform access.`);
    } else if (result === 'email-mismatch') {
      this.logger.warn(`Platform owner bootstrap (${where}): authenticated account does not match the configured owner email; no owner granted.`);
    } else if (result === 'already-owner') {
      this.logger.log(`Platform owner bootstrap (${where}): an active platform owner already exists; nothing granted.`);
    }
  }

  private async findUserByEmail(email: string) {
    const exact = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true },
    });
    if (exact) return exact;
    let rows: any[] = [];
    try {
      rows = await (this.prisma as any).$queryRawUnsafe(
        'SELECT id, email FROM users WHERE LOWER(TRIM(email)) = ? LIMIT 1',
        email,
      );
    } catch {
      rows = [];
    }
    return rows?.[0] ?? null;
  }

  private async grantOwner(user: { id: string }): Promise<BootstrapResult> {
    const existing = await this.prisma.platformStaff.findUnique({
      where: { userId: user.id },
      select: { id: true, role: true, status: true },
    });
    if (existing?.role === 'PLATFORM_OWNER' && existing.status === 'ACTIVE') return 'already-owner';
    await this.prisma.$transaction(async (tx) => {
      const staff = existing
        ? await tx.platformStaff.update({ where: { id: existing.id }, data: { role: 'PLATFORM_OWNER', status: 'ACTIVE' }, select: { id: true } })
        : await tx.platformStaff.create({ data: { userId: user.id, role: 'PLATFORM_OWNER', status: 'ACTIVE', grantedById: null }, select: { id: true } });
      await writePlatformAudit(tx, { userId: user.id, role: 'PLATFORM_OWNER' }, {
        action: 'platform_staff.bootstrap_grant',
        targetType: 'platform_staff',
        targetId: staff.id,
        before: existing ? { role: existing.role, status: existing.status } : null,
        after: { userId: user.id, role: 'PLATFORM_OWNER', status: 'ACTIVE' },
        reason: 'Platform owner bootstrap via PLATFORM_OWNER_EMAIL',
      });
    });
    return 'granted';
  }

  async bootstrapFirstOwner(emailRaw: string | undefined): Promise<BootstrapResult> {
    const email = normalizeEmail(emailRaw);
    if (!email) return 'not-configured';
    const activeOwners = await this.prisma.platformStaff.count({
      where: { role: 'PLATFORM_OWNER', status: 'ACTIVE' },
    });
    if (activeOwners > 0) return 'already-owner';
    const user = await this.findUserByEmail(email);
    if (!user) return 'user-not-found';
    return this.grantOwner(user);
  }

  async evaluateForAuthenticatedUser(
    userId: string,
    emailRaw: string | undefined = process.env.PLATFORM_OWNER_EMAIL,
  ): Promise<BootstrapResult> {
    const configured = normalizeEmail(emailRaw);
    if (!configured) return 'not-configured';
    try {
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, email: true },
      });
      if (!user) return 'user-not-found';
      if (normalizeEmail(user.email) !== configured) {
        this.logResult('authenticated access', 'email-mismatch');
        return 'email-mismatch';
      }
      const result = await this.grantOwner(user);
      this.logResult('authenticated access', result);
      return result;
    } catch (error) {
      this.logger.warn(
        `Platform owner bootstrap skipped on authenticated access: ${error instanceof Error ? error.message : String(error)}`,
      );
      return 'not-configured';
    }
  }
}
