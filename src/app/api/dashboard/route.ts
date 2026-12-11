import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { assertPropertyScope } from "@/lib/rbac";
import { handleApiError } from "@/lib/errors";

export async function GET(req: NextRequest) {
  try {
    const session = await requireAuth(req);
    const propertyId = req.nextUrl.searchParams.get("propertyId");

    if (session.role === "RESIDENT") {
      const resident = await db.residentProfile.findUnique({
        where: { id: session.residentId ?? "__none__" },
        include: {
          property: true,
          stays: {
            orderBy: { createdAt: "desc" },
            include: {
              bed: { include: { room: { include: { floor: true } } } },
            },
          },
          invoices: { orderBy: { issuedAt: "desc" } },
          payments: { orderBy: { createdAt: "desc" } },
          tickets: { orderBy: { createdAt: "desc" } },
        },
      });

      return NextResponse.json({
        mode: "RESIDENT_PORTAL",
        resident,
      });
    }

    if (propertyId) {
      assertPropertyScope(session, propertyId);
    }

    const propFilter = propertyId
      ? { id: propertyId }
      : session.propertyIds.length > 0
        ? { id: { in: session.propertyIds } }
        : {};

    const scopeWhere = {
      organizationId: session.organizationId,
      ...(propertyId
        ? { propertyId }
        : session.propertyIds.length > 0
          ? { propertyId: { in: session.propertyIds } }
          : {}),
    };

    const [beds, openInvoices, openTickets, noticeStays, recentAudits] = await Promise.all([
      db.bed.findMany({
        where: {
          property: {
            organizationId: session.organizationId,
            isArchived: false,
            ...propFilter,
          },
        },
        select: { status: true, isSellable: true },
      }),
      db.invoice.findMany({
        where: { ...scopeWhere, status: { in: ["ISSUED", "PARTIALLY_PAID"] } },
        include: {
          resident: { select: { fullName: true, phone: true } },
          property: { select: { code: true } },
        },
        orderBy: { dueDate: "asc" },
      }),
      db.maintenanceTicket.findMany({
        where: { ...scopeWhere, status: { in: ["OPEN", "IN_PROGRESS", "REOPENED"] } },
        include: {
          property: { select: { code: true } },
          room: { select: { roomNumber: true } },
        },
        orderBy: [{ priority: "desc" }, { createdAt: "desc" }],
      }),
      db.stay.findMany({
        where: { ...scopeWhere, status: "NOTICE_GIVEN" },
        include: {
          resident: { select: { fullName: true, phone: true } },
          bed: { select: { label: true } },
          property: { select: { code: true } },
        },
      }),
      db.auditLog.findMany({
        where: { organizationId: session.organizationId },
        include: { actor: { select: { name: true, email: true } } },
        orderBy: { createdAt: "desc" },
        take: 15,
      }),
    ]);

    const physicalBeds = beds.length;
    const sellableBeds = beds.filter((b) => b.isSellable && b.status !== "MAINTENANCE").length;
    const occupiedBeds = beds.filter((b) => b.status === "OCCUPIED").length;
    const vacantBeds = beds.filter((b) => b.status === "VACANT" && b.isSellable).length;
    const reservedBeds = beds.filter((b) => b.status === "RESERVED").length;
    const maintenanceOrCleaningBeds = beds.filter(
      (b) => b.status === "MAINTENANCE" || b.status === "CLEANING"
    ).length;

    const overdueTotalPaise = openInvoices.reduce(
      (sum, inv) => sum + Math.max(0, inv.totalPaise - inv.paidPaise),
      0
    );

    return NextResponse.json({
      mode: "COMMAND_CENTER",
      refreshedAt: new Date().toISOString(),
      occupancy: {
        physicalBeds,
        sellableBeds,
        occupiedBeds,
        vacantBeds,
        reservedBeds,
        maintenanceOrCleaningBeds,
        occupancyRatePct: sellableBeds > 0 ? Math.round((occupiedBeds / sellableBeds) * 100) : 0,
      },
      overdueTotalPaise,
      overdueInvoices: openInvoices.slice(0, 10),
      openTicketsCount: openTickets.length,
      emergencyTicketsCount: openTickets.filter((t) => t.priority === "EMERGENCY").length,
      openTickets: openTickets.slice(0, 10),
      upcomingDepartures: noticeStays,
      recentAudits: session.role === "OWNER" || session.role === "ADMIN" ? recentAudits : [],
    });
  } catch (err) {
    return handleApiError(err);
  }
}
