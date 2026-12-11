import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { UnauthorizedError } from "@/lib/errors";
import { Role } from "@/generated/prisma/client";

export const SESSION_COOKIE_NAME = "awasops_session";

function getJwtSecret(): Uint8Array {
  const secret = process.env.JWT_SECRET || "dev-hostel-ops-secret-change-in-production-32chars";
  return new TextEncoder().encode(secret);
}

export interface JwtPayload {
  userId: string;
  organizationId: string;
  sessionVersion: number;
}

export interface SessionUser {
  userId: string;
  email: string;
  name: string;
  organizationId: string;
  organizationName: string;
  role: Role;
  propertyIds: string[]; // empty array = org-wide access for OWNER/ADMIN
  residentId: string | null;
}

export async function signSessionToken(payload: JwtPayload): Promise<string> {
  return new SignJWT({
    userId: payload.userId,
    organizationId: payload.organizationId,
    sessionVersion: payload.sessionVersion,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(getJwtSecret());
}

export async function verifySessionToken(token: string): Promise<JwtPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecret());
    if (
      typeof payload.userId !== "string" ||
      typeof payload.organizationId !== "string" ||
      typeof payload.sessionVersion !== "number"
    ) {
      return null;
    }
    return {
      userId: payload.userId,
      organizationId: payload.organizationId,
      sessionVersion: payload.sessionVersion,
    };
  } catch {
    return null;
  }
}

export async function resolveSessionFromToken(token: string | undefined): Promise<SessionUser | null> {
  if (!token) return null;
  const payload = await verifySessionToken(token);
  if (!payload) return null;

  const membership = await db.membership.findUnique({
    where: {
      organizationId_userId: {
        organizationId: payload.organizationId,
        userId: payload.userId,
      },
    },
    include: {
      user: {
        include: {
          residentProfile: {
            select: { id: true },
          },
        },
      },
      organization: {
        select: { id: true, name: true },
      },
    },
  });

  if (
    !membership ||
    !membership.isActive ||
    membership.revokedAt !== null ||
    !membership.user.isActive ||
    membership.user.sessionVersion !== payload.sessionVersion
  ) {
    return null;
  }

  return {
    userId: membership.user.id,
    email: membership.user.email,
    name: membership.user.name,
    organizationId: membership.organization.id,
    organizationName: membership.organization.name,
    role: membership.role,
    propertyIds: membership.propertyIds,
    residentId: membership.user.residentProfile?.id ?? null,
  };
}

export async function getSessionUser(req?: NextRequest): Promise<SessionUser | null> {
  let token: string | undefined;

  if (req) {
    const authHeader = req.headers.get("authorization");
    if (authHeader?.startsWith("Bearer ")) {
      token = authHeader.slice(7);
    } else {
      token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
    }
  } else {
    const cookieStore = await cookies();
    token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  }

  return resolveSessionFromToken(token);
}

export async function requireAuth(req?: NextRequest): Promise<SessionUser> {
  const user = await getSessionUser(req);
  if (!user) {
    throw new UnauthorizedError("Invalid or expired session");
  }
  return user;
}
