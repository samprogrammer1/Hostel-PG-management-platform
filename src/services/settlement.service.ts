import { db } from "@/lib/db";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { recordAudit } from "@/services/audit.service";

export interface DeductionItem {
  label: string;
  amountPaise: number;
}

export async function giveCheckoutNotice(input: {
  organizationId: string;
  stayId: string;
  expectedExitDate: Date;
  actorId: string;
}) {
  return db.$transaction(async (tx) => {
    const stay = await tx.stay.findFirst({
      where: { id: input.stayId, organizationId: input.organizationId },
    });
    if (!stay) {
      throw new NotFoundError("Stay not found");
    }
    if (stay.status !== "ACTIVE") {
      throw new ConflictError(`Notice can only be given for ACTIVE stays (current: ${stay.status})`);
    }

    const now = new Date();
    const updated = await tx.stay.update({
      where: { id: stay.id },
      data: {
        status: "NOTICE_GIVEN",
        noticeDate: now,
        expectedExitDate: input.expectedExitDate,
      },
    });

    await tx.stayHistory.create({
      data: {
        stayId: stay.id,
        action: "NOTICE_GIVEN",
        effectiveDate: now,
        reason: `Expected exit on ${input.expectedExitDate.toISOString().slice(0, 10)}`,
        actorId: input.actorId,
      },
    });

    await recordAudit(
      {
        organizationId: input.organizationId,
        propertyId: stay.propertyId,
        actorId: input.actorId,
        action: "CHECKOUT_NOTICE_GIVEN",
        entityType: "Stay",
        entityId: stay.id,
        afterData: { noticeDate: now.toISOString(), expectedExitDate: input.expectedExitDate.toISOString() },
      },
      tx
    );

    return updated;
  });
}

export async function prepareCheckoutSettlement(input: {
  organizationId: string;
  stayId: string;
  deductions: DeductionItem[];
  actorId: string;
}) {
  for (const d of input.deductions) {
    if (d.amountPaise < 0) {
      throw new ValidationError("Deduction amounts cannot be negative");
    }
  }

  return db.$transaction(async (tx) => {
    const stay = await tx.stay.findFirst({
      where: { id: input.stayId, organizationId: input.organizationId },
      include: {
        invoices: { where: { status: { in: ["ISSUED", "PARTIALLY_PAID"] } } },
        settlement: true,
      },
    });

    if (!stay) {
      throw new NotFoundError("Stay not found");
    }
    if (stay.settlement?.status === "REFUNDED") {
      throw new ConflictError("Settlement has already been refunded");
    }

    const pendingDuesPaise = stay.invoices.reduce(
      (sum, inv) => sum + Math.max(0, inv.totalPaise - inv.paidPaise),
      0
    );
    const deductionsPaise = input.deductions.reduce((sum, d) => sum + d.amountPaise, 0);
    const depositHeldPaise = stay.depositPaise;
    const refundablePaise = Math.max(0, depositHeldPaise - pendingDuesPaise - deductionsPaise);

    const settlement = await tx.checkoutSettlement.upsert({
      where: { stayId: stay.id },
      create: {
        organizationId: input.organizationId,
        propertyId: stay.propertyId,
        stayId: stay.id,
        residentId: stay.residentId,
        noticeDate: stay.noticeDate ?? new Date(),
        depositHeldPaise,
        pendingDuesPaise,
        deductionsPaise,
        deductionBreakdown: input.deductions.map((d) => ({ label: d.label, amountPaise: d.amountPaise })),
        refundablePaise,
        status: "PENDING_APPROVAL",
      },
      update: {
        pendingDuesPaise,
        deductionsPaise,
        deductionBreakdown: input.deductions.map((d) => ({ label: d.label, amountPaise: d.amountPaise })),
        refundablePaise,
        status: "PENDING_APPROVAL",
      },
    });

    await recordAudit(
      {
        organizationId: input.organizationId,
        propertyId: stay.propertyId,
        actorId: input.actorId,
        action: "SETTLEMENT_PREPARED",
        entityType: "CheckoutSettlement",
        entityId: settlement.id,
        afterData: { depositHeldPaise, pendingDuesPaise, deductionsPaise, refundablePaise },
      },
      tx
    );

    return settlement;
  });
}

export async function approveAndRefundSettlement(input: {
  organizationId: string;
  settlementId: string;
  refundAmountPaise?: number;
  actorId: string;
}) {
  return db.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: string; status: string }>>`
      SELECT id, status FROM "CheckoutSettlement" WHERE id = ${input.settlementId} FOR UPDATE
    `;
    if (!locked[0]) {
      throw new NotFoundError("Settlement not found");
    }

    const settlement = await tx.checkoutSettlement.findFirst({
      where: { id: input.settlementId, organizationId: input.organizationId },
      include: { stay: true },
    });
    if (!settlement) {
      throw new NotFoundError("Settlement not found");
    }

    if (settlement.status === "REFUNDED") {
      throw new ConflictError("Deposit refund has already been processed");
    }

    const refundPaise = input.refundAmountPaise ?? settlement.refundablePaise;
    if (refundPaise < 0 || refundPaise > settlement.refundablePaise) {
      throw new ValidationError(
        `Refund amount (${refundPaise}) cannot exceed refundable balance (${settlement.refundablePaise})`
      );
    }

    const now = new Date();

    const updatedSettlement = await tx.checkoutSettlement.update({
      where: { id: settlement.id },
      data: {
        status: "REFUNDED",
        refundedPaise: refundPaise,
        approvedById: input.actorId,
        exitDate: now,
        refundedAt: now,
      },
    });

    await tx.stay.update({
      where: { id: settlement.stayId },
      data: {
        status: "CHECKED_OUT",
        actualExitDate: now,
      },
    });

    // Release bed to CLEANING (not immediately sellable until housekeeping clears it)
    await tx.bed.update({
      where: { id: settlement.stay.bedId },
      data: {
        status: "CLEANING",
        isSellable: false,
      },
    });

    await tx.stayHistory.create({
      data: {
        stayId: settlement.stayId,
        action: "CHECKED_OUT",
        fromBedId: settlement.stay.bedId,
        effectiveDate: now,
        reason: "Checkout settlement approved & refunded",
        actorId: input.actorId,
      },
    });

    if (settlement.deductionsPaise > 0) {
      await tx.ledgerEntry.create({
        data: {
          organizationId: input.organizationId,
          propertyId: settlement.propertyId,
          residentId: settlement.residentId,
          stayId: settlement.stayId,
          category: "DEPOSIT_DEDUCTION",
          amountPaise: -settlement.deductionsPaise,
          description: "Authorized checkout deposit deductions",
          isDeposit: true,
          actorId: input.actorId,
        },
      });
    }

    if (refundPaise > 0) {
      await tx.ledgerEntry.create({
        data: {
          organizationId: input.organizationId,
          propertyId: settlement.propertyId,
          residentId: settlement.residentId,
          stayId: settlement.stayId,
          category: "DEPOSIT_REFUND",
          amountPaise: -refundPaise,
          description: "Security deposit refund on checkout",
          isDeposit: true,
          actorId: input.actorId,
        },
      });
    }

    await recordAudit(
      {
        organizationId: input.organizationId,
        propertyId: settlement.propertyId,
        actorId: input.actorId,
        action: "SETTLEMENT_REFUNDED",
        entityType: "CheckoutSettlement",
        entityId: settlement.id,
        beforeData: { status: settlement.status },
        afterData: { status: "REFUNDED", refundedPaise: refundPaise },
      },
      tx
    );

    return updatedSettlement;
  });
}
