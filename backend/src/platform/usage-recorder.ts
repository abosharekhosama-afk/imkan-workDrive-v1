import { Logger } from '@nestjs/common';
import { isUsageMetric } from './platform-ops-logic';

const logger = new Logger('UsageRecorder');

export type UsageRecordInput = {
  orgId: string;
  metricKey: string;
  quantity: bigint | number;
  unit?: string;
  sourceType?: string;
  sourceId?: string | null;
  actorUserId?: string | null;
  metadata?: Record<string, unknown> | null;
  idempotencyKey?: string | null;
  occurredAt?: Date;
};

/**
 * Fire-and-forget usage hook usable from any module without a circular
 * dependency (AI, integration keys, support, billing). Metering must
 * never break the operation it measures (§11.1): failures are logged,
 * and pre-migration databases (no usage_events table yet) simply skip.
 * Idempotency keys make retries safe.
 */
export function recordUsageEvent(prisma: unknown, input: UsageRecordInput): void {
  if (!input.orgId || !isUsageMetric(input.metricKey)) return;
  const quantity = typeof input.quantity === 'bigint' ? input.quantity : BigInt(Math.round(input.quantity));
  if (quantity === 0n) return;
  const db = prisma as any;
  if (!db?.usageEvent?.create) return;
  void db.usageEvent
    .create({
      data: {
        orgId: input.orgId,
        metricKey: input.metricKey,
        quantity,
        unit: input.unit ?? 'count',
        sourceType: input.sourceType ?? 'HOOK',
        sourceId: input.sourceId ?? null,
        actorUserId: input.actorUserId ?? null,
        metadata: input.metadata ?? null,
        idempotencyKey: input.idempotencyKey ?? null,
        occurredAt: input.occurredAt ?? new Date(),
      },
    })
    .catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      // Duplicate idempotency key = already recorded; anything else is
      // logged once here and never surfaced to the measured operation.
      if (!/unique|duplicate/i.test(message)) {
        logger.debug(`usage event skipped (${input.metricKey}): ${message.slice(0, 160)}`);
      }
    });
}
