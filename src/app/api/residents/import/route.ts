import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/rbac";
import { handleApiError } from "@/lib/errors";
import { importResidentsCsv } from "@/services/import.service";

const importSchema = z.object({
  propertyId: z.string().min(1),
  batchKey: z.string().min(2).max(80),
  fileName: z.string().min(1).default("residents.csv"),
  csvText: z.string().min(5),
  dryRun: z.boolean().default(true),
});

export async function POST(req: NextRequest) {
  try {
    const session = await requireAuth(req);
    const body = importSchema.parse(await req.json());
    requirePermission(session, "resident:import", body.propertyId);

    const result = await importResidentsCsv({
      organizationId: session.organizationId,
      propertyId: body.propertyId,
      batchKey: body.batchKey,
      fileName: body.fileName,
      csvText: body.csvText,
      dryRun: body.dryRun,
      actorId: session.userId,
    });

    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
