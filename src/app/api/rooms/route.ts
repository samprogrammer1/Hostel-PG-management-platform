import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/rbac";
import { ConflictError, handleApiError, NotFoundError } from "@/lib/errors";
import { recordAudit } from "@/services/audit.service";

const createRoomSchema = z.object({
  propertyId: z.string().min(1),
  floorId: z.string().min(1),
  roomNumber: z.string().min(1).max(20),
  roomType: z.string().min(2).max(50),
  monthlyRentINR: z.number().positive(),
  depositINR: z.number().nonnegative(),
  capacity: z.number().int().min(1).max(12),
  amenities: z.array(z.string()).default([]),
});

export async function GET(req: NextRequest) {
  try {
    const session = await requireAuth(req);
    requirePermission(session, "inventory:read");

    const propertyId = req.nextUrl.searchParams.get("propertyId");
    if (propertyId) {
      requirePermission(session, "inventory:read", propertyId);
    }

    const rooms = await db.room.findMany({
      where: {
        property: {
          organizationId: session.organizationId,
          isArchived: false,
          ...(propertyId
            ? { id: propertyId }
            : session.propertyIds.length > 0
              ? { id: { in: session.propertyIds } }
              : {}),
        },
      },
      include: {
        floor: true,
        property: { select: { id: true, name: true, code: true } },
        beds: {
          orderBy: { label: "asc" },
          include: {
            stays: {
              where: { status: { in: ["ACTIVE", "RESERVED", "NOTICE_GIVEN"] } },
              include: {
                resident: {
                  select: { id: true, fullName: true, phone: true, kycStatus: true },
                },
              },
              take: 1,
            },
          },
        },
      },
      orderBy: [{ propertyId: "asc" }, { roomNumber: "asc" }],
    });

    return NextResponse.json({ rooms });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await requireAuth(req);
    const body = createRoomSchema.parse(await req.json());
    requirePermission(session, "inventory:write", body.propertyId);

    const floor = await db.floor.findFirst({
      where: {
        id: body.floorId,
        propertyId: body.propertyId,
        property: { organizationId: session.organizationId },
      },
    });
    if (!floor) {
      throw new NotFoundError("Floor not found in this property");
    }

    const existing = await db.room.findUnique({
      where: {
        propertyId_roomNumber: {
          propertyId: body.propertyId,
          roomNumber: body.roomNumber,
        },
      },
    });
    if (existing) {
      throw new ConflictError(`Room ${body.roomNumber} already exists in this property`);
    }

    const room = await db.$transaction(async (tx) => {
      const created = await tx.room.create({
        data: {
          propertyId: body.propertyId,
          floorId: body.floorId,
          roomNumber: body.roomNumber,
          roomType: body.roomType,
          monthlyRentPaise: Math.round(body.monthlyRentINR * 100),
          depositPaise: Math.round(body.depositINR * 100),
          capacity: body.capacity,
          amenities: body.amenities,
        },
      });

      const letters = "ABCDEFGHIJKL";
      for (let i = 0; i < body.capacity; i++) {
        await tx.bed.create({
          data: {
            propertyId: body.propertyId,
            roomId: created.id,
            label: `${body.roomNumber}-${letters[i] ?? i + 1}`,
            status: "VACANT",
            isSellable: true,
          },
        });
      }

      await recordAudit(
        {
          organizationId: session.organizationId,
          propertyId: body.propertyId,
          actorId: session.userId,
          action: "ROOM_CREATED",
          entityType: "Room",
          entityId: created.id,
          afterData: { roomNumber: body.roomNumber, capacity: body.capacity },
        },
        tx
      );

      return tx.room.findUnique({
        where: { id: created.id },
        include: { beds: true, floor: true },
      });
    });

    return NextResponse.json({ room }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
