import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/rbac";
import { handleApiError, NotFoundError } from "@/lib/errors";
import { completePendingPayment } from "@/services/payment.service";

const confirmSchema = z.object({
  providerRef: z.string().min(2).max(120),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ paymentId: string }> }
) {
  try {
    const session = await requireAuth(req);
    const { paymentId } = await context.params;
    const body = confirmSchema.parse(await req.json());

    const existing = await db.payment.findFirst({
      where: { id: paymentId, organizationId: session.organizationId },
      select: { propertyId: true },
    });
    if (!existing) {
      throw new NotFoundError("Payment not found");
    }

    requirePermission(session, "finance:payment", existing.propertyId);

    const result = await completePendingPayment(
      session.organizationId,
      paymentId,
      body.providerRef,
      session.userId
    );

    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
