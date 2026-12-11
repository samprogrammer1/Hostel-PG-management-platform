import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/rbac";
import { handleApiError, NotFoundError } from "@/lib/errors";
import { db } from "@/lib/db";
import { transferBed } from "@/services/allocation.service";

const transferSchema = z.object({
  targetBedId: z.string().min(1),
  reason: z.string().min(3).max(300),
  markOldBedCleaning: z.boolean().default(true),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ stayId: string }> }
) {
  try {
    const session = await requireAuth(req);
    const { stayId } = await context.params;
    const body = transferSchema.parse(await req.json());

    const existing = await db.stay.findFirst({
      where: { id: stayId, organizationId: session.organizationId },
      select: { propertyId: true },
    });
    if (!existing) {
      throw new NotFoundError("Stay not found");
    }

    requirePermission(session, "stay:transfer", existing.propertyId);

    const stay = await transferBed({
      organizationId: session.organizationId,
      stayId,
      targetBedId: body.targetBedId,
      reason: body.reason,
      markOldBedCleaning: body.markOldBedCleaning,
      actorId: session.userId,
    });

    return NextResponse.json({ stay });
  } catch (err) {
    return handleApiError(err);
  }
}
