# AwasOps — Hostel & PG Management System Architecture

## 1. Scope & Phased Delivery
Guided by the Product Requirements Document (v0.1), this implementation focuses on **Phase 1 Commercial MVP (FR-01 to FR-17)** end-to-end with production-grade backend invariants:
- **Phase 0:** Next.js 16 (App Router, TypeScript), Tailwind v4, PostgreSQL 16 + Prisma 7 (`@prisma/adapter-pg`), Vitest.
- **Phase 1:** Relational schema, JWT (`jose` + HTTP-only cookies) with `sessionVersion` revocation, deny-by-default RBAC & multi-tenant/multi-property isolation, audit logging, org/property/staff management, and realistic seed data.
- **Phase 2:** Room & Bed inventory (physical vs. sellable states), atomic bed allocation & transfer, resident onboarding & check-in, and idempotent CSV bulk migration with dry-run validation.
- **Phase 3:** Idempotent recurring billing, simulated online gateway (signed/idempotent callback) + offline cash/UPI payments, append-only resident ledger (deposit liability separated from revenue), checkout & deposit settlement, and expenses.
- **Phase 4:** Maintenance tickets, announcements/reminders, Resident Self-Service Portal, and Owner/Admin Command Center Dashboard + CSV exports.
- **Phase 5:** Automated Vitest suite verifying concurrency, idempotency, financial math, CSV dry-run, and cross-tenant/role RBAC denial.
- **Phase 6:** Production deployment (Vercel + hosted Postgres), live smoke verification, and documentation.

## 2. Layered Backend Architecture
- `src/app/api/**`: Thin Next.js Route Handlers — parse & validate input with Zod, enforce auth/RBAC via `requireAuth()` / `requirePermission()`, delegate to domain services, and map domain errors to HTTP status codes.
- `src/services/**`: Pure, testable business-logic services (`allocation.service.ts`, `billing.service.ts`, `payment.service.ts`, `settlement.service.ts`, `import.service.ts`, `audit.service.ts`, etc.) using Prisma `$transaction`.
- `src/lib/**`: Core infrastructure (`db.ts`, `auth.ts`, `rbac.ts`, `errors.ts`, `csv.ts`).

## 3. Key Backend Invariants
1. **Atomic Bed Allocation:** Uses serializable/row-locked Prisma transactions to prevent concurrent double-allocation; transfers atomically close the previous stay only when the new allocation succeeds.
2. **Idempotency:** Recurring billing enforces `@@unique([stayId, billingCycle])`; online/offline payments support `idempotencyKey`; CSV bulk import supports `batchKey` + dry-run mode.
3. **Deposit & Ledger Separation:** Security deposits are tracked as `DEPOSIT_LIABILITY` separately from `RENT_CHARGE` / `REVENUE`. Corrections are append-only (`ADJUSTMENT`), never silent overwrites.
4. **Deny-by-Default RBAC & Multi-Tenancy:** Every query and mutation is scoped by `organizationId` and `propertyId` (where applicable), with `sessionVersion` checked against DB to support instant staff revocation.
5. **Auditability:** Sensitive operations record actor, scope, action, entity, and before/after snapshots in `AuditLog`.
