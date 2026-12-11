import { db } from "@/lib/db";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { recordAudit } from "@/services/audit.service";
import { BedStatus, StayStatus } from "@/generated/prisma/client";

export interface AllocateBedInput {
  organizationId: string;
  propertyId: string;
  residentId: string;
  bedId: string;
  mode: "RESERVE" | "CHECK_IN";
  monthlyRentPaise?: number;
  depositPaise?: number;
  holdHours?: number;
  actorId: string;
}

export async function allocateBed(input: AllocateBedInput) {
  return db.$transaction(async (tx) => {
    // Pessimistic lock on target bed row to prevent concurrent double-allocation
    const lockedBeds = await tx.$queryRaw<
      Array<{ id: string; propertyId: string; roomId: string; status: BedStatus; isSellable: boolean }>
    >`SELECT id, "propertyId", "roomId", status, "isSellable" FROM "Bed" WHERE id = ${input.bedId} FOR UPDATE`;

    const bed = lockedBeds[0];
    if (!bed || bed.propertyId !== input.propertyId) {
      throw new NotFoundError("Bed not found in this property");
    }

    if (!bed.isSellable || bed.status === "MAINTENANCE" || bed.status === "CLEANING") {
      throw new ConflictError(`Bed is currently blocked (${bed.status}) and cannot be allocated`);
    }

    if (bed.status !== "VACANT") {
      throw new ConflictError(`Bed is already ${bed.status}`);
    }

    const resident = await tx.residentProfile.findFirst({
      where: { id: input.residentId, organizationId: input.organizationId },
    });
    if (!resident) {
      throw new NotFoundError("Resident not found");
    }

    const activeStay = await tx.stay.findFirst({
      where: {
        residentId: input.residentId,
        status: { in: ["RESERVED", "ACTIVE", "NOTICE_GIVEN"] },
      },
    });
    if (activeStay) {
      throw new ConflictError("Resident already has an active or reserved stay");
    }

    const room = await tx.room.findUnique({ where: { id: bed.roomId } });
    if (!room) {
      throw new NotFoundError("Room not found");
    }

    const monthlyRentPaise = input.monthlyRentPaise ?? room.monthlyRentPaise;
    const depositPaise = input.depositPaise ?? room.depositPaise;
    const isCheckIn = input.mode === "CHECK_IN";
    const stayStatus: StayStatus = isCheckIn ? "ACTIVE" : "RESERVED";
    const nextBedStatus: BedStatus = isCheckIn ? "OCCUPIED" : "RESERVED";
    const now = new Date();

    const stay = await tx.stay.create({
      data: {
        organizationId: input.organizationId,
        propertyId: input.propertyId,
        residentId: input.residentId,
        bedId: input.bedId,
        status: stayStatus,
        monthlyRentPaise,
        depositPaise,
        checkInDate: isCheckIn ? now : null,
        holdExpiresAt: isCheckIn ? null : new Date(now.getTime() + (input.holdHours ?? 48) * 3600 * 1000),
      },
    });

    await tx.bed.update({
      where: { id: input.bedId },
      data: { status: nextBedStatus },
    });

    await tx.stayHistory.create({
      data: {
        stayId: stay.id,
        action: isCheckIn ? "CHECKED_IN" : "RESERVED",
        toBedId: input.bedId,
        effectiveDate: now,
        reason: isCheckIn ? "Direct check-in" : "Bed reservation hold",
        actorId: input.actorId,
      },
    });

    if (isCheckIn && depositPaise > 0) {
      await tx.ledgerEntry.create({
        data: {
          organizationId: input.organizationId,
          propertyId: input.propertyId,
          residentId: input.residentId,
          stayId: stay.id,
          category: "DEPOSIT_LIABILITY",
          amountPaise: depositPaise,
          description: "Security deposit obligation recorded at check-in",
          isDeposit: true,
          actorId: input.actorId,
        },
      });
    }

    await recordAudit(
      {
        organizationId: input.organizationId,
        propertyId: input.propertyId,
        actorId: input.actorId,
        action: isCheckIn ? "STAY_CHECKED_IN" : "BED_RESERVED",
        entityType: "Stay",
        entityId: stay.id,
        afterData: { bedId: input.bedId, residentId: input.residentId, status: stayStatus },
      },
      tx
    );

    return stay;
  });
}

export async function checkInStay(organizationId: string, stayId: string, actorId: string) {
  return db.$transaction(async (tx) => {
    const stay = await tx.stay.findFirst({
      where: { id: stayId, organizationId },
    });
    if (!stay) {
      throw new NotFoundError("Stay not found");
    }
    if (stay.status !== "RESERVED") {
      throw new ConflictError(`Only RESERVED stays can be checked in (current: ${stay.status})`);
    }

    const now = new Date();
    const updated = await tx.stay.update({
      where: { id: stayId },
      data: {
        status: "ACTIVE",
        checkInDate: now,
        holdExpiresAt: null,
      },
    });

    await tx.bed.update({
      where: { id: stay.bedId },
      data: { status: "OCCUPIED" },
    });

    await tx.stayHistory.create({
      data: {
        stayId,
        action: "CHECKED_IN",
        toBedId: stay.bedId,
        effectiveDate: now,
        reason: "Reservation confirmed on arrival",
        actorId,
      },
    });

    if (stay.depositPaise > 0) {
      await tx.ledgerEntry.create({
        data: {
          organizationId,
          propertyId: stay.propertyId,
          residentId: stay.residentId,
          stayId,
          category: "DEPOSIT_LIABILITY",
          amountPaise: stay.depositPaise,
          description: "Security deposit obligation recorded at check-in",
          isDeposit: true,
          actorId,
        },
      });
    }

    await recordAudit(
      {
        organizationId,
        propertyId: stay.propertyId,
        actorId,
        action: "STAY_CHECKED_IN",
        entityType: "Stay",
        entityId: stayId,
        beforeData: { status: "RESERVED" },
        afterData: { status: "ACTIVE" },
      },
      tx
    );

    return updated;
  });
}

export async function transferBed(input: {
  organizationId: string;
  stayId: string;
  targetBedId: string;
  reason: string;
  markOldBedCleaning?: boolean;
  actorId: string;
}) {
  if (!input.reason.trim()) {
    throw new ValidationError("Transfer reason is required");
  }

  return db.$transaction(async (tx) => {
    const stay = await tx.stay.findFirst({
      where: { id: input.stayId, organizationId: input.organizationId },
    });
    if (!stay) {
      throw new NotFoundError("Stay not found");
    }
    if (stay.status !== "ACTIVE" && stay.status !== "NOTICE_GIVEN") {
      throw new ConflictError(`Cannot transfer stay in status ${stay.status}`);
    }
    if (stay.bedId === input.targetBedId) {
      throw new ValidationError("Target bed must be different from current bed");
    }

    // Lock both beds in deterministic ID order to prevent deadlocks
    const [firstId, secondId] = [stay.bedId, input.targetBedId].sort();
    await tx.$queryRaw`SELECT id FROM "Bed" WHERE id IN (${firstId}, ${secondId}) FOR UPDATE`;

    const targetBed = await tx.bed.findFirst({
      where: { id: input.targetBedId, propertyId: stay.propertyId },
      include: { room: true },
    });

    if (!targetBed) {
      throw new NotFoundError("Target bed not found in this property");
    }
    if (!targetBed.isSellable || targetBed.status !== "VACANT") {
      throw new ConflictError(`Target bed is not available (${targetBed.status})`);
    }

    const oldBedId = stay.bedId;
    const oldBedStatus: BedStatus = input.markOldBedCleaning === false ? "VACANT" : "CLEANING";

    await tx.bed.update({
      where: { id: oldBedId },
      data: {
        status: oldBedStatus,
        isSellable: oldBedStatus === "VACANT",
      },
    });

    await tx.bed.update({
      where: { id: targetBed.id },
      data: { status: "OCCUPIED" },
    });

    const updatedStay = await tx.stay.update({
      where: { id: stay.id },
      data: {
        bedId: targetBed.id,
        monthlyRentPaise: targetBed.room.monthlyRentPaise,
      },
    });

    await tx.stayHistory.create({
      data: {
        stayId: stay.id,
        action: "TRANSFERRED",
        fromBedId: oldBedId,
        toBedId: targetBed.id,
        effectiveDate: new Date(),
        reason: input.reason,
        actorId: input.actorId,
      },
    });

    await recordAudit(
      {
        organizationId: input.organizationId,
        propertyId: stay.propertyId,
        actorId: input.actorId,
        action: "BED_TRANSFERRED",
        entityType: "Stay",
        entityId: stay.id,
        beforeData: { bedId: oldBedId, monthlyRentPaise: stay.monthlyRentPaise },
        afterData: { bedId: targetBed.id, monthlyRentPaise: targetBed.room.monthlyRentPaise },
        reason: input.reason,
      },
      tx
    );

    return updatedStay;
  });
}
