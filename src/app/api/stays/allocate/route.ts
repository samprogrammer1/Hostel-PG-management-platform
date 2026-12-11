import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/rbac";
import { handleApiError } from "@/lib/errors";
import { allocateBed } from "@/services/allocation.service";

const allocateSchema = z.object({
  propertyId: z.string().min(1),
  residentId: z.string().min(1),
  bedId: z.string().min(1),
  mode: z.enum(["RESERVE", "CHECK_IN"]).default("CHECK_IN"),
  monthlyRentINR: z.number().positive().optional(),
  depositINR: z.number().nonnegative().optional(),
  holdHours: z.number().int().min(1).max(168).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const session = await requireAuth(req);
    const body = allocateSchema.parse(await req.json());
    requirePermission(session, "stay:allocate", body.propertyId);

    const stay = await allocateBed({
      organizationId: session.organizationId,
      propertyId: body.propertyId,
      residentId: body.residentId,
      bedId: body.bedId,
      mode: body.mode,
      monthlyRentPaise: body.monthlyRentINR !== undefined ? Math.round(body.monthlyRentINR * 100) : undefined,
      depositPaise: body.depositINR !== undefined ? Math.round(body.depositINR * 100) : undefined,
      holdHours: body.holdHours,
      actorId: session.userId,
    });

    return NextResponse.json({ stay }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
