import { db } from "@/lib/db";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { recordAudit } from "@/services/audit.service";

export interface ParsedCsvRow {
  rowNumber: number;
  fullName: string;
  phone: string;
  email?: string;
  bedLabel?: string;
  monthlyRentPaise: number;
  depositPaise: number;
  openingDuePaise: number;
}

export interface CsvRowError {
  rowNumber: number;
  phone?: string;
  error: string;
}

export function parseCsvLines(csvText: string): Array<Record<string, string>> {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    throw new ValidationError("CSV must contain a header row and at least one data row");
  }

  const headers = lines[0].split(",").map((h) => h.trim());
  const rows: Array<Record<string, string>> = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(",").map((c) => c.trim());
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = cols[idx] ?? "";
    });
    rows.push(obj);
  }
  return rows;
}

export async function importResidentsCsv(input: {
  organizationId: string;
  propertyId: string;
  batchKey: string;
  fileName: string;
  csvText: string;
  dryRun: boolean;
  actorId: string;
}) {
  const property = await db.property.findFirst({
    where: { id: input.propertyId, organizationId: input.organizationId },
  });
  if (!property) {
    throw new NotFoundError("Property not found");
  }

  // Idempotency check for non-dry-run imports
  if (!input.dryRun) {
    const existingBatch = await db.importBatch.findUnique({
      where: {
        organizationId_batchKey: {
          organizationId: input.organizationId,
          batchKey: input.batchKey,
        },
      },
    });
    if (existingBatch) {
      return {
        dryRun: false,
        alreadyImported: true,
        batchId: existingBatch.id,
        totalRows: existingBatch.totalRows,
        validRows: existingBatch.validRows,
        errorRows: existingBatch.errorRows,
        errors: [] as CsvRowError[],
      };
    }
  }

  const rawRows = parseCsvLines(input.csvText);
  const existingPhones = new Set(
    (
      await db.residentProfile.findMany({
        where: { organizationId: input.organizationId },
        select: { phone: true },
      })
    ).map((r) => r.phone)
  );

  const beds = await db.bed.findMany({
    where: { propertyId: input.propertyId },
    include: { room: true },
  });
  const bedMap = new Map(beds.map((b) => [b.label.toUpperCase(), b]));

  const seenPhonesInBatch = new Set<string>();
  const seenBedsInBatch = new Set<string>();
  const validRows: ParsedCsvRow[] = [];
  const errors: CsvRowError[] = [];

  rawRows.forEach((raw, idx) => {
    const rowNumber = idx + 2; // 1-indexed + header
    const fullName = (raw.fullName || raw.name || "").trim();
    const phone = (raw.phone || "").trim();
    const email = (raw.email || "").trim() || undefined;
    const bedLabel = (raw.bedLabel || raw.bed || "").trim().toUpperCase() || undefined;
    const rentINR = Number(raw.monthlyRentINR || raw.rent || "0");
    const depositINR = Number(raw.depositINR || raw.deposit || "0");
    const openingDueINR = Number(raw.openingDueINR || raw.openingDue || "0");

    if (fullName.length < 2) {
      errors.push({ rowNumber, phone, error: "fullName is required (min 2 chars)" });
      return;
    }
    if (!/^\d{10,15}$/.test(phone)) {
      errors.push({ rowNumber, phone, error: "phone must be 10-15 digits" });
      return;
    }
    if (existingPhones.has(phone) || seenPhonesInBatch.has(phone)) {
      errors.push({ rowNumber, phone, error: `Duplicate phone ${phone}` });
      return;
    }
    if (Number.isNaN(rentINR) || rentINR < 0 || Number.isNaN(depositINR) || depositINR < 0 || Number.isNaN(openingDueINR) || openingDueINR < 0) {
      errors.push({ rowNumber, phone, error: "Amounts must be valid non-negative numbers" });
      return;
    }

    if (bedLabel) {
      const bed = bedMap.get(bedLabel);
      if (!bed) {
        errors.push({ rowNumber, phone, error: `Bed ${bedLabel} not found in property` });
        return;
      }
      if (!bed.isSellable || bed.status !== "VACANT") {
        errors.push({ rowNumber, phone, error: `Bed ${bedLabel} is not vacant (${bed.status})` });
        return;
      }
      if (seenBedsInBatch.has(bedLabel)) {
        errors.push({ rowNumber, phone, error: `Bed ${bedLabel} assigned multiple times in CSV` });
        return;
      }
      seenBedsInBatch.add(bedLabel);
    }

    seenPhonesInBatch.add(phone);
    validRows.push({
      rowNumber,
      fullName,
      phone,
      email,
      bedLabel,
      monthlyRentPaise: Math.round(rentINR * 100),
      depositPaise: Math.round(depositINR * 100),
      openingDuePaise: Math.round(openingDueINR * 100),
    });
  });

  if (input.dryRun) {
    return {
      dryRun: true,
      alreadyImported: false,
      totalRows: rawRows.length,
      validRows: validRows.length,
      errorRows: errors.length,
      errors,
      preview: validRows.slice(0, 10),
    };
  }

  const batch = await db.$transaction(async (tx) => {
    const createdBatch = await tx.importBatch.create({
      data: {
        organizationId: input.organizationId,
        propertyId: input.propertyId,
        batchKey: input.batchKey,
        fileName: input.fileName,
        totalRows: rawRows.length,
        validRows: validRows.length,
        errorRows: errors.length,
        status: errors.length > 0 ? "PARTIAL" : "COMPLETED",
        createdById: input.actorId,
      },
    });

    for (const row of validRows) {
      const resident = await tx.residentProfile.create({
        data: {
          organizationId: input.organizationId,
          propertyId: input.propertyId,
          fullName: row.fullName,
          phone: row.phone,
          email: row.email ?? null,
          kycStatus: "PENDING",
          agreementAccepted: true,
        },
      });

      if (row.bedLabel) {
        const bed = bedMap.get(row.bedLabel)!;
        const rentPaise = row.monthlyRentPaise > 0 ? row.monthlyRentPaise : bed.room.monthlyRentPaise;
        const depositPaise = row.depositPaise > 0 ? row.depositPaise : bed.room.depositPaise;

        const stay = await tx.stay.create({
          data: {
            organizationId: input.organizationId,
            propertyId: input.propertyId,
            residentId: resident.id,
            bedId: bed.id,
            status: "ACTIVE",
            monthlyRentPaise: rentPaise,
            depositPaise,
            checkInDate: new Date(),
          },
        });

        await tx.bed.update({
          where: { id: bed.id },
          data: { status: "OCCUPIED" },
        });

        await tx.stayHistory.create({
          data: {
            stayId: stay.id,
            action: "IMPORTED_CHECK_IN",
            toBedId: bed.id,
            reason: `Imported via batch ${input.batchKey}`,
            actorId: input.actorId,
          },
        });

        if (depositPaise > 0) {
          await tx.ledgerEntry.create({
            data: {
              organizationId: input.organizationId,
              propertyId: input.propertyId,
              residentId: resident.id,
              stayId: stay.id,
              category: "DEPOSIT_LIABILITY",
              amountPaise: depositPaise,
              description: `Opening security deposit (batch ${input.batchKey})`,
              isDeposit: true,
              actorId: input.actorId,
            },
          });
        }

        if (row.openingDuePaise > 0) {
          const openingInvoice = await tx.invoice.create({
            data: {
              organizationId: input.organizationId,
              propertyId: input.propertyId,
              stayId: stay.id,
              residentId: resident.id,
              billingCycle: `OPENING-${input.batchKey}`,
              rentPaise: row.openingDuePaise,
              totalPaise: row.openingDuePaise,
              paidPaise: 0,
              status: "ISSUED",
              dueDate: new Date(),
            },
          });

          await tx.ledgerEntry.create({
            data: {
              organizationId: input.organizationId,
              propertyId: input.propertyId,
              residentId: resident.id,
              stayId: stay.id,
              invoiceId: openingInvoice.id,
              category: "RENT_CHARGE",
              amountPaise: row.openingDuePaise,
              description: `Opening balance migrated from ${input.fileName} (batch ${input.batchKey})`,
              isDeposit: false,
              actorId: input.actorId,
            },
          });
        }
      }
    }

    await recordAudit(
      {
        organizationId: input.organizationId,
        propertyId: input.propertyId,
        actorId: input.actorId,
        action: "RESIDENTS_CSV_IMPORTED",
        entityType: "ImportBatch",
        entityId: createdBatch.id,
        afterData: {
          batchKey: input.batchKey,
          totalRows: rawRows.length,
          validRows: validRows.length,
          errorRows: errors.length,
        },
      },
      tx
    );

    return createdBatch;
  });

  return {
    dryRun: false,
    alreadyImported: false,
    batchId: batch.id,
    totalRows: rawRows.length,
    validRows: validRows.length,
    errorRows: errors.length,
    errors,
  };
}
