import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/rbac";
import { handleApiError } from "@/lib/errors";
import { recordAudit } from "@/services/audit.service";

const createExpenseSchema = z.object({
  propertyId: z.string().min(1),
  category: z.string().min(2).max(60),
  vendor: z.string().min(2).max(120),
  amountINR: z.number().positive(),
  description: z.string().min(2).max(300),
  expenseDate: z.string().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const session = await requireAuth(req);
    const propertyId = req.nextUrl.searchParams.get("propertyId");
    requirePermission(session, "finance:read", propertyId);

    const scopeWhere = {
      organizationId: session.organizationId,
      ...(propertyId
        ? { propertyId }
        : session.propertyIds.length > 0
          ? { propertyId: { in: session.propertyIds } }
          : {}),
    };

    const [expenses, completedPayments, activeStays, openInvoices] = await Promise.all([
      db.expense.findMany({
        where: scopeWhere,
        include: { property: { select: { name: true, code: true } } },
        orderBy: { expenseDate: "desc" },
      }),
      db.payment.aggregate({
        where: { ...scopeWhere, status: "COMPLETED" },
        _sum: { amountPaise: true },
      }),
      db.stay.aggregate({
        where: { ...scopeWhere, status: { in: ["ACTIVE", "NOTICE_GIVEN"] } },
        _sum: { depositPaise: true },
      }),
      db.invoice.findMany({
        where: { ...scopeWhere, status: { in: ["ISSUED", "PARTIALLY_PAID"] } },
        select: { totalPaise: true, paidPaise: true },
      }),
    ]);

    const totalExpensesPaise = expenses.reduce((s, e) => s + e.amountPaise, 0);
    const totalRevenueCollectedPaise = completedPayments._sum.amountPaise ?? 0;
    const depositLiabilityPaise = activeStays._sum.depositPaise ?? 0;
    const outstandingDuesPaise = openInvoices.reduce(
      (s, i) => s + Math.max(0, i.totalPaise - i.paidPaise),
      0
    );

    return NextResponse.json({
      expenses,
      summary: {
        totalRevenueCollectedPaise, // Deposits excluded from revenue
        totalExpensesPaise,
        netOperatingCashflowPaise: totalRevenueCollectedPaise - totalExpensesPaise,
        depositLiabilityPaise,
        outstandingDuesPaise,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await requireAuth(req);
    const body = createExpenseSchema.parse(await req.json());
    requirePermission(session, "finance:expense", body.propertyId);

    const expense = await db.$transaction(async (tx) => {
      const created = await tx.expense.create({
        data: {
          organizationId: session.organizationId,
          propertyId: body.propertyId,
          category: body.category,
          vendor: body.vendor,
          amountPaise: Math.round(body.amountINR * 100),
          description: body.description,
          expenseDate: body.expenseDate ? new Date(body.expenseDate) : new Date(),
          recordedById: session.userId,
        },
      });

      await recordAudit(
        {
          organizationId: session.organizationId,
          propertyId: body.propertyId,
          actorId: session.userId,
          action: "EXPENSE_RECORDED",
          entityType: "Expense",
          entityId: created.id,
          afterData: { category: created.category, vendor: created.vendor, amountPaise: created.amountPaise },
        },
        tx
      );

      return created;
    });

    return NextResponse.json({ expense }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
