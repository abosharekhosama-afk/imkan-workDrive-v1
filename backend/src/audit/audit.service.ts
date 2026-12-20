import { Injectable } from '@nestjs/common';
import type { AccessTokenPayload } from '../auth/jwt.types';
import { PrismaService } from '../prisma/prisma.service';
import { auditListWhere } from './audit-access';

export type AuditRecordInput = {
  orgId: string;
  actorId: string | null;
  action: string;
  resourceType: string;
  resourceId: string;
  metadata?: Record<string, unknown>;
};

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Append one audit-log row. Callers must keep secrets and user content out
   * of metadata (lengths/hashes only where content is involved).
   */
  record(input: AuditRecordInput) {
    return this.prisma.auditLog.create({
      data: {
        orgId: input.orgId,
        actorId: input.actorId,
        action: input.action,
        resourceType: input.resourceType,
        resourceId: input.resourceId,
        metadata: input.metadata as never,
      },
    });
  }

  list(user: AccessTokenPayload) {
    return this.prisma.auditLog.findMany({
      where: auditListWhere(user),
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        actor: {
          select: { id: true, name: true, email: true },
        },
      },
    });
  }
}
