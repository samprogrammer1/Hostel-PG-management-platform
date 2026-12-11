import "dotenv/config";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { allocateBed, transferBed } from "@/services/allocation.service";
import { generateBillingCycle } from "@/services/billing.service";
import { recordPayment } from "@/services/payment.service";
import { prepareCheckoutSettlement, approveAndRefundSettlement } from "@/services/settlement.service";
import { importResidentsCsv } from "@/services/import.service";
import { requirePermission } from "@/lib/rbac";
import { resolveSessionFromToken, signSessionToken } from "@/lib/auth";
import { ConflictError, ForbiddenError } from "@/lib/errors";

describe("AwasOps Backend Invariants & Edge Cases", () => {
  let orgId: string;
  let propAId: string;
  let propBId: string;
  let bed1Id: string;
  let bed2Id: string;
  let blockedBedId: string;
  let ownerId: string;
  let resAId: string;
  let resBId: string;
  let stayAId: string;

  beforeAll(async () => {
    const hash = await bcrypt.hash("Test@123", 10);
    const org = await db.organization.create({
      data: { name: "TestOps Org", slug: `test-org-${Date.now()}` },
    });
    orgId = org.id;

    const propA = await db.property.create({
      data: {
        organizationId: orgId,
        name: "Test Prop A",
        code: "TP-A",
        address: "1st Main",
        city: "Bengaluru",
      },
    });
    propAId = propA.id;

    const propB = await db.property.create({
      data: {
        organizationId: orgId,
        name: "Test Prop B",
        code: "TP-B",
        address: "2nd Main",
        city: "Bengaluru",
      },
    });
    propBId = propB.id;

    const floor = await db.floor.create({
      data: { propertyId: propAId, name: "F1", number: 1 },
    });

    const room = await db.room.create({
      data: {
        propertyId: propAId,
        floorId: floor.id,
        roomNumber: "T1",
        monthlyRentPaise: 1000000, // ₹10,000
        depositPaise: 1000000, // ₹10,000
        capacity: 3,
      },
    });

    const b1 = await db.bed.create({
      data: { propertyId: propAId, roomId: room.id, label: "T1-A", status: "VACANT", isSellable: true },
    });
    const b2 = await db.bed.create({
      data: { propertyId: propAId, roomId: room.id, label: "T1-B", status: "VACANT", isSellable: true },
    });
    const b3 = await db.bed.create({
      data: {
        propertyId: propAId,
        roomId: room.id,
        label: "T1-C",
        status: "MAINTENANCE",
        isSellable: false,
      },
    });
    bed1Id = b1.id;
    bed2Id = b2.id;
    blockedBedId = b3.id;

    const owner = await db.user.create({
      data: {
        email: `owner-${Date.now()}@test.in`,
        name: "Test Owner",
        passwordHash: hash,
      },
    });
    ownerId = owner.id;
    await db.membership.create({
      data: { organizationId: orgId, userId: ownerId, role: "OWNER", propertyIds: [] },
    });

    const rA = await db.residentProfile.create({
      data: {
        organizationId: orgId,
        propertyId: propAId,
        fullName: "Resident Alpha",
        phone: `90000${Math.floor(10000 + Math.random() * 89999)}`,
      },
    });
    const rB = await db.residentProfile.create({
      data: {
        organizationId: orgId,
        propertyId: propAId,
        fullName: "Resident Beta",
        phone: `90001${Math.floor(10000 + Math.random() * 89999)}`,
      },
    });
    resAId = rA.id;
    resBId = rB.id;
  });

  afterAll(async () => {
    if (orgId) {
      await db.organization.delete({ where: { id: orgId } });
    }
    if (ownerId) {
      await db.user.deleteMany({ where: { id: ownerId } });
    }
  });

  it("rejects allocation on a MAINTENANCE (non-sellable) bed", async () => {
    await expect(
      allocateBed({
        organizationId: orgId,
        propertyId: propAId,
        residentId: resAId,
        bedId: blockedBedId,
        mode: "CHECK_IN",
        actorId: ownerId,
      })
    ).rejects.toThrow(ConflictError);
  });

  it("allows only ONE winner under concurrent bed allocation", async () => {
    const results = await Promise.allSettled([
      allocateBed({
        organizationId: orgId,
        propertyId: propAId,
        residentId: resAId,
        bedId: bed1Id,
        mode: "CHECK_IN",
        actorId: ownerId,
      }),
      allocateBed({
        organizationId: orgId,
        propertyId: propAId,
        residentId: resBId,
        bedId: bed1Id,
        mode: "CHECK_IN",
        actorId: ownerId,
      }),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");

    expect(fulfilled.length).toBe(1);
    expect(rejected.length).toBe(1);

    const winner = (fulfilled[0] as PromiseFulfilledResult<any>).value;
    stayAId = winner.id;
  });

  it("transfers stay atomically and marks old bed CLEANING", async () => {
    const updated = await transferBed({
      organizationId: orgId,
      stayId: stayAId,
      targetBedId: bed2Id,
      reason: "Window preference",
      markOldBedCleaning: true,
      actorId: ownerId,
    });

    expect(updated.bedId).toBe(bed2Id);

    const oldBed = await db.bed.findUnique({ where: { id: bed1Id } });
    const newBed = await db.bed.findUnique({ where: { id: bed2Id } });
    expect(oldBed?.status).toBe("CLEANING");
    expect(oldBed?.isSellable).toBe(false);
    expect(newBed?.status).toBe("OCCUPIED");
  });

  it("generates billing cycle idempotently with zero duplicates on rerun", async () => {
    const first = await generateBillingCycle({
      organizationId: orgId,
      propertyId: propAId,
      billingCycle: "2027-01",
      dueDate: new Date("2027-01-05T00:00:00Z"),
      actorId: ownerId,
    });
    expect(first.createdCount).toBe(1);

    const second = await generateBillingCycle({
      organizationId: orgId,
      propertyId: propAId,
      billingCycle: "2027-01",
      dueDate: new Date("2027-01-05T00:00:00Z"),
      actorId: ownerId,
    });
    expect(second.createdCount).toBe(0);
    expect(second.skippedCount).toBe(1);
  });

  it("records partial payment idempotently and updates invoice status", async () => {
    const stay = await db.stay.findUniqueOrThrow({ where: { id: stayAId } });
    const invoice = await db.invoice.findFirstOrThrow({ where: { stayId: stayAId } });

    const p1 = await recordPayment({
      organizationId: orgId,
      propertyId: propAId,
      residentId: stay.residentId,
      stayId: stayAId,
      invoiceId: invoice.id,
      amountPaise: 400000, // ₹4,000 of ₹10,000
      method: "UPI_ONLINE",
      idempotencyKey: "test-idem-pay-1",
      providerRef: "SIM_REF_1",
      actorId: ownerId,
      autoComplete: true,
    });
    expect(p1.deduplicated).toBe(false);

    const p2 = await recordPayment({
      organizationId: orgId,
      propertyId: propAId,
      residentId: stay.residentId,
      stayId: stayAId,
      invoiceId: invoice.id,
      amountPaise: 400000,
      method: "UPI_ONLINE",
      idempotencyKey: "test-idem-pay-1",
      providerRef: "SIM_REF_1",
      actorId: ownerId,
      autoComplete: true,
    });
    expect(p2.deduplicated).toBe(true);

    const refreshedInv = await db.invoice.findUniqueOrThrow({ where: { id: invoice.id } });
    expect(refreshedInv.paidPaise).toBe(400000);
    expect(refreshedInv.status).toBe("PARTIALLY_PAID");
  });

  it("computes deposit settlement accurately and prevents duplicate refund", async () => {
    // Pay remaining ₹6,000 first so pending dues = 0
    const stay = await db.stay.findUniqueOrThrow({ where: { id: stayAId } });
    const invoice = await db.invoice.findFirstOrThrow({ where: { stayId: stayAId } });
    await recordPayment({
      organizationId: orgId,
      propertyId: propAId,
      residentId: stay.residentId,
      stayId: stayAId,
      invoiceId: invoice.id,
      amountPaise: 600000,
      method: "CASH",
      idempotencyKey: "test-idem-pay-2",
      actorId: ownerId,
      autoComplete: true,
    });

    // Sample PRD math: Deposit 10,000 - 2,000 deductions = 8,000 refundable
    const settlement = await prepareCheckoutSettlement({
      organizationId: orgId,
      stayId: stayAId,
      deductions: [{ label: "Painting", amountPaise: 200000 }],
      actorId: ownerId,
    });
    expect(settlement.depositHeldPaise).toBe(1000000);
    expect(settlement.pendingDuesPaise).toBe(0);
    expect(settlement.deductionsPaise).toBe(200000);
    expect(settlement.refundablePaise).toBe(800000);

    const refunded = await approveAndRefundSettlement({
      organizationId: orgId,
      settlementId: settlement.id,
      actorId: ownerId,
    });
    expect(refunded.status).toBe("REFUNDED");
    expect(refunded.refundedPaise).toBe(800000);

    // Duplicate refund must fail
    await expect(
      approveAndRefundSettlement({
        organizationId: orgId,
        settlementId: settlement.id,
        actorId: ownerId,
      })
    ).rejects.toThrow(ConflictError);
  });

  it("supports CSV dry-run and idempotent commit", async () => {
    const csvText = [
      "fullName,phone,email,bedLabel,monthlyRentINR,depositINR,openingDueINR",
      "Valid Import User,9876501234,valid@test.in,,9000,15000,500",
      "Bad Row,123,bad@test.in,,9000,15000,0",
    ].join("\n");

    const dry = await importResidentsCsv({
      organizationId: orgId,
      propertyId: propAId,
      batchKey: "batch-test-1",
      fileName: "test.csv",
      csvText,
      dryRun: true,
      actorId: ownerId,
    });
    expect(dry.validRows).toBe(1);
    expect(dry.errorRows).toBe(1);

    // Verify dry-run wrote nothing
    const beforeCommit = await db.residentProfile.findFirst({
      where: { organizationId: orgId, phone: "9876501234" },
    });
    expect(beforeCommit).toBeNull();

    const commit = await importResidentsCsv({
      organizationId: orgId,
      propertyId: propAId,
      batchKey: "batch-test-1",
      fileName: "test.csv",
      csvText,
      dryRun: false,
      actorId: ownerId,
    });
    expect(commit.alreadyImported).toBe(false);
    expect(commit.validRows).toBe(1);

    const replay = await importResidentsCsv({
      organizationId: orgId,
      propertyId: propAId,
      batchKey: "batch-test-1",
      fileName: "test.csv",
      csvText,
      dryRun: false,
      actorId: ownerId,
    });
    expect(replay.alreadyImported).toBe(true);
  });

  it("enforces deny-by-default RBAC, property scope, and JWT sessionVersion revocation", async () => {
    const maintenanceSession = {
      userId: "u1",
      email: "m@test.in",
      name: "Maint",
      organizationId: orgId,
      organizationName: "TestOps",
      role: "MAINTENANCE" as const,
      propertyIds: [propAId],
      residentId: null,
    };

    expect(() => requirePermission(maintenanceSession, "finance:read")).toThrow(ForbiddenError);
    expect(() => requirePermission(maintenanceSession, "ticket:update", propBId)).toThrow(
      ForbiddenError
    );

    // JWT revocation check
    const token = await signSessionToken({
      userId: ownerId,
      organizationId: orgId,
      sessionVersion: 1,
    });
    const validSession = await resolveSessionFromToken(token);
    expect(validSession?.userId).toBe(ownerId);

    await db.user.update({
      where: { id: ownerId },
      data: { sessionVersion: { increment: 1 } },
    });
    const revokedSession = await resolveSessionFromToken(token);
    expect(revokedSession).toBeNull();
  });
});
