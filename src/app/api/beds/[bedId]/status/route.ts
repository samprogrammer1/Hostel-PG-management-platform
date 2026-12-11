import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/rbac";
import { ConflictError, handleApiError, NotFoundError } from "@/lib/errors";
import { recordAudit } from "@/services/audit.service";

const updateBedStatusSchema = z.object({
  status: z.enum(["VACANT", "CLEANING", "MAINTENANCE"]),
  notes: z.string().max(300).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ bedId: string }> }
) {
  try {
    const session = await requireAuth(req);
    const { bedId } = await context.params;
    const body = updateBedStatusSchema.parse(await req.json());

    const bed = await db.bed.findFirst({
      where: {
        id: bedId,
        property: { organizationId: session.organizationId },
      },
    });
    if (!bed) {
      throw new NotFoundError("Bed not found");
    }

    requirePermission(session, "inventory:write", bed.propertyId);

    if (bed.status === "OCCUPIED" || bed.status === "RESERVED") {
      throw new ConflictError(`Cannot manually change status of ${bed.status} bed; use checkout or transfer`);
    }

    const updated = await db.$transaction(async (tx) => {
      const next = await tx.bed.update({
        where: { id: bedId },
        data: {
          status: body.status,
          isSellable: body.status === "VACANT",
          notes: body.notes ?? null,
        },
      });

      await recordAudit(
        {
          organizationId: session.organizationId,
          propertyId: bed.propertyId,
          actorId: session.userId,
          action: "BED_STATUS_UPDATED",
          entityType: "Bed",
          entityId: bedId,
          beforeData: { status: bed.status, isSellable: bed.isSellable },
          afterData: { status: next.status, isSellable: next.isSellable },
          reason: body.notes,
        },
        tx
      );

      return next;
    });

    return NextResponse.json({ bed: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
