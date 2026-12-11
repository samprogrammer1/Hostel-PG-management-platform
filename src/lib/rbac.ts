import { Role } from "@/generated/prisma/client";
import { SessionUser } from "@/lib/auth";
import { ForbiddenError } from "@/lib/errors";

export type Permission =
  | "org:manage"
  | "property:read"
  | "property:write"
  | "staff:read"
  | "staff:manage"
  | "inventory:read"
  | "inventory:write"
  | "resident:read"
  | "resident:write"
  | "resident:import"
  | "stay:allocate"
  | "stay:transfer"
  | "stay:checkout"
  | "finance:read"
  | "finance:billing"
  | "finance:payment"
  | "finance:refund"
  | "finance:expense"
  | "ticket:read"
  | "ticket:create"
  | "ticket:assign"
  | "ticket:update"
  | "announcement:read"
  | "announcement:write"
  | "audit:read"
  | "export:read";

const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  OWNER: [
    "org:manage",
    "property:read",
    "property:write",
    "staff:read",
    "staff:manage",
    "inventory:read",
    "inventory:write",
    "resident:read",
    "resident:write",
    "resident:import",
    "stay:allocate",
    "stay:transfer",
    "stay:checkout",
    "finance:read",
    "finance:billing",
    "finance:payment",
    "finance:refund",
    "finance:expense",
    "ticket:read",
    "ticket:create",
    "ticket:assign",
    "ticket:update",
    "announcement:read",
    "announcement:write",
    "audit:read",
    "export:read",
  ],
  ADMIN: [
    "property:read",
    "property:write",
    "staff:read",
    "staff:manage",
    "inventory:read",
    "inventory:write",
    "resident:read",
    "resident:write",
    "resident:import",
    "stay:allocate",
    "stay:transfer",
    "stay:checkout",
    "finance:read",
    "finance:billing",
    "finance:payment",
    "finance:expense",
    "ticket:read",
    "ticket:create",
    "ticket:assign",
    "ticket:update",
    "announcement:read",
    "announcement:write",
    "audit:read",
    "export:read",
  ],
  ACCOUNTANT: [
    "property:read",
    "inventory:read",
    "resident:read",
    "stay:checkout",
    "finance:read",
    "finance:billing",
    "finance:payment",
    "finance:refund",
    "finance:expense",
    "announcement:read",
    "export:read",
  ],
  WARDEN: [
    "property:read",
    "inventory:read",
    "resident:read",
    "resident:write",
    "stay:allocate",
    "stay:transfer",
    "ticket:read",
    "ticket:create",
    "ticket:assign",
    "ticket:update",
    "announcement:read",
    "announcement:write",
  ],
  MAINTENANCE: [
    "property:read",
    "inventory:read",
    "ticket:read",
    "ticket:update",
    "announcement:read",
  ],
  RESIDENT: [
    "property:read",
    "announcement:read",
    "ticket:create",
    "ticket:read",
    "finance:payment",
  ],
};

export function hasPermission(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

export function assertPropertyScope(session: SessionUser, propertyId: string | null | undefined): void {
  if (!propertyId) return;
  // Empty propertyIds means org-wide access (typically OWNER / org ADMIN)
  if (session.propertyIds.length === 0) {
    if (session.role === "OWNER" || session.role === "ADMIN" || session.role === "ACCOUNTANT") {
      return;
    }
    throw new ForbiddenError("No property scope assigned to this account");
  }

  if (!session.propertyIds.includes(propertyId)) {
    throw new ForbiddenError("Access denied for this property");
  }
}

export function requirePermission(
  session: SessionUser,
  permission: Permission,
  propertyId?: string | null
): void {
  if (!hasPermission(session.role, permission)) {
    throw new ForbiddenError(`Role ${session.role} lacks permission: ${permission}`);
  }
  if (propertyId) {
    assertPropertyScope(session, propertyId);
  }
}
