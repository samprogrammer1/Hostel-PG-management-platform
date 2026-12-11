import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/rbac";
import { handleApiError } from "@/lib/errors";
import { recordAudit } from "@/services/audit.service";
import { TicketPriority } from "@/generated/prisma/client";

const createTicketSchema = z.object({
  propertyId: z.string().min(1).optional(),
  roomId: z.string().optional(),
  bedId: z.string().optional(),
  title: z.string().min(3).max(140),
  description: z.string().min(3).max(1000),
  category: z.string().min(2).max(60),
  priority: z.nativeEnum(TicketPriority).default("MEDIUM"),
});

export async function GET(req: NextRequest) {
  try {
    const session = await requireAuth(req);
    requirePermission(session, "ticket:read");

    const propertyId = req.nextUrl.searchParams.get("propertyId");
    if (propertyId) {
      requirePermission(session, "ticket:read", propertyId);
    }

    const tickets = await db.maintenanceTicket.findMany({
      where: {
        organizationId: session.organizationId,
        ...(session.role === "RESIDENT"
          ? { residentId: session.residentId ?? "__none__" }
          : propertyId
            ? { propertyId }
            : session.propertyIds.length > 0
              ? { propertyId: { in: session.propertyIds } }
              : {}),
      },
      include: {
        property: { select: { name: true, code: true } },
        room: { select: { roomNumber: true } },
        bed: { select: { label: true } },
        resident: { select: { fullName: true, phone: true } },
        assignedTo: { select: { id: true, name: true, email: true } },
      },
      orderBy: [{ priority: "desc" }, { createdAt: "desc" }],
    });

    return NextResponse.json({ tickets });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await requireAuth(req);
    requirePermission(session, "ticket:create");
    const body = createTicketSchema.parse(await req.json());

    let propertyId = body.propertyId;
    if (session.role === "RESIDENT") {
      const stay = await db.stay.findFirst({
        where: {
          residentId: session.residentId ?? "__none__",
          status: { in: ["ACTIVE", "NOTICE_GIVEN"] },
        },
        select: { propertyId: true, bedId: true, bed: { select: { roomId: true } } },
      });
      propertyId = stay?.propertyId ?? session.propertyIds[0];
      if (!propertyId) {
        return NextResponse.json({ error: "No active stay found for resident" }, { status: 400 });
      }
      body.bedId = body.bedId ?? stay?.bedId;
      body.roomId = body.roomId ?? stay?.bed.roomId;
    }

    if (!propertyId) {
      return NextResponse.json({ error: "propertyId is required" }, { status: 400 });
    }

    requirePermission(session, "ticket:create", propertyId);

    const ticket = await db.$transaction(async (tx) => {
      const created = await tx.maintenanceTicket.create({
        data: {
          organizationId: session.organizationId,
          propertyId,
          residentId: session.role === "RESIDENT" ? session.residentId : null,
          roomId: body.roomId ?? null,
          bedId: body.bedId ?? null,
          title: body.title,
          description: body.description,
          category: body.category,
          priority: body.priority,
          status: "OPEN",
        },
      });

      await recordAudit(
        {
          organizationId: session.organizationId,
          propertyId,
          actorId: session.userId,
          action: "TICKET_CREATED",
          entityType: "MaintenanceTicket",
          entityId: created.id,
          afterData: { title: created.title, priority: created.priority },
        },
        tx
      );

      return created;
    });

    return NextResponse.json({ ticket }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
