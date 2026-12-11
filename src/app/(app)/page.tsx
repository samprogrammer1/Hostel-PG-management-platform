"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
  BedDouble,
  IndianRupee,
  AlertTriangle,
  LogOut,
  Download,
  RefreshCw,
  CheckCircle2,
  Megaphone,
  History,
} from "lucide-react";
import { Button, Card, CardHeader, EmptyState, Select, StatusBadge } from "@/components/ui";
import { formatDate, formatDateTime, formatINR } from "@/lib/format";
import { useToast } from "@/components/ToastProvider";

interface PropertyOption {
  id: string;
  name: string;
  code: string;
}

export default function DashboardPage() {
  const { showToast } = useToast();
  const [data, setData] = useState<any>(null);
  const [announcements, setAnnouncements] = useState<any[]>([]);
  const [properties, setProperties] = useState<PropertyOption[]>([]);
  const [propertyId, setPropertyId] = useState("");
  const [loading, setLoading] = useState(true);
  const [payingInvoiceId, setPayingInvoiceId] = useState<string | null>(null);
  const [toast, setToast] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const qs = propertyId ? `?propertyId=${propertyId}` : "";
      const [dashRes, annRes, propRes] = await Promise.all([
        fetch(`/api/dashboard${qs}`),
        fetch("/api/announcements"),
        fetch("/api/properties"),
      ]);
      if (dashRes.ok) setData(await dashRes.json());
      if (annRes.ok) {
        const a = await annRes.json();
        setAnnouncements(a.announcements ?? []);
      }
      if (propRes.ok) {
        const p = await propRes.json();
        setProperties(p.properties ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [propertyId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleResidentPay(invoice: any, stay: any) {
    const balancePaise = Math.max(0, invoice.totalPaise - invoice.paidPaise);
    if (balancePaise <= 0) return;

    setPayingInvoiceId(invoice.id);
    setToast("");
    try {
      const res = await fetch("/api/finance/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          propertyId: stay.propertyId,
          residentId: data.resident.id,
          stayId: stay.id,
          invoiceId: invoice.id,
          amountINR: balancePaise / 100,
          method: "UPI_ONLINE",
          idempotencyKey: `res-upi-${invoice.id}-${invoice.paidPaise}`,
          providerRef: `UPI_SIM_${Date.now()}`,
          autoComplete: true,
        }),
      });
      if (res.ok) {
        const successMsg = `Payment of ${formatINR(balancePaise)} confirmed via UPI!`;
        setToast(successMsg);
        showToast(successMsg, "success");
        await loadData();
      } else {
        const err = await res.json();
        const errMsg = err.error || "Payment failed";
        setToast(errMsg);
        showToast(errMsg, "error");
      }
    } finally {
      setPayingInvoiceId(null);
    }
  }

  if (loading && !data) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-8 w-56 rounded bg-slate-200" />
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 rounded-xl bg-slate-200" />
          ))}
        </div>
      </div>
    );
  }

  if (data?.mode === "RESIDENT_PORTAL") {
    const resident = data.resident;
    const activeStay = resident?.stays?.find((s: any) =>
      ["ACTIVE", "NOTICE_GIVEN", "RESERVED"].includes(s.status)
    );
    const unpaidInvoices =
      resident?.invoices?.filter((i: any) => i.status !== "PAID" && i.status !== "VOID") ?? [];

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Welcome, {resident?.fullName ?? "Resident"}
            </h1>
            <p className="text-sm text-slate-500">
              Self-Service Portal — {resident?.property?.name}
            </p>
          </div>
          <Link href="/maintenance">
            <Button variant="secondary">Report Maintenance Issue</Button>
          </Link>
        </div>

        {toast && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {toast}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Card className="p-5">
            <p className="text-xs font-medium text-slate-500">My Room & Bed</p>
            <p className="mt-2 text-2xl font-bold text-slate-900">
              {activeStay ? activeStay.bed.label : "No active bed"}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {activeStay
                ? `Room ${activeStay.bed.room.roomNumber} (${activeStay.bed.room.roomType})`
                : "Contact property admin"}
            </p>
          </Card>
          <Card className="p-5">
            <p className="text-xs font-medium text-slate-500">Monthly Rent</p>
            <p className="mt-2 text-2xl font-bold text-slate-900">
              {activeStay ? formatINR(activeStay.monthlyRentPaise) : "—"}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Deposit Held: {activeStay ? formatINR(activeStay.depositPaise) : "—"}
            </p>
          </Card>
          <Card className="p-5">
            <p className="text-xs font-medium text-slate-500">KYC & Agreement</p>
            <div className="mt-2">
              <StatusBadge status={resident?.kycStatus ?? "PENDING"} />
            </div>
            <p className="mt-2 text-xs text-slate-500">
              Agreement: {resident?.agreementAccepted ? "Accepted" : "Pending"}
            </p>
          </Card>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card>
            <CardHeader title="Invoices & Dues" subtitle="Pay securely via UPI" />
            <div className="p-5 space-y-3">
              {resident?.invoices?.length === 0 && (
                <EmptyState title="No invoices yet" description="Your monthly invoices will appear here." />
              )}
              {resident?.invoices?.map((inv: any) => {
                const balance = Math.max(0, inv.totalPaise - inv.paidPaise);
                return (
                  <div
                    key={inv.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 p-3.5"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900">
                          Cycle {inv.billingCycle}
                        </span>
                        <StatusBadge status={inv.status} />
                      </div>
                      <p className="text-xs text-slate-500 mt-1">
                        Total: {formatINR(inv.totalPaise)} · Paid: {formatINR(inv.paidPaise)} · Due:{" "}
                        {formatDate(inv.dueDate)}
                      </p>
                    </div>
                    {balance > 0 && activeStay && (
                      <Button
                        size="sm"
                        disabled={payingInvoiceId === inv.id}
                        onClick={() => handleResidentPay(inv, activeStay)}
                      >
                        {payingInvoiceId === inv.id ? "Processing..." : `Pay ${formatINR(balance)}`}
                      </Button>
                    )}
                  </div>
                );
              })}
              {unpaidInvoices.length === 0 && resident?.invoices?.length > 0 && (
                <p className="text-xs text-emerald-700 font-medium">All dues are cleared!</p>
              )}
            </div>
          </Card>

          <Card>
            <CardHeader title="Recent Notices" subtitle="Property & billing announcements" />
            <div className="p-5 space-y-3">
              {announcements.length === 0 && (
                <EmptyState title="No announcements" description="Updates from your warden will appear here." />
              )}
              {announcements.map((a) => (
                <div key={a.id} className="rounded-lg border border-slate-200 p-3.5 bg-slate-50/50">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900">{a.title}</span>
                    <span className="text-[11px] text-slate-500">{formatDate(a.createdAt)}</span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1">{a.body}</p>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    );
  }

  const occ = data?.occupancy ?? {};

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Command Center</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Last refreshed: {data?.refreshedAt ? formatDateTime(data.refreshedAt) : "—"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {properties.length > 1 && (
            <Select
              value={propertyId}
              onChange={(e) => setPropertyId(e.target.value)}
              className="w-52"
              aria-label="Filter by property"
            >
              <option value="">All Scoped Properties</option>
              {properties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.code})
                </option>
              ))}
            </Select>
          )}
          <Button
            variant="secondary"
            size="sm"
            disabled={loading}
            onClick={async () => {
              await loadData();
              showToast("Dashboard refreshed", "success");
            }}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            {loading ? "Refreshing..." : "Refresh"}
          </Button>
          <a href={`/api/export?type=invoices${propertyId ? `&propertyId=${propertyId}` : ""}`}>
            <Button variant="secondary" size="sm">
              <Download className="h-3.5 w-3.5" />
              Invoices CSV
            </Button>
          </a>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Sellable Occupancy</span>
            <BedDouble className="h-4 w-4 text-indigo-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {occ.occupiedBeds ?? 0} / {occ.sellableBeds ?? 0}
            <span className="ml-2 text-xs font-semibold text-indigo-600">
              ({occ.occupancyRatePct ?? 0}%)
            </span>
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Physical: {occ.physicalBeds ?? 0} · Vacant: {occ.vacantBeds ?? 0} · Maint/Clean:{" "}
            {occ.maintenanceOrCleaningBeds ?? 0}
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Overdue / Open Dues</span>
            <IndianRupee className="h-4 w-4 text-rose-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {formatINR(data?.overdueTotalPaise ?? 0)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {data?.overdueInvoices?.length ?? 0} open invoice(s)
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Open Maintenance</span>
            <AlertTriangle className="h-4 w-4 text-amber-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">{data?.openTicketsCount ?? 0}</p>
          <p className="mt-1 text-xs text-rose-600 font-medium">
            {data?.emergencyTicketsCount ?? 0} emergency priority
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Notice-Given Departures</span>
            <LogOut className="h-4 w-4 text-slate-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {data?.upcomingDepartures?.length ?? 0}
          </p>
          <p className="mt-1 text-xs text-slate-500">Pending inspection & settlement</p>
        </Card>
      </div>

      {/* Actionable Queues */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader
            title="Overdue & Open Invoices"
            subtitle="Prioritized by due date"
            action={
              <Link href="/finance" className="text-xs font-medium text-indigo-600 hover:underline">
                Open Finance →
              </Link>
            }
          />
          <div className="p-5 space-y-2.5">
            {data?.overdueInvoices?.length === 0 && (
              <EmptyState title="No open dues" description="All issued invoices are paid." />
            )}
            {data?.overdueInvoices?.map((inv: any) => (
              <div
                key={inv.id}
                className="flex items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2.5"
              >
                <div>
                  <p className="text-sm font-medium text-slate-900">
                    {inv.resident.fullName}{" "}
                    <span className="text-xs text-slate-400">({inv.property.code})</span>
                  </p>
                  <p className="text-xs text-slate-500">
                    Cycle {inv.billingCycle} · Due {formatDate(inv.dueDate)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-semibold text-rose-600">
                    {formatINR(inv.totalPaise - inv.paidPaise)}
                  </p>
                  <StatusBadge status={inv.status} />
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Open Maintenance & Exceptions"
            subtitle="Emergency issues appear first"
            action={
              <Link
                href="/maintenance"
                className="text-xs font-medium text-indigo-600 hover:underline"
              >
                Manage Tickets →
              </Link>
            }
          />
          <div className="p-5 space-y-2.5">
            {data?.openTickets?.length === 0 && (
              <EmptyState title="No open tickets" description="All maintenance requests are resolved." />
            )}
            {data?.openTickets?.map((t: any) => (
              <div
                key={t.id}
                className="flex items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2.5"
              >
                <div className="min-w-0 pr-3">
                  <p className="text-sm font-medium text-slate-900 truncate">{t.title}</p>
                  <p className="text-xs text-slate-500">
                    {t.property.code} · {t.room ? `Room ${t.room.roomNumber}` : t.category}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <StatusBadge status={t.priority} />
                  <StatusBadge status={t.status} />
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Announcements + Audit Trail */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader
            title="Recent Announcements"
            action={<Megaphone className="h-4 w-4 text-slate-400" />}
          />
          <div className="p-5 space-y-2.5">
            {announcements.slice(0, 4).map((a) => (
              <div key={a.id} className="rounded-lg border border-slate-200 p-3 bg-slate-50/50">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900">{a.title}</span>
                  <span className="text-[11px] text-slate-500">{formatDate(a.createdAt)}</span>
                </div>
                <p className="text-xs text-slate-600 mt-1">{a.body}</p>
              </div>
            ))}
          </div>
        </Card>

        {data?.recentAudits?.length > 0 && (
          <Card>
            <CardHeader
              title="Recent Audit Trail"
              subtitle="Immutable activity log (Owner/Admin)"
              action={<History className="h-4 w-4 text-slate-400" />}
            />
            <div className="p-5 space-y-2 max-h-72 overflow-y-auto">
              {data.recentAudits.map((log: any) => (
                <div
                  key={log.id}
                  className="flex items-center justify-between text-xs border-b border-slate-100 pb-2"
                >
                  <div>
                    <span className="font-semibold text-slate-800">{log.action}</span>
                    <span className="text-slate-500"> · {log.actor?.name}</span>
                  </div>
                  <span className="text-slate-400">{formatDateTime(log.createdAt)}</span>
                </div>
              ))}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
