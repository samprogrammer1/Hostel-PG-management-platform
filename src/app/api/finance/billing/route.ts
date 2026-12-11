import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/rbac";
import { ConflictError, handleApiError, NotFoundError } from "@/lib/errors";
import { generateBillingCycle } from "@/services/billing.service";
import { recordAudit } from "@/services/audit.service";

const runBillingSchema = z.object({
  propertyId: z.string().min(1),
  billingCycle: z.string().regex(/^\d{4}-\d{2}$/),
  dueDate: z.string().datetime().optional(),
});

const lateFeeSchema = z.object({
  invoiceId: z.string().min(1),
  lateFeeINR: z.number().positive(),
  reason: z.string().min(2).max(200).default("Late payment penalty"),
});

export async function GET(req: NextRequest) {
  try {
    const session = await requireAuth(req);
    const propertyId = req.nextUrl.searchParams.get("propertyId");

    if (session.role === "RESIDENT") {
      const invoices = await db.invoice.findMany({
        where: {
          organizationId: session.organizationId,
          residentId: session.residentId ?? "__none__",
        },
        include: {
          property: { select: { name: true, code: true } },
          stay: { include: { bed: { select: { label: true } } } },
        },
        orderBy: { issuedAt: "desc" },
      });
      return NextResponse.json({ invoices });
    }

    requirePermission(session, "finance:read", propertyId);

    const invoices = await db.invoice.findMany({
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
        property: { select: { id: true, name: true, code: true } },
        stay: { include: { bed: { select: { label: true } } } },
      },
      orderBy: [{ billingCycle: "desc" }, { issuedAt: "desc" }],
    });

    return NextResponse.json({ invoices });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await requireAuth(req);
    const body = runBillingSchema.parse(await req.json());
    requirePermission(session, "finance:billing", body.propertyId);

    const dueDate = body.dueDate
      ? new Date(body.dueDate)
      : new Date(`${body.billingCycle}-05T00:00:00Z`);

    const result = await generateBillingCycle({
      organizationId: session.organizationId,
      propertyId: body.propertyId,
      billingCycle: body.billingCycle,
      dueDate,
      actorId: session.userId,
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const session = await requireAuth(req);
    const body = lateFeeSchema.parse(await req.json());

    const existing = await db.invoice.findFirst({
      where: { id: body.invoiceId, organizationId: session.organizationId },
    });
    if (!existing) {
      throw new NotFoundError("Invoice not found");
    }

    requirePermission(session, "finance:billing", existing.propertyId);

    if (existing.status === "PAID" || existing.status === "VOID") {
      throw new ConflictError(`Cannot add penalty to a ${existing.status} invoice`);
    }

    const feePaise = Math.round(body.lateFeeINR * 100);

    const updated = await db.$transaction(async (tx) => {
      const nextTotal = existing.totalPaise + feePaise;
      const nextStatus = existing.paidPaise > 0 ? "PARTIALLY_PAID" : "ISSUED";

      const inv = await tx.invoice.update({
        where: { id: existing.id },
        data: {
          lateFeePaise: { increment: feePaise },
          totalPaise: nextTotal,
          status: nextStatus,
        },
      });

      await tx.ledgerEntry.create({
        data: {
          organizationId: session.organizationId,
          propertyId: existing.propertyId,
          residentId: existing.residentId,
          stayId: existing.stayId,
          invoiceId: existing.id,
          category: "LATE_FEE",
          amountPaise: feePaise,
          description: body.reason,
          isDeposit: false,
          actorId: session.userId,
        },
      });

      await recordAudit(
        {
          organizationId: session.organizationId,
          propertyId: existing.propertyId,
          actorId: session.userId,
          action: "LATE_FEE_APPLIED",
          entityType: "Invoice",
          entityId: existing.id,
          beforeData: { totalPaise: existing.totalPaise, lateFeePaise: existing.lateFeePaise },
          afterData: { totalPaise: nextTotal, lateFeePaise: inv.lateFeePaise },
          reason: body.reason,
        },
        tx
      );

      return inv;
    });

    return NextResponse.json({ invoice: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
