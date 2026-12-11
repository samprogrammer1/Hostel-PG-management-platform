import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { requirePermission } from "@/lib/rbac";
import { handleApiError, ValidationError } from "@/lib/errors";

function escapeCsv(val: unknown): string {
  const s = String(val ?? "");
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export async function GET(req: NextRequest) {
  try {
    const session = await requireAuth(req);
    const propertyId = req.nextUrl.searchParams.get("propertyId");
    const type = req.nextUrl.searchParams.get("type") ?? "invoices";

    requirePermission(session, "export:read", propertyId);

    const scopeWhere = {
      organizationId: session.organizationId,
      ...(propertyId
        ? { propertyId }
        : session.propertyIds.length > 0
          ? { propertyId: { in: session.propertyIds } }
          : {}),
    };

    let csv = "";
    let filename = `${type}-export.csv`;

    if (type === "invoices") {
      const rows = await db.invoice.findMany({
        where: scopeWhere,
        include: {
          resident: { select: { fullName: true, phone: true } },
          property: { select: { code: true } },
        },
        orderBy: { issuedAt: "desc" },
      });
      const header = "Property,Resident,Phone,Cycle,TotalINR,PaidINR,BalanceINR,Status,DueDate";
      const lines = rows.map((r) =>
        [
          r.property.code,
          r.resident.fullName,
          r.resident.phone,
          r.billingCycle,
          (r.totalPaise / 100).toFixed(2),
          (r.paidPaise / 100).toFixed(2),
          ((r.totalPaise - r.paidPaise) / 100).toFixed(2),
          r.status,
          r.dueDate.toISOString().slice(0, 10),
        ]
          .map(escapeCsv)
          .join(",")
      );
      csv = [header, ...lines].join("\n");
    } else if (type === "residents") {
      const rows = await db.residentProfile.findMany({
        where: scopeWhere,
        include: { property: { select: { code: true } } },
        orderBy: { createdAt: "desc" },
      });
      const header = "Property,FullName,Phone,Email,KYCStatus,AgreementAccepted";
      const lines = rows.map((r) =>
        [r.property.code, r.fullName, r.phone, r.email ?? "", r.kycStatus, r.agreementAccepted]
          .map(escapeCsv)
          .join(",")
      );
      csv = [header, ...lines].join("\n");
    } else {
      throw new ValidationError("Unsupported export type");
    }

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
