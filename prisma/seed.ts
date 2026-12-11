import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

async function main() {
  console.log("Seeding AwasOps database...");

  // Clean slate for deterministic demo seed
  await prisma.auditLog.deleteMany();
  await prisma.announcement.deleteMany();
  await prisma.maintenanceTicket.deleteMany();
  await prisma.expense.deleteMany();
  await prisma.checkoutSettlement.deleteMany();
  await prisma.ledgerEntry.deleteMany();
  await prisma.payment.deleteMany();
  await prisma.invoice.deleteMany();
  await prisma.importBatch.deleteMany();
  await prisma.stayHistory.deleteMany();
  await prisma.stay.deleteMany();
  await prisma.residentProfile.deleteMany();
  await prisma.membership.deleteMany();
  await prisma.user.deleteMany();
  await prisma.bed.deleteMany();
  await prisma.room.deleteMany();
  await prisma.floor.deleteMany();
  await prisma.property.deleteMany();
  await prisma.organization.deleteMany();

  const passwordHash = await bcrypt.hash("Password@123", 10);

  // 1. Primary Organization
  const org = await prisma.organization.create({
    data: {
      name: "UrbanStay Hospitality",
      slug: "urbanstay",
      plan: "PRO",
    },
  });

  // 2. Properties
  const krm = await prisma.property.create({
    data: {
      organizationId: org.id,
      name: "UrbanStay Koramangala PG",
      code: "US-KRM",
      mode: "PG",
      address: "14th Cross, 4th Block, Koramangala",
      city: "Bengaluru",
    },
  });

  const hsr = await prisma.property.create({
    data: {
      organizationId: org.id,
      name: "UrbanStay HSR Hostel",
      code: "US-HSR",
      mode: "PRIVATE_HOSTEL",
      address: "27th Main Road, Sector 1, HSR Layout",
      city: "Bengaluru",
    },
  });

  // 3. Floors, Rooms & Beds for US-KRM
  const krmF1 = await prisma.floor.create({
    data: { propertyId: krm.id, name: "First Floor", number: 1 },
  });
  const krmF2 = await prisma.floor.create({
    data: { propertyId: krm.id, name: "Second Floor", number: 2 },
  });

  const room101 = await prisma.room.create({
    data: {
      propertyId: krm.id,
      floorId: krmF1.id,
      roomNumber: "101",
      roomType: "2-Sharing AC",
      monthlyRentPaise: 1100000, // ₹11,000
      depositPaise: 2000000, // ₹20,000
      capacity: 2,
      amenities: ["AC", "Attached Bath", "Wi-Fi", "Study Desk"],
    },
  });

  const room102 = await prisma.room.create({
    data: {
      propertyId: krm.id,
      floorId: krmF1.id,
      roomNumber: "102",
      roomType: "3-Sharing Non-AC",
      monthlyRentPaise: 850000, // ₹8,500
      depositPaise: 1500000, // ₹15,000
      capacity: 3,
      amenities: ["Wi-Fi", "Wardrobe"],
    },
  });

  const room201 = await prisma.room.create({
    data: {
      propertyId: krm.id,
      floorId: krmF2.id,
      roomNumber: "201",
      roomType: "Single Studio",
      monthlyRentPaise: 1600000, // ₹16,000
      depositPaise: 3000000, // ₹30,000
      capacity: 1,
      amenities: ["AC", "Balcony", "Attached Bath", "Mini Fridge"],
    },
  });

  const bed101A = await prisma.bed.create({
    data: { propertyId: krm.id, roomId: room101.id, label: "101-A", status: "OCCUPIED", isSellable: true },
  });
  const bed101B = await prisma.bed.create({
    data: { propertyId: krm.id, roomId: room101.id, label: "101-B", status: "OCCUPIED", isSellable: true },
  });
  const bed102A = await prisma.bed.create({
    data: { propertyId: krm.id, roomId: room102.id, label: "102-A", status: "OCCUPIED", isSellable: true },
  });
  const bed102B = await prisma.bed.create({
    data: { propertyId: krm.id, roomId: room102.id, label: "102-B", status: "VACANT", isSellable: true },
  });
  await prisma.bed.create({
    data: {
      propertyId: krm.id,
      roomId: room102.id,
      label: "102-C",
      status: "MAINTENANCE",
      isSellable: false,
      notes: "Ceiling fan wiring repair",
    },
  });
  await prisma.bed.create({
    data: { propertyId: krm.id, roomId: room201.id, label: "201-A", status: "CLEANING", isSellable: false },
  });

  // Floors, Rooms & Beds for US-HSR
  const hsrF1 = await prisma.floor.create({
    data: { propertyId: hsr.id, name: "Ground Floor", number: 0 },
  });
  const roomH101 = await prisma.room.create({
    data: {
      propertyId: hsr.id,
      floorId: hsrF1.id,
      roomNumber: "G01",
      roomType: "2-Sharing Deluxe",
      monthlyRentPaise: 1050000,
      depositPaise: 2000000,
      capacity: 2,
      amenities: ["Wi-Fi", "Laundry", "Meals Included"],
    },
  });
  const bedH101A = await prisma.bed.create({
    data: { propertyId: hsr.id, roomId: roomH101.id, label: "G01-A", status: "OCCUPIED", isSellable: true },
  });
  await prisma.bed.create({
    data: { propertyId: hsr.id, roomId: roomH101.id, label: "G01-B", status: "VACANT", isSellable: true },
  });

  // 4. Users & Memberships
  const owner = await prisma.user.create({
    data: { email: "owner@urbanstay.in", phone: "9880000001", name: "Aarav Mehta", passwordHash },
  });
  const admin = await prisma.user.create({
    data: { email: "admin@urbanstay.in", phone: "9880000002", name: "Priya Nair", passwordHash },
  });
  const accountant = await prisma.user.create({
    data: { email: "accountant@urbanstay.in", phone: "9880000003", name: "Rohan Kulkarni", passwordHash },
  });
  const warden = await prisma.user.create({
    data: { email: "warden@urbanstay.in", phone: "9880000004", name: "Vikram Singh", passwordHash },
  });
  const maintenance = await prisma.user.create({
    data: { email: "maintenance@urbanstay.in", phone: "9880000005", name: "Suresh Babu", passwordHash },
  });
  const residentUser = await prisma.user.create({
    data: { email: "resident@urbanstay.in", phone: "9900112233", name: "Ananya Sharma", passwordHash },
  });

  await prisma.membership.createMany({
    data: [
      { organizationId: org.id, userId: owner.id, role: "OWNER", propertyIds: [] },
      { organizationId: org.id, userId: admin.id, role: "ADMIN", propertyIds: [] },
      { organizationId: org.id, userId: accountant.id, role: "ACCOUNTANT", propertyIds: [] },
      { organizationId: org.id, userId: warden.id, role: "WARDEN", propertyIds: [krm.id] },
      { organizationId: org.id, userId: maintenance.id, role: "MAINTENANCE", propertyIds: [krm.id] },
      { organizationId: org.id, userId: residentUser.id, role: "RESIDENT", propertyIds: [krm.id] },
    ],
  });

  // 5. Residents & Active Stays
  const res1 = await prisma.residentProfile.create({
    data: {
      organizationId: org.id,
      propertyId: krm.id,
      userId: residentUser.id,
      fullName: "Ananya Sharma",
      phone: "9900112233",
      email: "resident@urbanstay.in",
      emergencyContactName: "Rajesh Sharma",
      emergencyContactPhone: "9811223344",
      idDocType: "PAN",
      idDocLast4: "4821",
      kycStatus: "VERIFIED",
      agreementAccepted: true,
    },
  });

  const res2 = await prisma.residentProfile.create({
    data: {
      organizationId: org.id,
      propertyId: krm.id,
      fullName: "Karthik Reddy",
      phone: "9900112244",
      email: "karthik.r@example.com",
      emergencyContactName: "Srinivas Reddy",
      emergencyContactPhone: "9848011223",
      idDocType: "PASSPORT",
      idDocLast4: "9012",
      kycStatus: "VERIFIED",
      agreementAccepted: true,
    },
  });

  const res3 = await prisma.residentProfile.create({
    data: {
      organizationId: org.id,
      propertyId: krm.id,
      fullName: "Neha Verma",
      phone: "9900112255",
      email: "neha.v@example.com",
      kycStatus: "PENDING",
      agreementAccepted: true,
    },
  });

  const res4 = await prisma.residentProfile.create({
    data: {
      organizationId: org.id,
      propertyId: hsr.id,
      fullName: "Siddharth Joshi",
      phone: "9900112266",
      email: "siddharth.j@example.com",
      idDocType: "DL",
      idDocLast4: "7731",
      kycStatus: "VERIFIED",
      agreementAccepted: true,
    },
  });

  const stay1 = await prisma.stay.create({
    data: {
      organizationId: org.id,
      propertyId: krm.id,
      residentId: res1.id,
      bedId: bed101A.id,
      status: "ACTIVE",
      monthlyRentPaise: 1100000,
      depositPaise: 2000000,
      checkInDate: new Date("2026-10-01T00:00:00Z"),
    },
  });

  const stay2 = await prisma.stay.create({
    data: {
      organizationId: org.id,
      propertyId: krm.id,
      residentId: res2.id,
      bedId: bed101B.id,
      status: "NOTICE_GIVEN",
      monthlyRentPaise: 1100000,
      depositPaise: 2000000,
      checkInDate: new Date("2026-09-01T00:00:00Z"),
      noticeDate: new Date("2026-12-01T00:00:00Z"),
      expectedExitDate: new Date("2026-12-31T00:00:00Z"),
    },
  });

  const stay3 = await prisma.stay.create({
    data: {
      organizationId: org.id,
      propertyId: krm.id,
      residentId: res3.id,
      bedId: bed102A.id,
      status: "ACTIVE",
      monthlyRentPaise: 850000,
      depositPaise: 1500000,
      checkInDate: new Date("2026-11-15T00:00:00Z"),
    },
  });

  const stay4 = await prisma.stay.create({
    data: {
      organizationId: org.id,
      propertyId: hsr.id,
      residentId: res4.id,
      bedId: bedH101A.id,
      status: "ACTIVE",
      monthlyRentPaise: 1050000,
      depositPaise: 2000000,
      checkInDate: new Date("2026-10-10T00:00:00Z"),
    },
  });

  // 6. Invoices, Payments & Ledger Entries (Deposit separated from Revenue)
  const inv1 = await prisma.invoice.create({
    data: {
      organizationId: org.id,
      propertyId: krm.id,
      stayId: stay1.id,
      residentId: res1.id,
      billingCycle: "2026-12",
      rentPaise: 1100000,
      extrasPaise: 50000,
      totalPaise: 1150000,
      paidPaise: 1150000,
      status: "PAID",
      dueDate: new Date("2026-12-05T00:00:00Z"),
    },
  });

  const inv2 = await prisma.invoice.create({
    data: {
      organizationId: org.id,
      propertyId: krm.id,
      stayId: stay2.id,
      residentId: res2.id,
      billingCycle: "2026-12",
      rentPaise: 1100000,
      totalPaise: 1100000,
      paidPaise: 500000,
      status: "PARTIALLY_PAID",
      dueDate: new Date("2026-12-05T00:00:00Z"),
    },
  });

  const inv3 = await prisma.invoice.create({
    data: {
      organizationId: org.id,
      propertyId: krm.id,
      stayId: stay3.id,
      residentId: res3.id,
      billingCycle: "2026-12",
      rentPaise: 850000,
      totalPaise: 850000,
      paidPaise: 0,
      status: "ISSUED",
      dueDate: new Date("2026-12-05T00:00:00Z"),
    },
  });

  const pay1 = await prisma.payment.create({
    data: {
      organizationId: org.id,
      propertyId: krm.id,
      residentId: res1.id,
      stayId: stay1.id,
      invoiceId: inv1.id,
      amountPaise: 1150000,
      method: "UPI_ONLINE",
      status: "COMPLETED",
      idempotencyKey: "seed-pay-1",
      providerRef: "RZP_DEMO_991021",
      recordedById: residentUser.id,
    },
  });

  const pay2 = await prisma.payment.create({
    data: {
      organizationId: org.id,
      propertyId: krm.id,
      residentId: res2.id,
      stayId: stay2.id,
      invoiceId: inv2.id,
      amountPaise: 500000,
      method: "CASH",
      status: "COMPLETED",
      idempotencyKey: "seed-pay-2",
      proofNote: "Cash receipt #412",
      recordedById: accountant.id,
    },
  });

  await prisma.ledgerEntry.createMany({
    data: [
      // Deposits held (Liability)
      {
        organizationId: org.id,
        propertyId: krm.id,
        residentId: res1.id,
        stayId: stay1.id,
        category: "DEPOSIT_LIABILITY",
        amountPaise: 2000000,
        description: "Security deposit collected on check-in",
        isDeposit: true,
        actorId: admin.id,
      },
      {
        organizationId: org.id,
        propertyId: krm.id,
        residentId: res2.id,
        stayId: stay2.id,
        category: "DEPOSIT_LIABILITY",
        amountPaise: 2000000,
        description: "Security deposit collected on check-in",
        isDeposit: true,
        actorId: admin.id,
      },
      {
        organizationId: org.id,
        propertyId: krm.id,
        residentId: res3.id,
        stayId: stay3.id,
        category: "DEPOSIT_LIABILITY",
        amountPaise: 1500000,
        description: "Security deposit collected on check-in",
        isDeposit: true,
        actorId: admin.id,
      },
      {
        organizationId: org.id,
        propertyId: hsr.id,
        residentId: res4.id,
        stayId: stay4.id,
        category: "DEPOSIT_LIABILITY",
        amountPaise: 2000000,
        description: "Security deposit collected on check-in",
        isDeposit: true,
        actorId: admin.id,
      },
      // Dec Invoices & Payments
      {
        organizationId: org.id,
        propertyId: krm.id,
        residentId: res1.id,
        stayId: stay1.id,
        invoiceId: inv1.id,
        category: "RENT_CHARGE",
        amountPaise: 1150000,
        description: "Dec 2026 Rent + Laundry",
        isDeposit: false,
        actorId: accountant.id,
      },
      {
        organizationId: org.id,
        propertyId: krm.id,
        residentId: res1.id,
        stayId: stay1.id,
        invoiceId: inv1.id,
        paymentId: pay1.id,
        category: "PAYMENT_CREDIT",
        amountPaise: -1150000,
        description: "UPI Online Payment (RZP_DEMO_991021)",
        isDeposit: false,
        actorId: residentUser.id,
      },
      {
        organizationId: org.id,
        propertyId: krm.id,
        residentId: res2.id,
        stayId: stay2.id,
        invoiceId: inv2.id,
        category: "RENT_CHARGE",
        amountPaise: 1100000,
        description: "Dec 2026 Rent",
        isDeposit: false,
        actorId: accountant.id,
      },
      {
        organizationId: org.id,
        propertyId: krm.id,
        residentId: res2.id,
        stayId: stay2.id,
        invoiceId: inv2.id,
        paymentId: pay2.id,
        category: "PAYMENT_CREDIT",
        amountPaise: -500000,
        description: "Cash partial payment (#412)",
        isDeposit: false,
        actorId: accountant.id,
      },
      {
        organizationId: org.id,
        propertyId: krm.id,
        residentId: res3.id,
        stayId: stay3.id,
        invoiceId: inv3.id,
        category: "RENT_CHARGE",
        amountPaise: 850000,
        description: "Dec 2026 Rent",
        isDeposit: false,
        actorId: accountant.id,
      },
    ],
  });

  // 7. Maintenance Tickets, Expenses & Announcements
  await prisma.maintenanceTicket.createMany({
    data: [
      {
        organizationId: org.id,
        propertyId: krm.id,
        residentId: res1.id,
        roomId: room101.id,
        bedId: bed101A.id,
        title: "AC water dripping in Room 101",
        description: "Indoor unit condensate pipe appears clogged.",
        category: "Electrical / AC",
        priority: "HIGH",
        status: "IN_PROGRESS",
        assignedToId: maintenance.id,
      },
      {
        organizationId: org.id,
        propertyId: krm.id,
        residentId: res3.id,
        roomId: room102.id,
        bedId: bed102A.id,
        title: "Ceiling fan regulator broken (Bed 102-C)",
        description: "Sparking sound when turned above speed 2.",
        category: "Electrical",
        priority: "EMERGENCY",
        status: "OPEN",
        assignedToId: maintenance.id,
      },
    ],
  });

  await prisma.expense.createMany({
    data: [
      {
        organizationId: org.id,
        propertyId: krm.id,
        category: "Electricity",
        vendor: "BESCOM",
        amountPaise: 1840000,
        description: "November 2026 commercial power bill",
        expenseDate: new Date("2026-12-02T00:00:00Z"),
        recordedById: accountant.id,
      },
      {
        organizationId: org.id,
        propertyId: krm.id,
        category: "Housekeeping",
        vendor: "CleanPro Services",
        amountPaise: 950000,
        description: "Monthly housekeeping & sanitization",
        expenseDate: new Date("2026-12-03T00:00:00Z"),
        recordedById: accountant.id,
      },
    ],
  });

  await prisma.announcement.createMany({
    data: [
      {
        organizationId: org.id,
        propertyId: krm.id,
        title: "Solar Water Heater Maintenance",
        body: "Hot water supply will be paused between 2 PM and 4 PM tomorrow for descaling.",
        channel: "IN_APP",
        dedupeKey: "seed-ann-1",
        createdById: warden.id,
      },
      {
        organizationId: org.id,
        title: "December Rent Due Reminder",
        body: "Kindly clear December dues via UPI in your Resident Portal to avoid late fees.",
        targetRole: "RESIDENT",
        channel: "IN_APP",
        dedupeKey: "seed-ann-2",
        createdById: accountant.id,
      },
    ],
  });

  await prisma.auditLog.create({
    data: {
      organizationId: org.id,
      propertyId: krm.id,
      actorId: owner.id,
      action: "SYSTEM_SEED_INITIALIZED",
      entityType: "Organization",
      entityId: org.id,
      afterData: { properties: 2, residents: 4 },
      reason: "Initial demo environment setup",
    },
  });

  console.log("Seed complete! Demo login password: Password@123");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
  });
