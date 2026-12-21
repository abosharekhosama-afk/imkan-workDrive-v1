import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { runWithoutTenant } from '../auth/tenant-context';
import { writePlatformAudit, type PlatformActor } from './platform-audit';
import { clampPagination } from './platform-roles';
import { BillingService } from './billing.service';
import {
  SNAPSHOT_METRICS,
  crossedThresholds,
  dayStart,
  detectAbuseSignals,
  isUsageMetric,
  periodKeyFor,
  usagePercent,
} from './platform-ops-logic';

/**
 * Usage metering (plan §11): UsageEvent ingestion (hooks + API), daily
 * aggregation into UsageDaily (recomputable), total/per-org storage,
 * seats, API, AI and support counters, 70/90/100% threshold alerts
 * (once per threshold per period) and abuse signals for human review.
 * Prisma delegates are dynamic until the client is regenerated.
 */
@Injectable()
export class UsageService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly billing?: BillingService,
  ) {}

  private db(): any {
    return this.prisma as any;
  }
  private crossOrg<T>(fn: () => Promise<T>): Promise<T> {
    return runWithoutTenant(fn);
  }

  // ---------- ingestion ----------

  async recordEvent(actor: PlatformActor | null, input: any) {
    const orgId = String(input?.orgId ?? '').trim();
    if (!orgId) throw new BadRequestException('orgId is required');
    if (!isUsageMetric(input?.metricKey)) {
      throw new BadRequestException('metricKey is not a known usage metric');
    }
    let quantity: bigint;
    try {
      quantity = BigInt(input?.quantity ?? 0);
    } catch {
      throw new BadRequestException('quantity must be an integer');
    }
    if (quantity === 0n) throw new BadRequestException('quantity must be non-zero');
    return this.crossOrg(async () => {
      const org = await this.db().organization.findUnique({ where: { id: orgId }, select: { id: true } });
      if (!org) throw new NotFoundException('Organization not found');
      const idempotencyKey = input?.idempotencyKey ? String(input.idempotencyKey).slice(0, 160) : null;
      if (idempotencyKey) {
        const existing = await this.db().usageEvent.findUnique({ where: { idempotencyKey } });
        if (existing) return { event: serializeEvent(existing), duplicate: true };
      }
      const event = await this.db().usageEvent.create({
        data: {
          orgId,
          metricKey: input.metricKey,
          quantity,
          unit: String(input?.unit ?? 'count').slice(0, 20),
          sourceType: String(input?.sourceType ?? 'API').slice(0, 40),
          sourceId: input?.sourceId ? String(input.sourceId).slice(0, 120) : null,
          actorUserId: actor?.userId ?? null,
          metadata: input?.metadata ?? null,
          idempotencyKey,
          occurredAt: input?.occurredAt ? new Date(input.occurredAt) : new Date(),
        },
      });
      return { event: serializeEvent(event), duplicate: false };
    });
  }

  // ---------- snapshots / dashboard ----------

  /** Current counters for one org, from live tables + this month's events. */
  async orgSnapshot(orgId: string) {
    const monthStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1));
    const [org, quota, seats, files, folders, supportOpen, supportTotal, events] =
      await Promise.all([
        this.db().organization.findUnique({ where: { id: orgId }, select: { id: true, name: true } }),
        this.db().storageQuota.findUnique({ where: { orgId } }).catch(() => null),
        this.db().organizationMembership.count({ where: { organizationId: orgId, status: 'ACTIVE' } }),
        this.db().file.count({ where: { orgId, deletedAt: null } }).catch(() => 0),
        this.db().folder.count({ where: { orgId } }).catch(() => 0),
        this.db().supportTicket.count({ where: { orgId, status: { in: ['NEW', 'IN_PROGRESS', 'WAITING_CUSTOMER'] } } }).catch(() => 0),
        this.db().supportTicket.count({ where: { orgId } }).catch(() => 0),
        this.db().usageEvent.groupBy({
          by: ['metricKey'],
          where: { orgId, occurredAt: { gte: monthStart } },
          _sum: { quantity: true },
        }).catch(() => []),
      ]);
    if (!org) throw new NotFoundException('Organization not found');
    const byMetric: Record<string, string> = {};
    for (const row of events) byMetric[row.metricKey] = String(row._sum.quantity ?? 0n);
    let limits: any = null;
    if (this.billing) {
      const effective = await this.billing.effectiveLimits(orgId).catch(() => null);
      if (effective) {
        limits = {
          storageBytes: effective.limits.storageBytes?.toString() ?? null,
          seats: effective.limits.seats,
          planCode: effective.subscription?.plan?.code ?? null,
          subscriptionStatus: effective.subscription?.status ?? null,
        };
      }
    }
    const storageUsed = quota ? BigInt(quota.usedBytes) : 0n;
    const storageLimit = limits?.storageBytes ? BigInt(limits.storageBytes) : quota ? BigInt(quota.quotaBytes) : null;
    return {
      orgId: org.id,
      name: org.name,
      storageUsedBytes: storageUsed.toString(),
      storageLimitBytes: storageLimit?.toString() ?? null,
      storagePercent: usagePercent(storageUsed, storageLimit),
      seatsActive: seats,
      seatLimit: limits?.seats ?? null,
      seatsPercent: limits?.seats ? usagePercent(BigInt(seats), BigInt(limits.seats)) : null,
      files,
      folders,
      supportTicketsOpen: supportOpen,
      supportTicketsTotal: supportTotal,
      monthToDate: byMetric,
      planCode: limits?.planCode ?? null,
      subscriptionStatus: limits?.subscriptionStatus ?? null,
    };
  }

  /** Operations-console usage view: totals, per-org rows, daily series, alerts. */
  async usageOverview(query: any = {}) {
    return this.crossOrg(async () => {
      const days = Math.min(90, Math.max(1, Math.floor(Number(query.days)) || 30));
      const since = dayStart(new Date(Date.now() - (days - 1) * 24 * 3600_000));
      const [orgCount, userCount, fileCount, quotaAgg, quotas, daily, alerts, abuse] =
        await Promise.all([
          this.db().organization.count(),
          this.db().organizationMembership.count({ where: { status: 'ACTIVE' } }),
          this.db().file.count({ where: { deletedAt: null } }).catch(() => 0),
          this.db().storageQuota.aggregate({ _sum: { usedBytes: true, quotaBytes: true } }).catch(() => null),
          this.db().storageQuota.findMany({
            orderBy: { usedBytes: 'desc' },
            take: 100,
            include: { organization: { select: { id: true, name: true } } },
          }).catch(() => []),
          this.db().usageDaily.findMany({
            where: { date: { gte: since }, metricKey: 'storage_bytes' },
            orderBy: { date: 'asc' },
          }).catch(() => []),
          this.db().usageAlert.findMany({
            orderBy: { createdAt: 'desc' },
            take: 50,
            include: { organization: { select: { id: true, name: true } } },
          }).catch(() => []),
          this.db().abuseSignal.findMany({
            where: { status: 'OPEN' },
            orderBy: { createdAt: 'desc' },
            take: 50,
            include: { organization: { select: { id: true, name: true } } },
          }).catch(() => []),
        ]);
      const orgIds = quotas.map((q: any) => q.orgId);
      const [seatRows, fileRows] = await Promise.all([
        orgIds.length
          ? this.db().organizationMembership.groupBy({ by: ['organizationId'], where: { organizationId: { in: orgIds }, status: 'ACTIVE' }, _count: { _all: true } }).catch(() => [])
          : [],
        orgIds.length
          ? this.db().file.groupBy({ by: ['orgId'], where: { orgId: { in: orgIds }, deletedAt: null }, _count: { _all: true } }).catch(() => [])
          : [],
      ]);
      const seatsByOrg = new Map(seatRows.map((r: any) => [r.organizationId, r._count._all]));
      const filesByOrg = new Map(fileRows.map((r: any) => [r.orgId, r._count._all]));
      const seriesByDay = new Map<string, bigint>();
      for (const row of daily) {
        const key = new Date(row.date).toISOString().slice(0, 10);
        seriesByDay.set(key, (seriesByDay.get(key) ?? 0n) + BigInt(row.peakValue ?? row.quantity ?? 0));
      }
      return {
        totals: {
          organizations: orgCount,
          users: userCount,
          files: fileCount,
          storageUsedBytes: String(quotaAgg?._sum?.usedBytes ?? 0n),
          storageLimitBytes: String(quotaAgg?._sum?.quotaBytes ?? 0n),
        },
        perOrganization: quotas.map((q: any) => ({
          id: q.orgId,
          name: q.organization?.name ?? q.orgId,
          users: seatsByOrg.get(q.orgId) ?? 0,
          files: filesByOrg.get(q.orgId) ?? 0,
          storageUsedBytes: String(q.usedBytes),
          storageLimitBytes: String(q.quotaBytes),
          storagePercent: usagePercent(BigInt(q.usedBytes), BigInt(q.quotaBytes)),
        })),
        series: [...seriesByDay.entries()].map(([date, value]) => ({
          date,
          label: date,
          value: value.toString(),
          storageUsedBytes: value.toString(),
        })),
        alerts: alerts.map((a: any) => ({
          id: a.id,
          severity: a.thresholdPercent >= 100 ? 'CRITICAL' : a.thresholdPercent >= 90 ? 'WARNING' : 'INFO',
          kind: a.metricKey,
          thresholdPercent: a.thresholdPercent,
          message: `${a.metricKey} at ${a.thresholdPercent}% of limit (${a.usedValue}/${a.limitValue})`,
          orgId: a.orgId,
          orgName: a.organization?.name ?? a.orgId,
          periodKey: a.periodKey,
          createdAt: a.createdAt,
          acknowledged: Boolean(a.resolvedAt),
        })),
        abuseSignals: abuse.map((s: any) => ({
          id: s.id,
          orgId: s.orgId,
          orgName: s.organization?.name ?? s.orgId,
          type: s.type,
          severity: s.severity,
          details: s.details,
          status: s.status,
          createdAt: s.createdAt,
        })),
      };
    });
  }

  async orgUsage(orgId: string, query: any = {}) {
    return this.crossOrg(async () => {
      const snapshot = await this.orgSnapshot(orgId);
      const days = Math.min(90, Math.max(1, Math.floor(Number(query.days)) || 30));
      const since = dayStart(new Date(Date.now() - (days - 1) * 24 * 3600_000));
      const daily = await this.db().usageDaily.findMany({
        where: { orgId, date: { gte: since } },
        orderBy: [{ date: 'asc' }, { metricKey: 'asc' }],
      }).catch(() => []);
      return {
        ...snapshot,
        daily: daily.map((d: any) => ({
          date: new Date(d.date).toISOString().slice(0, 10),
          metricKey: d.metricKey,
          quantity: String(d.quantity),
          peakValue: d.peakValue != null ? String(d.peakValue) : null,
          eventCount: d.eventCount,
        })),
      };
    });
  }

  // ---------- daily aggregation ----------

  /**
   * Recompute UsageDaily for one UTC day from UsageEvent rows plus live
   * snapshot metrics. Idempotent: safe to re-run for any day.
   */
  async aggregateDay(actor: PlatformActor | null, dateRaw?: string) {
    const day = dayStart(dateRaw ? new Date(dateRaw) : new Date());
    if (Number.isNaN(day.getTime())) throw new BadRequestException('Invalid date');
    const next = new Date(day.getTime() + 24 * 3600_000);
    return this.crossOrg(async () => {
      const grouped = await this.db().usageEvent.groupBy({
        by: ['orgId', 'metricKey'],
        where: { occurredAt: { gte: day, lt: next } },
        _sum: { quantity: true },
        _max: { quantity: true },
        _count: { _all: true },
      });
      let rows = 0;
      for (const row of grouped) {
        const quantity = BigInt(row._sum.quantity ?? 0);
        await this.db().usageDaily.upsert({
          where: { orgId_date_metricKey: { orgId: row.orgId, date: day, metricKey: row.metricKey } },
          create: {
            orgId: row.orgId,
            date: day,
            metricKey: row.metricKey,
            quantity,
            peakValue: SNAPSHOT_METRICS.has(row.metricKey) ? BigInt(row._max.quantity ?? 0) : null,
            eventCount: row._count._all,
          },
          update: {
            quantity,
            peakValue: SNAPSHOT_METRICS.has(row.metricKey) ? BigInt(row._max.quantity ?? 0) : null,
            eventCount: row._count._all,
          },
        });
        rows += 1;
      }
      // Snapshot metrics from live state (storage/seats/files) for today.
      if (dayStart(new Date()).getTime() === day.getTime()) {
        const quotas = await this.db().storageQuota.findMany({ take: 1000 }).catch(() => []);
        for (const quota of quotas) {
          const [seats, files] = await Promise.all([
            this.db().organizationMembership.count({ where: { organizationId: quota.orgId, status: 'ACTIVE' } }),
            this.db().file.count({ where: { orgId: quota.orgId, deletedAt: null } }).catch(() => 0),
          ]);
          const snapshots: [string, bigint][] = [
            ['storage_bytes', BigInt(quota.usedBytes)],
            ['seats_active', BigInt(seats)],
            ['files_count', BigInt(files)],
          ];
          for (const [metricKey, value] of snapshots) {
            await this.db().usageDaily.upsert({
              where: { orgId_date_metricKey: { orgId: quota.orgId, date: day, metricKey } },
              create: { orgId: quota.orgId, date: day, metricKey, quantity: value, peakValue: value, eventCount: 0 },
              update: { quantity: value, peakValue: value },
            });
            rows += 1;
          }
        }
      }
      const alerts = await this.evaluateAlerts();
      const abuse = await this.runAbuseScan();
      if (actor) {
        await this.db().$transaction(async (tx: any) => {
          await writePlatformAudit(tx, actor, {
            action: 'usage.aggregate_day',
            targetType: 'usage_daily',
            targetId: actor.userId,
            after: { date: day.toISOString().slice(0, 10), rows, alertsCreated: alerts.created, abuseCreated: abuse.created },
          });
        });
      }
      return { date: day.toISOString().slice(0, 10), rows, alerts, abuse };
    });
  }

  // ---------- threshold alerts ----------

  async evaluateAlerts(orgId?: string) {
    const quotas = await this.db().storageQuota.findMany({
      ...(orgId ? { where: { orgId } } : {}),
      take: 1000,
    }).catch(() => []);
    const periodKey = periodKeyFor(new Date());
    let created = 0;
    for (const quota of quotas) {
      const checks: { metricKey: string; used: bigint; limit: bigint | null }[] = [
        { metricKey: 'storage_bytes', used: BigInt(quota.usedBytes), limit: BigInt(quota.quotaBytes) },
      ];
      if (this.billing) {
        const [effective, seats] = await Promise.all([
          this.billing.effectiveLimits(quota.orgId).catch(() => null),
          this.db().organizationMembership.count({ where: { organizationId: quota.orgId, status: 'ACTIVE' } }).catch(() => 0),
        ]);
        if (effective?.limits.seats) {
          checks.push({ metricKey: 'seats', used: BigInt(seats), limit: BigInt(effective.limits.seats) });
        }
        if (effective?.limits.storageBytes) {
          checks[0].limit = effective.limits.storageBytes;
        }
      }
      for (const check of checks) {
        for (const threshold of crossedThresholds(check.used, check.limit)) {
          const existing = await this.db().usageAlert.findUnique({
            where: {
              orgId_metricKey_thresholdPercent_periodKey: {
                orgId: quota.orgId,
                metricKey: check.metricKey,
                thresholdPercent: threshold,
                periodKey,
              },
            },
          }).catch(() => null);
          if (existing) continue;
          const alert = await this.db().usageAlert.create({
            data: {
              orgId: quota.orgId,
              metricKey: check.metricKey,
              thresholdPercent: threshold,
              periodKey,
              usedValue: check.used,
              limitValue: check.limit!,
            },
          }).catch(() => null);
          if (!alert) continue;
          created += 1;
          await this.notifyAlert(quota.orgId, check.metricKey, threshold);
          await this.db().usageAlert.update({
            where: { id: alert.id },
            data: { notifiedOwnerAt: new Date(), notifiedStaffAt: threshold >= 90 ? new Date() : null },
          }).catch(() => undefined);
        }
      }
    }
    return { created, periodKey };
  }

  private async notifyAlert(orgId: string, metricKey: string, threshold: number) {
    const org = await this.db().organization.findUnique({
      where: { id: orgId },
      select: { ownerId: true, name: true },
    }).catch(() => null);
    const title = `Usage alert: ${metricKey} at ${threshold}%`;
    const body = `${org?.name ?? orgId} reached ${threshold}% of its ${metricKey} limit.`;
    if (org?.ownerId) {
      await this.db().notification.create({
        data: { orgId, userId: org.ownerId, type: 'BILLING', title, body, priority: threshold >= 90 ? 'HIGH' : 'NORMAL' },
      }).catch(() => undefined);
    }
    if (threshold >= 90) {
      const staff = await this.db().platformStaff.findMany({
        where: { status: 'ACTIVE', role: { in: ['PLATFORM_OWNER', 'PLATFORM_ADMIN', 'BILLING'] } },
        select: { userId: true },
      }).catch(() => []);
      await Promise.all(
        staff.map((s: any) =>
          this.db().notification.create({
            data: { orgId, userId: s.userId, type: 'BILLING', title, body, priority: 'HIGH' },
          }).catch(() => undefined),
        ),
      );
    }
  }

  async acknowledgeAlert(actor: PlatformActor, id: string, input: any) {
    return this.crossOrg(async () => {
      const alert = await this.db().usageAlert.findUnique({ where: { id } }).catch(() => null);
      if (alert) {
        await this.db().$transaction(async (tx: any) => {
          await tx.usageAlert.update({ where: { id }, data: { resolvedAt: new Date() } });
          await writePlatformAudit(tx, actor, {
            action: 'usage.alert.acknowledge',
            targetType: 'usage_alert',
            targetId: id,
            orgId: alert.orgId,
            reason: String(input?.reason ?? '').trim().slice(0, 1000) || null,
          });
        });
        return { id, acknowledged: true, kind: 'usage_alert' };
      }
      const signal = await this.db().abuseSignal.findUnique({ where: { id } }).catch(() => null);
      if (signal) {
        await this.db().$transaction(async (tx: any) => {
          await tx.abuseSignal.update({
            where: { id },
            data: { status: 'REVIEWED', reviewedById: actor.userId, reviewedAt: new Date(), reviewNote: String(input?.reason ?? '').trim().slice(0, 1000) || null },
          });
          await writePlatformAudit(tx, actor, {
            action: 'usage.abuse.review',
            targetType: 'abuse_signal',
            targetId: id,
            orgId: signal.orgId,
            reason: String(input?.reason ?? '').trim().slice(0, 1000) || null,
          });
        });
        return { id, acknowledged: true, kind: 'abuse_signal' };
      }
      throw new NotFoundException('Alert not found');
    });
  }

  async listAbuseSignals(query: any = {}) {
    const { page, pageSize, skip, take } = clampPagination(query.page, query.pageSize);
    return this.crossOrg(async () => {
      const where: any = {};
      if (query.status) where.status = query.status;
      if (query.orgId) where.orgId = query.orgId;
      const [total, rows] = await Promise.all([
        this.db().abuseSignal.count({ where }).catch(() => 0),
        this.db().abuseSignal.findMany({
          where, orderBy: { createdAt: 'desc' }, skip, take,
          include: { organization: { select: { id: true, name: true } } },
        }).catch(() => []),
      ]);
      return { items: rows, total, page, pageSize };
    });
  }

  async reviewAbuseSignal(actor: PlatformActor, id: string, input: any) {
    const status = String(input?.status ?? 'REVIEWED');
    if (!['REVIEWED', 'DISMISSED', 'ACTIONED'].includes(status)) {
      throw new BadRequestException('status must be REVIEWED, DISMISSED or ACTIONED');
    }
    return this.crossOrg(async () => {
      const signal = await this.db().abuseSignal.findUnique({ where: { id } }).catch(() => null);
      if (!signal) throw new NotFoundException('Abuse signal not found');
      await this.db().$transaction(async (tx: any) => {
        await tx.abuseSignal.update({
          where: { id },
          data: { status, reviewedById: actor.userId, reviewedAt: new Date(), reviewNote: String(input?.note ?? '').trim().slice(0, 2000) || null },
        });
        await writePlatformAudit(tx, actor, {
          action: 'usage.abuse.review', targetType: 'abuse_signal', targetId: id,
          orgId: signal.orgId, before: { status: signal.status }, after: { status },
          reason: String(input?.note ?? '').trim().slice(0, 2000) || null,
        });
      });
      return { id, status };
    });
  }

  // ---------- abuse scan ----------

  async runAbuseScan() {
    const today = dayStart(new Date());
    const weekAgo = new Date(today.getTime() - 7 * 24 * 3600_000);
    const periodKey = today.toISOString().slice(0, 10);
    const daily = await this.db().usageDaily.findMany({
      where: { date: { gte: weekAgo } },
      take: 20000,
    }).catch(() => []);
    const byOrg = new Map<string, { today: Record<string, bigint>; sums: Record<string, number>; days: Set<string> }>();
    for (const row of daily) {
      const entry = byOrg.get(row.orgId) ?? { today: {}, sums: {}, days: new Set<string>() };
      const dateKey = new Date(row.date).toISOString().slice(0, 10);
      if (dateKey === periodKey) {
        entry.today[row.metricKey] = BigInt(row.quantity ?? 0);
      } else {
        entry.sums[row.metricKey] = (entry.sums[row.metricKey] ?? 0) + Number(row.quantity ?? 0);
        entry.days.add(dateKey);
      }
      byOrg.set(row.orgId, entry);
    }
    let created = 0;
    for (const [orgId, entry] of byOrg) {
      const dayCount = Math.max(1, entry.days.size);
      const avg: Record<string, number> = {};
      for (const [metric, sum] of Object.entries(entry.sums)) avg[metric] = sum / dayCount;
      const [rejected, breaches, dupReceipts] = await Promise.all([
        this.db().manualActivationRequest.count({
          where: { orgId, status: 'REJECTED', createdAt: { gte: new Date(Date.now() - 30 * 24 * 3600_000) } },
        }).catch(() => 0),
        this.db().usageAlert.count({
          where: { orgId, thresholdPercent: 100, periodKey: periodKeyFor(new Date()) },
        }).catch(() => 0),
        this.duplicateReceiptOrgCount(orgId),
      ]);
      const candidates = detectAbuseSignals({
        today: entry.today,
        trailingDailyAvg: avg,
        duplicateReceiptOrgs: dupReceipts,
        rejectedActivations30d: rejected,
        limitBreachesThisPeriod: breaches,
      });
      for (const candidate of candidates) {
        const row = await this.db().abuseSignal.create({
          data: { orgId, type: candidate.type, severity: candidate.severity, periodKey, details: candidate.details },
        }).catch(() => null);
        if (row) created += 1;
      }
    }
    return { created, scannedOrganizations: byOrg.size };
  }

  private async duplicateReceiptOrgCount(orgId: string): Promise<number> {
    const receipts = await this.db().manualActivationReceipt.findMany({
      where: { request: { orgId } },
      select: { sha256: true },
      take: 50,
    }).catch(() => []);
    let max = 0;
    for (const receipt of receipts) {
      const others = await this.db().manualActivationReceipt.findMany({
        where: { sha256: receipt.sha256 },
        select: { request: { select: { orgId: true } } },
        take: 50,
      }).catch(() => []);
      const orgs = new Set(others.map((r: any) => r.request?.orgId).filter(Boolean));
      max = Math.max(max, orgs.size);
    }
    return max;
  }
}

function serializeEvent(event: any) {
  return { ...event, quantity: String(event.quantity) };
}
