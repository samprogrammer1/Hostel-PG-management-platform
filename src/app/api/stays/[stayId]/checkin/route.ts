import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/rbac";
import { handleApiError, NotFoundError } from "@/lib/errors";
import { db } from "@/lib/db";
import { checkInStay } from "@/services/allocation.service";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ stayId: string }> }
) {
  try {
    const session = await requireAuth(req);
    const { stayId } = await context.params;

    const existing = await db.stay.findFirst({
      where: { id: stayId, organizationId: session.organizationId },
      select: { propertyId: true },
    });
    if (!existing) {
      throw new NotFoundError("Stay not found");
    }

    requirePermission(session, "stay:allocate", existing.propertyId);
    const stay = await checkInStay(session.organizationId, stayId, session.userId);

    return NextResponse.json({ stay });
  } catch (err) {
    return handleApiError(err);
  }
}
