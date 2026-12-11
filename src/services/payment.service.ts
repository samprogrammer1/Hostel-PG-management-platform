import { db } from "@/lib/db";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { recordAudit } from "@/services/audit.service";
import { InvoiceStatus, PaymentMethod, PaymentStatus } from "@/generated/prisma/client";

export interface RecordPaymentInput {
  organizationId: string;
  propertyId: string;
  residentId: string;
  stayId: string;
  invoiceId?: string | null;
  amountPaise: number;
  method: PaymentMethod;
  idempotencyKey: string;
  providerRef?: string | null;
  proofNote?: string | null;
  actorId: string;
  autoComplete?: boolean;
}

export async function recordPayment(input: RecordPaymentInput) {
  if (input.amountPaise <= 0) {
    throw new ValidationError("Payment amount must be greater than zero");
  }

  // Idempotency check
  const existing = await db.payment.findUnique({
    where: {
      organizationId_idempotencyKey: {
        organizationId: input.organizationId,
        idempotencyKey: input.idempotencyKey,
      },
    },
  });
  if (existing) {
    return { payment: existing, deduplicated: true };
  }

  return db.$transaction(async (tx) => {
    const stay = await tx.stay.findFirst({
      where: {
        id: input.stayId,
        organizationId: input.organizationId,
        residentId: input.residentId,
      },
    });
    if (!stay) {
      throw new NotFoundError("Stay not found for resident");
    }

    if (input.invoiceId) {
      const inv = await tx.invoice.findFirst({
        where: { id: input.invoiceId, organizationId: input.organizationId },
      });
      if (!inv) {
        throw new NotFoundError("Invoice not found");
      }
    }

    const status: PaymentStatus = input.autoComplete ? "COMPLETED" : "PENDING";

    const payment = await tx.payment.create({
      data: {
        organizationId: input.organizationId,
        propertyId: input.propertyId,
        residentId: input.residentId,
        stayId: input.stayId,
        invoiceId: input.invoiceId ?? null,
        amountPaise: input.amountPaise,
        method: input.method,
        status,
        idempotencyKey: input.idempotencyKey,
        providerRef: input.providerRef ?? null,
        proofNote: input.proofNote ?? null,
        recordedById: input.actorId,
      },
    });

    if (status === "COMPLETED") {
      await applyCompletedPaymentEffects(tx, payment, input.actorId);
    }

    await recordAudit(
      {
        organizationId: input.organizationId,
        propertyId: input.propertyId,
        actorId: input.actorId,
        action: status === "COMPLETED" ? "PAYMENT_RECORDED" : "PAYMENT_INITIATED",
        entityType: "Payment",
        entityId: payment.id,
        afterData: {
          amountPaise: payment.amountPaise,
          method: payment.method,
          status: payment.status,
          idempotencyKey: payment.idempotencyKey,
        },
      },
      tx
    );

    return { payment, deduplicated: false };
  });
}

export async function completePendingPayment(
  organizationId: string,
  paymentId: string,
  providerRef: string,
  actorId: string
) {
  return db.$transaction(async (tx) => {
    const payment = await tx.payment.findFirst({
      where: { id: paymentId, organizationId },
    });
    if (!payment) {
      throw new NotFoundError("Payment not found");
    }
    if (payment.status === "COMPLETED") {
      return { payment, deduplicated: true };
    }
    if (payment.status !== "PENDING") {
      throw new ConflictError(`Cannot complete payment in status ${payment.status}`);
    }

    const updated = await tx.payment.update({
      where: { id: payment.id },
      data: {
        status: "COMPLETED",
        providerRef,
      },
    });

    await applyCompletedPaymentEffects(tx, updated, actorId);

    await recordAudit(
      {
        organizationId,
        propertyId: updated.propertyId,
        actorId,
        action: "PAYMENT_CONFIRMED",
        entityType: "Payment",
        entityId: updated.id,
        beforeData: { status: "PENDING" },
        afterData: { status: "COMPLETED", providerRef },
      },
      tx
    );

    return { payment: updated, deduplicated: false };
  });
}

async function applyCompletedPaymentEffects(
  tx: Parameters<Parameters<typeof db.$transaction>[0]>[0],
  payment: {
    id: string;
    organizationId: string;
    propertyId: string;
    residentId: string;
    stayId: string;
    invoiceId: string | null;
    amountPaise: number;
    method: PaymentMethod;
    providerRef: string | null;
  },
  actorId: string
) {
  await tx.ledgerEntry.create({
    data: {
      organizationId: payment.organizationId,
      propertyId: payment.propertyId,
      residentId: payment.residentId,
      stayId: payment.stayId,
      invoiceId: payment.invoiceId,
      paymentId: payment.id,
      category: "PAYMENT_CREDIT",
      amountPaise: -payment.amountPaise,
      description: `Payment via ${payment.method}${payment.providerRef ? ` (${payment.providerRef})` : ""}`,
      isDeposit: false,
      actorId,
    },
  });

  if (payment.invoiceId) {
    const inv = await tx.invoice.findUnique({ where: { id: payment.invoiceId } });
    if (inv) {
      const nextPaid = inv.paidPaise + payment.amountPaise;
      const nextStatus: InvoiceStatus = nextPaid >= inv.totalPaise ? "PAID" : "PARTIALLY_PAID";
      await tx.invoice.update({
        where: { id: inv.id },
        data: {
          paidPaise: nextPaid,
          status: nextStatus,
        },
      });
    }
  }
}
