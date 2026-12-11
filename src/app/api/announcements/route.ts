import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/rbac";
import { handleApiError } from "@/lib/errors";
import { recordAudit } from "@/services/audit.service";
import { Role } from "@/generated/prisma/client";

const createAnnouncementSchema = z.object({
  propertyId: z.string().nullable().optional(),
  title: z.string().min(3).max(140),
  body: z.string().min(3).max(1500),
  targetRole: z.nativeEnum(Role).nullable().optional(),
  channel: z.enum(["IN_APP", "WHATSAPP_LOG", "EMAIL_LOG"]).default("IN_APP"),
  dedupeKey: z.string().max(100).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const session = await requireAuth(req);
    requirePermission(session, "announcement:read");

    const announcements = await db.announcement.findMany({
      where: {
        organizationId: session.organizationId,
        ...(session.propertyIds.length > 0
          ? { OR: [{ propertyId: null }, { propertyId: { in: session.propertyIds } }] }
          : {}),
        ...(session.role === "RESIDENT"
          ? { OR: [{ targetRole: null }, { targetRole: "RESIDENT" }] }
          : {}),
      },
      include: {
        property: { select: { name: true, code: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    });

    return NextResponse.json({ announcements });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await requireAuth(req);
    const body = createAnnouncementSchema.parse(await req.json());
    requirePermission(session, "announcement:write", body.propertyId ?? undefined);

    if (body.dedupeKey) {
      const existing = await db.announcement.findUnique({
        where: {
          organizationId_dedupeKey: {
            organizationId: session.organizationId,
            dedupeKey: body.dedupeKey,
          },
        },
      });
      if (existing) {
        return NextResponse.json({ announcement: existing, deduplicated: true });
      }
    }

    const announcement = await db.$transaction(async (tx) => {
      const created = await tx.announcement.create({
        data: {
          organizationId: session.organizationId,
          propertyId: body.propertyId ?? null,
          title: body.title,
          body: body.body,
          targetRole: body.targetRole ?? null,
          channel: body.channel,
          dedupeKey: body.dedupeKey ?? null,
          createdById: session.userId,
        },
      });

      await recordAudit(
        {
          organizationId: session.organizationId,
          propertyId: body.propertyId ?? null,
          actorId: session.userId,
          action: "ANNOUNCEMENT_PUBLISHED",
          entityType: "Announcement",
          entityId: created.id,
          afterData: { title: created.title, channel: created.channel },
        },
        tx
      );

      return created;
    });

    return NextResponse.json({ announcement, deduplicated: false }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
