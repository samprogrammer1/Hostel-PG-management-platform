import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/rbac";
import { ForbiddenError, handleApiError } from "@/lib/errors";

export async function GET(req: NextRequest) {
  try {
    const session = await requireAuth(req);
    const residentId = req.nextUrl.searchParams.get("residentId");
    const propertyId = req.nextUrl.searchParams.get("propertyId");

    if (session.role === "RESIDENT") {
      if (residentId && residentId !== session.residentId) {
        throw new ForbiddenError("Residents can only view their own ledger");
      }
      const entries = await db.ledgerEntry.findMany({
        where: {
          organizationId: session.organizationId,
          residentId: session.residentId ?? "__none__",
        },
        orderBy: { createdAt: "desc" },
      });
      return NextResponse.json({ entries });
    }

    requirePermission(session, "finance:read", propertyId);

    const entries = await db.ledgerEntry.findMany({
      where: {
        organizationId: session.organizationId,
        ...(residentId ? { residentId } : {}),
        ...(propertyId
          ? { propertyId }
          : session.propertyIds.length > 0
            ? { propertyId: { in: session.propertyIds } }
            : {}),
      },
      include: {
        resident: { select: { id: true, fullName: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 200,
    });

    return NextResponse.json({ entries });
  } catch (err) {
    return handleApiError(err);
  }
}
