import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/rbac";
import { ForbiddenError, handleApiError } from "@/lib/errors";
import { recordPayment } from "@/services/payment.service";
import { PaymentMethod } from "@/generated/prisma/client";

const paymentSchema = z.object({
  propertyId: z.string().min(1),
  residentId: z.string().min(1),
  stayId: z.string().min(1),
  invoiceId: z.string().nullable().optional(),
  amountINR: z.number().positive(),
  method: z.nativeEnum(PaymentMethod),
  idempotencyKey: z.string().min(4).max(120),
  providerRef: z.string().optional(),
  proofNote: z.string().optional(),
  autoComplete: z.boolean().default(true),
});

export async function GET(req: NextRequest) {
  try {
    const session = await requireAuth(req);
    const propertyId = req.nextUrl.searchParams.get("propertyId");

    if (session.role === "RESIDENT") {
      const payments = await db.payment.findMany({
        where: {
          organizationId: session.organizationId,
          residentId: session.residentId ?? "__none__",
        },
        include: {
          invoice: { select: { billingCycle: true } },
        },
        orderBy: { createdAt: "desc" },
      });
      return NextResponse.json({ payments });
    }

    requirePermission(session, "finance:read", propertyId);

    const payments = await db.payment.findMany({
      where: {
        organizationId: session.organizationId,
        ...(propertyId
          ? { propertyId }
          : session.propertyIds.length > 0
            ? { propertyId: { in: session.propertyIds } }
            : {}),
      },
      include: {
        resident: { select: { id: true, fullName: true, phone: true } },
        invoice: { select: { billingCycle: true } },
        property: { select: { name: true, code: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ payments });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await requireAuth(req);
    const body = paymentSchema.parse(await req.json());

    if (session.role === "RESIDENT") {
      if (session.residentId !== body.residentId) {
        throw new ForbiddenError("Residents can only submit payments for their own account");
      }
    } else {
      requirePermission(session, "finance:payment", body.propertyId);
    }

    const result = await recordPayment({
      organizationId: session.organizationId,
      propertyId: body.propertyId,
      residentId: body.residentId,
      stayId: body.stayId,
      invoiceId: body.invoiceId ?? null,
      amountPaise: Math.round(body.amountINR * 100),
      method: body.method,
      idempotencyKey: body.idempotencyKey,
      providerRef: body.providerRef,
      proofNote: body.proofNote,
      actorId: session.userId,
      autoComplete: body.autoComplete,
    });

    return NextResponse.json(result, { status: result.deduplicated ? 200 : 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
