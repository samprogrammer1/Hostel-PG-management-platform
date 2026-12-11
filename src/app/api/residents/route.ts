import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/rbac";
import { ConflictError, handleApiError } from "@/lib/errors";
import { recordAudit } from "@/services/audit.service";
import { KycStatus } from "@/generated/prisma/client";

const createResidentSchema = z.object({
  propertyId: z.string().min(1),
  fullName: z.string().min(2).max(120),
  phone: z.string().min(10).max(15),
  email: z.string().email("Valid email is required for resident portal login"),
  password: z.string().min(6).default("Password@123"),
  emergencyContactName: z.string().optional(),
  emergencyContactPhone: z.string().optional(),
  idDocType: z.string().optional(),
  idDocLast4: z.string().max(4).optional(),
  kycStatus: z.nativeEnum(KycStatus).default("PENDING"),
  agreementAccepted: z.boolean().default(false),
});

export async function GET(req: NextRequest) {
  try {
    const session = await requireAuth(req);
    requirePermission(session, "resident:read");

    const propertyId = req.nextUrl.searchParams.get("propertyId");
    const q = req.nextUrl.searchParams.get("q")?.trim();

    if (propertyId) {
      requirePermission(session, "resident:read", propertyId);
    }

    const residents = await db.residentProfile.findMany({
      where: {
        organizationId: session.organizationId,
        ...(propertyId
          ? { propertyId }
          : session.propertyIds.length > 0
            ? { propertyId: { in: session.propertyIds } }
            : {}),
        ...(q
          ? {
              OR: [
                { fullName: { contains: q, mode: "insensitive" } },
                { phone: { contains: q } },
                { email: { contains: q, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      include: {
        property: { select: { id: true, name: true, code: true } },
        stays: {
          orderBy: { createdAt: "desc" },
          include: {
            bed: { include: { room: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ residents });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await requireAuth(req);
    const body = createResidentSchema.parse(await req.json());
    requirePermission(session, "resident:write", body.propertyId);

    const existing = await db.residentProfile.findUnique({
      where: {
        organizationId_phone: {
          organizationId: session.organizationId,
          phone: body.phone.trim(),
        },
      },
    });
    if (existing) {
      throw new ConflictError(`Resident with phone ${body.phone} already exists`);
    }

    const normalizedEmail = body.email.trim().toLowerCase();
    const existingUser = await db.user.findUnique({ where: { email: normalizedEmail } });
    if (existingUser) {
      throw new ConflictError(`An account with email ${normalizedEmail} already exists`);
    }

    const passwordHash = await bcrypt.hash(body.password, 10);

    const resident = await db.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: normalizedEmail,
          phone: body.phone.trim(),
          name: body.fullName.trim(),
          passwordHash,
        },
      });
      await tx.membership.create({
        data: {
          organizationId: session.organizationId,
          userId: user.id,
          role: "RESIDENT",
          propertyIds: [body.propertyId],
        },
      });
      const linkedUserId = user.id;

      const created = await tx.residentProfile.create({
        data: {
          organizationId: session.organizationId,
          propertyId: body.propertyId,
          userId: linkedUserId,
          fullName: body.fullName.trim(),
          phone: body.phone.trim(),
          email: normalizedEmail,
          emergencyContactName: body.emergencyContactName ?? null,
          emergencyContactPhone: body.emergencyContactPhone ?? null,
          idDocType: body.idDocType ?? null,
          idDocLast4: body.idDocLast4 ?? null,
          kycStatus: body.kycStatus,
          agreementAccepted: body.agreementAccepted,
        },
      });

      await recordAudit(
        {
          organizationId: session.organizationId,
          propertyId: body.propertyId,
          actorId: session.userId,
          action: "RESIDENT_CREATED",
          entityType: "ResidentProfile",
          entityId: created.id,
          afterData: {
            fullName: created.fullName,
            phone: created.phone,
            kycStatus: created.kycStatus,
            portalLoginProvisioned: Boolean(linkedUserId),
          },
        },
        tx
      );

      return created;
    });

    return NextResponse.json({ resident }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
