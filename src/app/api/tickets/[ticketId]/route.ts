import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/rbac";
import { ForbiddenError, handleApiError, NotFoundError } from "@/lib/errors";
import { recordAudit } from "@/services/audit.service";
import { TicketStatus } from "@/generated/prisma/client";

const updateTicketSchema = z.object({
  status: z.nativeEnum(TicketStatus).optional(),
  assignedToId: z.string().nullable().optional(),
  resolutionNote: z.string().max(500).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ ticketId: string }> }
) {
  try {
    const session = await requireAuth(req);
    const { ticketId } = await context.params;
    const body = updateTicketSchema.parse(await req.json());

    const existing = await db.maintenanceTicket.findFirst({
      where: { id: ticketId, organizationId: session.organizationId },
    });
    if (!existing) {
      throw new NotFoundError("Ticket not found");
    }

    if (session.role === "RESIDENT") {
      if (existing.residentId !== session.residentId || body.status !== "REOPENED") {
        throw new ForbiddenError("Residents can only reopen their own resolved/closed tickets");
      }
    } else {
      requirePermission(session, "ticket:update", existing.propertyId);
      if (body.assignedToId !== undefined) {
        requirePermission(session, "ticket:assign", existing.propertyId);
      }
    }

    const isReopen = body.status === "REOPENED";
    const isClose = body.status === "CLOSED" || body.status === "RESOLVED";

    const updated = await db.$transaction(async (tx) => {
      const next = await tx.maintenanceTicket.update({
        where: { id: ticketId },
        data: {
          ...(body.status ? { status: body.status } : {}),
          ...(body.assignedToId !== undefined ? { assignedToId: body.assignedToId } : {}),
          ...(body.resolutionNote !== undefined ? { resolutionNote: body.resolutionNote } : {}),
          ...(isReopen ? { reopenedCount: { increment: 1 }, closedAt: null } : {}),
          ...(isClose ? { closedAt: new Date() } : {}),
        },
      });

      await recordAudit(
        {
          organizationId: session.organizationId,
          propertyId: existing.propertyId,
          actorId: session.userId,
          action: isReopen ? "TICKET_REOPENED" : "TICKET_UPDATED",
          entityType: "MaintenanceTicket",
          entityId: ticketId,
          beforeData: { status: existing.status, assignedToId: existing.assignedToId },
          afterData: { status: next.status, assignedToId: next.assignedToId },
        },
        tx
      );

      return next;
    });

    return NextResponse.json({ ticket: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
