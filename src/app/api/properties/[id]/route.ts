import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/rbac";
import { handleApiError, NotFoundError } from "@/lib/errors";
import { recordAudit } from "@/services/audit.service";
import { PropertyMode } from "@/generated/prisma/client";

const updatePropertySchema = z.object({
  name: z.string().min(2).max(120).optional(),
  mode: z.nativeEnum(PropertyMode).optional(),
  address: z.string().min(3).optional(),
  city: z.string().min(2).optional(),
  isArchived: z.boolean().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireAuth(req);
    const { id } = await context.params;
    requirePermission(session, "property:write", id);

    const existing = await db.property.findFirst({
      where: { id, organizationId: session.organizationId },
    });
    if (!existing) {
      throw new NotFoundError("Property not found");
    }

    const body = updatePropertySchema.parse(await req.json());

    const updated = await db.$transaction(async (tx) => {
      const prop = await tx.property.update({
        where: { id },
        data: body,
      });

      await recordAudit(
        {
          organizationId: session.organizationId,
          propertyId: id,
          actorId: session.userId,
          action: body.isArchived !== undefined ? "PROPERTY_ARCHIVE_TOGGLED" : "PROPERTY_UPDATED",
          entityType: "Property",
          entityId: id,
          beforeData: { name: existing.name, isArchived: existing.isArchived, mode: existing.mode },
          afterData: { name: prop.name, isArchived: prop.isArchived, mode: prop.mode },
        },
        tx
      );

      return prop;
    });

    return NextResponse.json({ property: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
