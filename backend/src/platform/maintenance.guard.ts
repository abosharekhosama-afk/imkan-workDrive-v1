import {
  CanActivate,
  ExecutionContext,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Request } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import {
  maintenanceBlocks,
  normalizeMaintenance,
  type MaintenanceState,
} from './platform-ops-logic';

/**
 * Maintenance mode enforcement (plan §14). Registered as a global guard
 * after JwtAuthGuard (PlatformModule is imported last). READ_ONLY blocks
 * customer writes; BLOCK_LOGIN blocks new logins. Platform staff routes
 * and payment webhooks are never blocked. Fails OPEN when the setting
 * cannot be read (e.g. before the migration is applied) so maintenance
 * plumbing can never take the platform down by itself.
 */
@Injectable()
export class MaintenanceGuard implements CanActivate {
  private cache: { value: MaintenanceState; at: number } | null = null;

  constructor(private readonly prisma: PrismaService) {}

  private async state(): Promise<MaintenanceState> {
    if (this.cache && Date.now() - this.cache.at < 15_000) return this.cache.value;
    let value: MaintenanceState;
    try {
      const row = await (this.prisma as any).platformSetting.findUnique({
        where: { key: 'maintenance_mode' },
      });
      value = normalizeMaintenance(row?.value);
    } catch {
      value = normalizeMaintenance(null);
    }
    this.cache = { value, at: Date.now() };
    return value;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request & { user?: any }>();
    const path = (request.url ?? '').split('?')[0];
    if (path.startsWith('/platform/') || path.startsWith('/billing/webhooks/')) return true;
    const state = await this.state();
    if (!maintenanceBlocks(state, request.method, path)) return true;
    // Active platform staff are exempt even outside /platform/*.
    const userId = request.user?.sub;
    if (userId && !request.user?.integrationKey) {
      const staff = await (this.prisma as any).platformStaff
        .findUnique({ where: { userId }, select: { status: true } })
        .catch(() => null);
      if (staff?.status === 'ACTIVE') return true;
    }
    throw new ServiceUnavailableException({
      code: 'MAINTENANCE_MODE',
      message: state.messageEn ?? 'Scheduled maintenance in progress',
      messageAr: state.messageAr,
      messageEn: state.messageEn,
      mode: state.mode,
      endsAt: state.endsAt,
    });
  }
}
