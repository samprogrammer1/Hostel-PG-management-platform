import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/rbac";
import { handleApiError, NotFoundError } from "@/lib/errors";
import { approveAndRefundSettlement } from "@/services/settlement.service";

const refundSchema = z.object({
  refundAmountINR: z.number().nonnegative().optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ settlementId: string }> }
) {
  try {
    const session = await requireAuth(req);
    const { settlementId } = await context.params;
    const body = refundSchema.parse(await req.json().catch(() => ({})));

    const existing = await db.checkoutSettlement.findFirst({
      where: { id: settlementId, organizationId: session.organizationId },
      select: { propertyId: true },
    });
    if (!existing) {
      throw new NotFoundError("Settlement not found");
    }

    requirePermission(session, "finance:refund", existing.propertyId);

    const settlement = await approveAndRefundSettlement({
      organizationId: session.organizationId,
      settlementId,
      refundAmountPaise:
        body.refundAmountINR !== undefined ? Math.round(body.refundAmountINR * 100) : undefined,
      actorId: session.userId,
    });

    return NextResponse.json({ settlement });
  } catch (err) {
    return handleApiError(err);
  }
}
