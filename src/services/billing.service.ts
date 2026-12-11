import { db } from "@/lib/db";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { recordAudit } from "@/services/audit.service";

export async function generateBillingCycle(input: {
  organizationId: string;
  propertyId: string;
  billingCycle: string; // e.g., "2026-12"
  dueDate: Date;
  actorId: string;
}) {
  if (!/^\d{4}-\d{2}$/.test(input.billingCycle)) {
    throw new ValidationError("billingCycle must be in YYYY-MM format");
  }

  const property = await db.property.findFirst({
    where: { id: input.propertyId, organizationId: input.organizationId },
  });
  if (!property) {
    throw new NotFoundError("Property not found");
  }

  const stays = await db.stay.findMany({
    where: {
      organizationId: input.organizationId,
      propertyId: input.propertyId,
      status: { in: ["ACTIVE", "NOTICE_GIVEN"] },
    },
    include: {
      resident: { select: { id: true, fullName: true } },
    },
  });

  return db.$transaction(async (tx) => {
    let createdCount = 0;
    let skippedCount = 0;
    const createdInvoices = [];

    for (const stay of stays) {
      const existing = await tx.invoice.findUnique({
        where: {
          stayId_billingCycle: {
            stayId: stay.id,
            billingCycle: input.billingCycle,
          },
        },
      });

      if (existing) {
        skippedCount++;
        continue;
      }

      const invoice = await tx.invoice.create({
        data: {
          organizationId: input.organizationId,
          propertyId: input.propertyId,
          stayId: stay.id,
          residentId: stay.residentId,
          billingCycle: input.billingCycle,
          rentPaise: stay.monthlyRentPaise,
          extrasPaise: 0,
          discountPaise: 0,
          lateFeePaise: 0,
          totalPaise: stay.monthlyRentPaise,
          paidPaise: 0,
          status: "ISSUED",
          dueDate: input.dueDate,
        },
      });

      await tx.ledgerEntry.create({
        data: {
          organizationId: input.organizationId,
          propertyId: input.propertyId,
          residentId: stay.residentId,
          stayId: stay.id,
          invoiceId: invoice.id,
          category: "RENT_CHARGE",
          amountPaise: stay.monthlyRentPaise,
          description: `Monthly rent for cycle ${input.billingCycle}`,
          isDeposit: false,
          actorId: input.actorId,
        },
      });

      createdCount++;
      createdInvoices.push(invoice);
    }

    await recordAudit(
      {
        organizationId: input.organizationId,
        propertyId: input.propertyId,
        actorId: input.actorId,
        action: "BILLING_CYCLE_GENERATED",
        entityType: "Property",
        entityId: input.propertyId,
        afterData: {
          billingCycle: input.billingCycle,
          createdCount,
          skippedCount,
        },
      },
      tx
    );

    return {
      billingCycle: input.billingCycle,
      createdCount,
      skippedCount,
      invoices: createdInvoices,
    };
  });
}
