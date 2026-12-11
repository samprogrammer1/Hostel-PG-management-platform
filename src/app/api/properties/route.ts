import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/rbac";
import { ConflictError, handleApiError } from "@/lib/errors";
import { recordAudit } from "@/services/audit.service";
import { PropertyMode } from "@/generated/prisma/client";

const createPropertySchema = z.object({
  name: z.string().min(2).max(120),
  code: z.string().min(2).max(20).toUpperCase(),
  mode: z.nativeEnum(PropertyMode).default("PG"),
  address: z.string().min(3),
  city: z.string().min(2),
  floorCount: z.number().int().min(1).max(20).default(1),
});

export async function GET(req: NextRequest) {
  try {
    const session = await requireAuth(req);
    requirePermission(session, "property:read");

    const includeArchived = req.nextUrl.searchParams.get("includeArchived") === "true";

    const properties = await db.property.findMany({
      where: {
        organizationId: session.organizationId,
        ...(includeArchived ? {} : { isArchived: false }),
        ...(session.propertyIds.length > 0 ? { id: { in: session.propertyIds } } : {}),
      },
      include: {
        beds: {
          select: { id: true, status: true, isSellable: true },
        },
        _count: {
          select: {
            rooms: true,
            stays: { where: { status: { in: ["ACTIVE", "NOTICE_GIVEN"] } } },
          },
        },
      },
      orderBy: { createdAt: "asc" },
    });

    const formatted = properties.map((p) => {
      const physicalBeds = p.beds.length;
      const sellableBeds = p.beds.filter((b) => b.isSellable && b.status !== "MAINTENANCE").length;
      const occupiedBeds = p.beds.filter((b) => b.status === "OCCUPIED").length;
      const vacantBeds = p.beds.filter((b) => b.status === "VACANT" && b.isSellable).length;
      const reservedBeds = p.beds.filter((b) => b.status === "RESERVED").length;
      const maintenanceBeds = p.beds.filter((b) => b.status === "MAINTENANCE" || b.status === "CLEANING").length;

      return {
        id: p.id,
        name: p.name,
        code: p.code,
        mode: p.mode,
        address: p.address,
        city: p.city,
        timezone: p.timezone,
        isArchived: p.isArchived,
        roomsCount: p._count.rooms,
        activeStaysCount: p._count.stays,
        metrics: {
          physicalBeds,
          sellableBeds,
          occupiedBeds,
          vacantBeds,
          reservedBeds,
          maintenanceBeds,
        },
      };
    });

    return NextResponse.json({ properties: formatted });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await requireAuth(req);
    requirePermission(session, "property:write");

    const body = createPropertySchema.parse(await req.json());

    const existing = await db.property.findUnique({
      where: {
        organizationId_code: {
          organizationId: session.organizationId,
          code: body.code,
        },
      },
    });
    if (existing) {
      throw new ConflictError(`Property code ${body.code} already exists`);
    }

    const created = await db.$transaction(async (tx) => {
      const property = await tx.property.create({
        data: {
          organizationId: session.organizationId,
          name: body.name,
          code: body.code,
          mode: body.mode,
          address: body.address,
          city: body.city,
        },
      });

      for (let i = 1; i <= body.floorCount; i++) {
        await tx.floor.create({
          data: {
            propertyId: property.id,
            name: `Floor ${i}`,
            number: i,
          },
        });
      }

      await recordAudit(
        {
          organizationId: session.organizationId,
          propertyId: property.id,
          actorId: session.userId,
          action: "PROPERTY_CREATED",
          entityType: "Property",
          entityId: property.id,
          afterData: { name: property.name, code: property.code, mode: property.mode },
        },
        tx
      );

      return property;
    });

    return NextResponse.json({ property: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
