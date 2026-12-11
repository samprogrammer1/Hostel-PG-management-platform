import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/rbac";
import { ConflictError, handleApiError, NotFoundError } from "@/lib/errors";
import { recordAudit } from "@/services/audit.service";
import { KycStatus } from "@/generated/prisma/client";

const updateResidentSchema = z.object({
  fullName: z.string().min(2).max(120).optional(),
  phone: z.string().min(10).max(15).optional(),
  email: z.string().email().optional(),
  emergencyContactName: z.string().optional(),
  emergencyContactPhone: z.string().optional(),
  idDocType: z.string().optional(),
  idDocLast4: z.string().max(4).optional(),
  kycStatus: z.nativeEnum(KycStatus).optional(),
  agreementAccepted: z.boolean().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ residentId: string }> }
) {
  try {
    const session = await requireAuth(req);
    const { residentId } = await context.params;
    const body = updateResidentSchema.parse(await req.json());

    const existing = await db.residentProfile.findFirst({
      where: { id: residentId, organizationId: session.organizationId },
    });
    if (!existing) {
      throw new NotFoundError("Resident not found");
    }

    requirePermission(session, "resident:write", existing.propertyId);

    const normalizedEmail = body.email ? body.email.trim().toLowerCase() : undefined;
    const normalizedPhone = body.phone ? body.phone.trim() : undefined;

    if (normalizedPhone && normalizedPhone !== existing.phone) {
      const phoneTaken = await db.residentProfile.findUnique({
        where: {
          organizationId_phone: {
            organizationId: session.organizationId,
            phone: normalizedPhone,
          },
        },
      });
      if (phoneTaken) {
        throw new ConflictError(`Phone ${normalizedPhone} is already assigned to another resident`);
      }
    }

    if (normalizedEmail && normalizedEmail !== existing.email) {
      const emailTaken = await db.user.findUnique({ where: { email: normalizedEmail } });
      if (emailTaken && emailTaken.id !== existing.userId) {
        throw new ConflictError(`Email ${normalizedEmail} is already in use`);
      }
    }

    const defaultHash =
      normalizedEmail && !existing.userId ? await bcrypt.hash("Password@123", 10) : null;

    const updated = await db.$transaction(async (tx) => {
      let linkedUserId = existing.userId;

      if (normalizedEmail && !linkedUserId && defaultHash) {
        const user = await tx.user.create({
          data: {
            email: normalizedEmail,
            phone: normalizedPhone ?? existing.phone,
            name: body.fullName?.trim() ?? existing.fullName,
            passwordHash: defaultHash,
          },
        });
        await tx.membership.create({
          data: {
            organizationId: session.organizationId,
            userId: user.id,
            role: "RESIDENT",
            propertyIds: [existing.propertyId],
          },
        });
        linkedUserId = user.id;
      } else if (linkedUserId && (normalizedEmail || body.fullName || normalizedPhone)) {
        await tx.user.update({
          where: { id: linkedUserId },
          data: {
            ...(normalizedEmail ? { email: normalizedEmail } : {}),
            ...(body.fullName ? { name: body.fullName.trim() } : {}),
            ...(normalizedPhone ? { phone: normalizedPhone } : {}),
          },
        });
      }

      const next = await tx.residentProfile.update({
        where: { id: residentId },
        data: {
          ...(body.fullName ? { fullName: body.fullName.trim() } : {}),
          ...(normalizedPhone ? { phone: normalizedPhone } : {}),
          ...(normalizedEmail ? { email: normalizedEmail } : {}),
          ...(body.emergencyContactName !== undefined
            ? { emergencyContactName: body.emergencyContactName || null }
            : {}),
          ...(body.emergencyContactPhone !== undefined
            ? { emergencyContactPhone: body.emergencyContactPhone || null }
            : {}),
          ...(body.idDocType !== undefined ? { idDocType: body.idDocType || null } : {}),
          ...(body.idDocLast4 !== undefined ? { idDocLast4: body.idDocLast4 || null } : {}),
          ...(body.kycStatus ? { kycStatus: body.kycStatus } : {}),
          ...(body.agreementAccepted !== undefined
            ? { agreementAccepted: body.agreementAccepted }
            : {}),
          userId: linkedUserId,
        },
      });

      await recordAudit(
        {
          organizationId: session.organizationId,
          propertyId: existing.propertyId,
          actorId: session.userId,
          action: "RESIDENT_UPDATED",
          entityType: "ResidentProfile",
          entityId: residentId,
          beforeData: {
            fullName: existing.fullName,
            email: existing.email,
            kycStatus: existing.kycStatus,
          },
          afterData: {
            fullName: next.fullName,
            email: next.email,
            kycStatus: next.kycStatus,
          },
        },
        tx
      );

      return next;
    });

    return NextResponse.json({ resident: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
