import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/rbac";
import { handleApiError, NotFoundError } from "@/lib/errors";
import { giveCheckoutNotice, prepareCheckoutSettlement } from "@/services/settlement.service";

const settlementActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("GIVE_NOTICE"),
    stayId: z.string().min(1),
    expectedExitDate: z.string(),
  }),
  z.object({
    action: z.literal("PREPARE_SETTLEMENT"),
    stayId: z.string().min(1),
    deductions: z
      .array(
        z.object({
          label: z.string().min(1),
          amountINR: z.number().nonnegative(),
        })
      )
      .default([]),
  }),
]);

export async function GET(req: NextRequest) {
  try {
    const session = await requireAuth(req);
    const propertyId = req.nextUrl.searchParams.get("propertyId");
    requirePermission(session, "finance:read", propertyId);

    const settlements = await db.checkoutSettlement.findMany({
      where: {
        organizationId: session.organizationId,
        ...(propertyId
          ? { propertyId }
          : session.propertyIds.length > 0
            ? { propertyId: { in: session.propertyIds } }
            : {}),
      },
      include: {
        resident: { select: { id: true, fullName: true, phone: true } },
        property: { select: { name: true, code: true } },
        stay: { include: { bed: { select: { label: true } } } },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ settlements });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await requireAuth(req);
    const body = settlementActionSchema.parse(await req.json());

    const stay = await db.stay.findFirst({
      where: { id: body.stayId, organizationId: session.organizationId },
      select: { propertyId: true },
    });
    if (!stay) {
      throw new NotFoundError("Stay not found");
    }

    requirePermission(session, "stay:checkout", stay.propertyId);

    if (body.action === "GIVE_NOTICE") {
      const updated = await giveCheckoutNotice({
        organizationId: session.organizationId,
        stayId: body.stayId,
        expectedExitDate: new Date(body.expectedExitDate),
        actorId: session.userId,
      });
      return NextResponse.json({ stay: updated });
    }

    const settlement = await prepareCheckoutSettlement({
      organizationId: session.organizationId,
      stayId: body.stayId,
      deductions: body.deductions.map((d) => ({
        label: d.label,
        amountPaise: Math.round(d.amountINR * 100),
      })),
      actorId: session.userId,
    });

    return NextResponse.json({ settlement }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
