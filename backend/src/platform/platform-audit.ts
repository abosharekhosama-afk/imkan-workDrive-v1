import type { PlatformRoleName } from './platform-roles';

export type PlatformActor = {
  userId: string;
  role: PlatformRoleName;
  ipAddress?: string | null;
  userAgent?: string | null;
};

export type PlatformAuditEntry = {
  action: string;
  targetType: string;
  targetId: string;
  orgId?: string | null;
  before?: unknown;
  after?: unknown;
  reason?: string | null;
};

/** Minimal structural type so unit tests can pass a mock client/tx. */
type AuditWriter = {
  platformAuditLog: {
    create: (args: { data: Record<string, unknown> }) => Promise<unknown>;
  };
};

/**
 * Every platform write is audited (plan §3.3): actor, role, action,
 * affected organization, before/after, reason, IP, user agent, time.
 * Call inside the same transaction as the write itself.
 */
export async function writePlatformAudit(
  client: AuditWriter,
  actor: PlatformActor,
  entry: PlatformAuditEntry,
): Promise<void> {
  await client.platformAuditLog.create({
    data: {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: entry.action,
      targetType: entry.targetType,
      targetId: entry.targetId,
      orgId: entry.orgId ?? null,
      before: entry.before ?? null,
      after: entry.after ?? null,
      reason: entry.reason ?? null,
      ipAddress: actor.ipAddress ?? null,
      userAgent: actor.userAgent ?? null,
    },
  });
}
