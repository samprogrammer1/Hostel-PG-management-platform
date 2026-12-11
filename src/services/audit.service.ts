import { db } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";

export interface AuditInput {
  organizationId: string;
  propertyId?: string | null;
  actorId: string;
  action: string;
  entityType: string;
  entityId: string;
  beforeData?: Prisma.InputJsonValue | null;
  afterData?: Prisma.InputJsonValue | null;
  reason?: string | null;
}

export async function recordAudit(
  input: AuditInput,
  tx?: Prisma.TransactionClient
): Promise<void> {
  const client = tx ?? db;
  await client.auditLog.create({
    data: {
      organizationId: input.organizationId,
      propertyId: input.propertyId ?? null,
      actorId: input.actorId,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      beforeData: input.beforeData ?? undefined,
      afterData: input.afterData ?? undefined,
      reason: input.reason ?? null,
    },
  });
}
