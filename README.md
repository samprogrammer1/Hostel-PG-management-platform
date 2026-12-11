# AwasOps — Hostel & PG Operations Platform

An end-to-end, multi-property Hostel & PG Operations SaaS built with **Next.js 16 (App Router, TypeScript)**, **PostgreSQL 16 + Prisma 7**, **Tailwind CSS v4**, **Framer Motion**, and **JWT + Deny-by-Default RBAC**.

Designed and implemented around **Phase 1 Commercial MVP (FR-01 to FR-17)** of the Hostel Management Application PRD.

---

## Product Walkthrough Video

> Watch the end-to-end walkthrough in [`docs/demo.mp4`](./docs/demo.mp4) (31 MB).

<video src="./docs/demo.mp4" controls width="100%"></video>

---

## Demo Credentials (1-Click Role Switcher on `/login`)

All seeded accounts use password: **`Password@123`**

| Role | Email | Access Scope |
| :--- | :--- | :--- |
| **OWNER** | `owner@urbanstay.in` | All properties, full finance, staff management, exports & audit trail |
| **ADMIN** | `admin@urbanstay.in` | All properties, operations, staff, rooms, residents & finance |
| **ACCOUNTANT** | `accountant@urbanstay.in` | Billing cycles, payments, ledger, penalties, refunds & expenses |
| **WARDEN** | `warden@urbanstay.in` | Scoped to Koramangala PG — beds, check-in, residents, tickets |
| **MAINTENANCE** | `maintenance@urbanstay.in` | Scoped to Koramangala PG — assigned maintenance tickets only |
| **RESIDENT** | `resident@urbanstay.in` | Self-service portal — own room, dues, simulated UPI pay, complaints |

---

## Complete Section-by-Section Guide

### 1. Login & 1-Click Role Switcher (`/login`)
- Email + password authentication backed by `bcryptjs` and signed HTTP-only JWTs (`jose`).
- **Session Revocation:** Every request verifies `User.sessionVersion` and `Membership.revokedAt` against PostgreSQL so revoking a staff member immediately invalidates active tokens.
- Includes a **1-Click Demo Role Switcher** to test Owner, Accountant, Warden, Maintenance, and Resident views without manual typing.

### 2. Command Center — Owner / Admin / Staff (`/`)
- **Live Occupancy KPIs:** Clearly separates **Physical Capacity** from **Sellable Beds** (excluding `MAINTENANCE` and `CLEANING` holds).
- **Actionable Queues:** Overdue & open invoices (prioritized by due date), open & emergency maintenance tickets, and notice-given upcoming departures.
- **CSV Exports & Audit Trail:** One-click CSV export (`/api/export`) and an immutable **Recent Audit Trail** for Owner/Admin.
- **Refresh Feedback:** Spinning refresh indicator + top-right toast confirmation.

### 3. Resident Self-Service Portal (`/`)
- When logged in as `RESIDENT`, `/` renders a dedicated self-service home:
  - Assigned **Room & Bed**, **Monthly Rent**, **Security Deposit Held**, and **KYC / Agreement Status**.
  - **Invoices & Dues** with 1-click **Simulated UPI Payment** (idempotent).
  - **Recent Notices** and direct link to raise or reopen **Maintenance Complaints**.

### 4. Rooms & Bed Occupancy Board (`/inventory`)
- Property filter, room cards grouped by property & floor, and color-coded bed status pills (`VACANT`, `OCCUPIED`, `RESERVED`, `CLEANING`, `MAINTENANCE`).
- **Add Room:** Creates a room and auto-generates sellable bed records (`103-A`, `103-B`, ...).
- **Atomic Bed Allocation:** Supports `Direct Check-In` or `Reserve Hold (48h)` with **editable Monthly Rent (INR) & Security Deposit (INR)** per stay. Protected by PostgreSQL `SELECT ... FOR UPDATE` row locking to prevent concurrent double-allocation.
- **Atomic Bed Transfer:** Moves an active resident to another vacant bed inside a deadlock-safe transaction and marks the previous bed as `CLEANING` (`isSellable: false`).
- **Block / Release Bed:** Toggle beds between `MAINTENANCE` / `CLEANING` and `VACANT`.

### 5. Residents, Edit & Bulk CSV Migration (`/residents`)
- Searchable, paginated (`10/page`) resident directory showing property, bed/stay status, and KYC badge.
- **Onboard Resident:** Requires **Email** & **Portal Password** (default `Password@123`) and atomically provisions `ResidentProfile` + `User` + `RESIDENT` `Membership` so new residents can immediately log in.
- **Edit Resident:** Update name, phone, email, ID details, and KYC status; automatically provisions portal login if an existing resident lacked one.
- **Check-In:** Convert `RESERVED` holds into `ACTIVE` occupancy.
- **Bulk CSV Migration:** Supports **Dry-Run Validation** (writes zero rows, isolates errors per row) and **Idempotent Batch Commit** (`batchKey` deduplication) with opening balance provenance.

### 6. Finance & Rent Tracker (`/finance`)
- **Summary Strip:** `Total Rent Collected` (excluding deposits), `Pending Rent (To Collect)`, `Security Deposits Held`, and `Total Expenses`.
- **5 Paginated (`10/page`) Tabs:**
  1. **Rent & Invoices:** Shows `Resident & Bed`, `Month`, `Rent`, `Extras / Penalty`, `Total Due`, `Paid`, `Remaining`, `Status`, plus inline **Pay** and **+ Penalty** actions. Includes **Generate Cycle** (idempotent monthly billing).
  2. **Payments Received:** Online UPI & offline Cash/Bank/UPI receipts with `idempotencyKey` deduplication.
  3. **Account History (Ledger):** Append-only financial ledger separating `DEPOSIT_LIABILITY` from operating charges/payments.
  4. **Checkout & Deposit Refund:** Prepare settlement (`Deposit Held - Pending Dues - Itemized Deductions = Refundable`), approve & refund (duplicate-refund protected), and automatically release the bed to `CLEANING`.
  5. **Expenses:** Track property-level expenses (Electricity, Housekeeping, Repairs, etc.).

### 7. Maintenance & Complaints (`/maintenance`)
- Paginated (`10/page`) ticket queue ordered by priority (`EMERGENCY` → `HIGH` → `MEDIUM` → `LOW`).
- Staff can start work (`IN_PROGRESS`) and resolve (`RESOLVED`); residents can raise new tickets and **Reopen** resolved tickets (`reopenedCount` tracked & audited).

### 8. Properties, Staff RBAC & Announcements (`/settings`)
- **Properties:** Create multi-property portfolios (`PG`, `PRIVATE_HOSTEL`, `COLLEGE_HOSTEL`, `COLIVING`) with floors and live occupancy metrics.
- **Staff & Role Access:** Paginated (`10/page`) staff table; invite staff with role + property scope, or **Revoke** access (immediately increments `sessionVersion` to invalidate active JWTs).
- **Announcements:** Publish property-scoped or org-wide notices with daily `dedupeKey` deduplication.

---

## Backend Architecture & API Reference

See [`ARCHITECTURE.md`](./ARCHITECTURE.md) for the layered design (`src/app/api/**` → `src/services/**` → `src/lib/**`).

| Area | Endpoints |
| :--- | :--- |
| **Auth & Health** | `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `GET /api/health` |
| **Properties & Staff** | `GET/POST /api/properties`, `PATCH /api/properties/[id]`, `GET/POST /api/staff`, `POST /api/staff/[membershipId]/revoke` |
| **Inventory & Stays** | `GET/POST /api/rooms`, `PATCH /api/beds/[bedId]/status`, `POST /api/stays/allocate`, `POST /api/stays/[stayId]/checkin`, `POST /api/stays/[stayId]/transfer` |
| **Residents** | `GET/POST /api/residents`, `PATCH /api/residents/[residentId]`, `POST /api/residents/import` |
| **Finance** | `GET/POST/PATCH /api/finance/billing`, `GET/POST /api/finance/payments`, `POST /api/finance/payments/[paymentId]/confirm`, `GET /api/finance/ledger`, `GET/POST /api/finance/settlements`, `POST /api/finance/settlements/[settlementId]/refund`, `GET/POST /api/finance/expenses` |
| **Ops & Exports** | `GET/POST /api/tickets`, `PATCH /api/tickets/[ticketId]`, `GET/POST /api/announcements`, `GET /api/dashboard`, `GET /api/export` |

---

## Phased AI-Assisted Development Log

- **Phase 0:** Next.js 16 (App Router, TS), Tailwind v4, PostgreSQL 16 Docker + Prisma 7 (`@prisma/adapter-pg`), `ARCHITECTURE.md`.
- **Phase 1:** Full relational schema, migrations, seed data, JWT (`jose`) with `sessionVersion` revocation, deny-by-default RBAC, `AuditLog`, Properties & Staff APIs.
- **Phase 2:** Room/Bed inventory, `SELECT ... FOR UPDATE` atomic bed allocation & transfer, resident onboarding/edit, and Dry-Run + Idempotent CSV import.
- **Phase 3:** Idempotent billing, simulated online/offline payments, append-only ledger, late penalties, checkout & deposit settlement, and expenses.
- **Phase 4:** Full-stack UI with SaveIT-inspired design system, sticky sidebar, pointer-origin Framer Motion modals, top-right toasts, 10/page pagination, and smooth page transitions.
- **Phase 5:** Vitest backend integration suite (`tests/backend.test.ts` — 8/8 passing).
- **Phase 6:** Documentation, demo screencast (`docs/demo.mp4`), and Vercel + hosted PostgreSQL deployment readiness.

---

## Local Setup & Testing

```bash
# 1. Install dependencies
npm install

# 2. Configure environment
cp .env.example .env
# Update DATABASE_URL and JWT_SECRET in .env

# 3. Run migrations & seed demo data
npx prisma migrate dev
npm run db:seed

# 4. Run automated backend integration tests (8/8 invariants)
npm test

# 5. Start development server
npm run dev
```

---

## Production Deployment (Vercel + Neon / Supabase)

1. Provision a PostgreSQL database on **Neon** or **Supabase** and copy the connection string.
2. Push this repository to GitHub and import it in **Vercel**.
3. Add `DATABASE_URL` and `JWT_SECRET` in Vercel Environment Variables.
4. Deploy (`npm run build` automatically runs `prisma generate && next build`).
5. Initialize the production schema & demo data:
   ```bash
   DATABASE_URL="<your-prod-url>" npx prisma migrate deploy
   DATABASE_URL="<your-prod-url>" npm run db:seed
   ```
