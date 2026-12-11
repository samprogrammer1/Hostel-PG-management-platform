import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/rbac";
import { ForbiddenError, handleApiError, NotFoundError } from "@/lib/errors";
import { recordAudit } from "@/services/audit.service";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ membershipId: string }> }
) {
  try {
    const session = await requireAuth(req);
    requirePermission(session, "staff:manage");
    const { membershipId } = await context.params;

    const membership = await db.membership.findFirst({
      where: {
        id: membershipId,
        organizationId: session.organizationId,
      },
    });

    if (!membership) {
      throw new NotFoundError("Staff membership not found");
    }
    if (membership.role === "OWNER") {
      throw new ForbiddenError("Cannot revoke organization owner");
    }

    const updated = await db.$transaction(async (tx) => {
      const m = await tx.membership.update({
        where: { id: membershipId },
        data: {
          isActive: false,
          revokedAt: new Date(),
        },
      });

      // Increment sessionVersion to immediately invalidate any active JWTs
      await tx.user.update({
        where: { id: membership.userId },
        data: { sessionVersion: { increment: 1 } },
      });

      await recordAudit(
        {
          organizationId: session.organizationId,
          actorId: session.userId,
          action: "STAFF_ACCESS_REVOKED",
          entityType: "Membership",
          entityId: membershipId,
          beforeData: { isActive: membership.isActive, role: membership.role },
          afterData: { isActive: false },
        },
        tx
      );

      return m;
    });

    return NextResponse.json({ membership: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
