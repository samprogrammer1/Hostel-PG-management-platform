import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/rbac";
import { ConflictError, handleApiError } from "@/lib/errors";
import { recordAudit } from "@/services/audit.service";
import { Role } from "@/generated/prisma/client";

const inviteStaffSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  phone: z.string().min(8).max(15).optional(),
  password: z.string().min(6).default("Password@123"),
  role: z.enum(["ADMIN", "ACCOUNTANT", "WARDEN", "MAINTENANCE"]),
  propertyIds: z.array(z.string()).default([]),
});

export async function GET(req: NextRequest) {
  try {
    const session = await requireAuth(req);
    requirePermission(session, "staff:read");

    const memberships = await db.membership.findMany({
      where: {
        organizationId: session.organizationId,
        role: { not: "RESIDENT" },
      },
      include: {
        user: {
          select: { id: true, name: true, email: true, phone: true, isActive: true, createdAt: true },
        },
      },
      orderBy: { createdAt: "asc" },
    });

    return NextResponse.json({
      staff: memberships.map((m) => ({
        membershipId: m.id,
        userId: m.user.id,
        name: m.user.name,
        email: m.user.email,
        phone: m.user.phone,
        role: m.role,
        propertyIds: m.propertyIds,
        isActive: m.isActive,
        revokedAt: m.revokedAt,
      })),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await requireAuth(req);
    requirePermission(session, "staff:manage");

    const body = inviteStaffSchema.parse(await req.json());
    const email = body.email.trim().toLowerCase();

    const existingUser = await db.user.findUnique({ where: { email } });
    if (existingUser) {
      const existingMembership = await db.membership.findUnique({
        where: {
          organizationId_userId: {
            organizationId: session.organizationId,
            userId: existingUser.id,
          },
        },
      });
      if (existingMembership) {
        throw new ConflictError("User is already a member of this organization");
      }
    }

    const passwordHash = await bcrypt.hash(body.password, 10);

    const result = await db.$transaction(async (tx) => {
      const user =
        existingUser ??
        (await tx.user.create({
          data: {
            email,
            name: body.name,
            phone: body.phone ?? null,
            passwordHash,
          },
        }));

      const membership = await tx.membership.create({
        data: {
          organizationId: session.organizationId,
          userId: user.id,
          role: body.role as Role,
          propertyIds: body.propertyIds,
        },
      });

      await recordAudit(
        {
          organizationId: session.organizationId,
          actorId: session.userId,
          action: "STAFF_INVITED",
          entityType: "Membership",
          entityId: membership.id,
          afterData: { email, role: body.role, propertyIds: body.propertyIds },
        },
        tx
      );

      return { user, membership };
    });

    return NextResponse.json(
      {
        staff: {
          membershipId: result.membership.id,
          userId: result.user.id,
          name: result.user.name,
          email: result.user.email,
          role: result.membership.role,
          propertyIds: result.membership.propertyIds,
          isActive: result.membership.isActive,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
