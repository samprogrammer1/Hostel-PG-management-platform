"use client";

import React, { useEffect, useState, useCallback } from "react";
import { Plus, Play, CheckCircle2, RefreshCw } from "lucide-react";
import {
  Button,
  Card,
  CardHeader,
  EmptyState,
  Input,
  Modal,
  Pagination,
  Select,
  StatusBadge,
  paginate,
} from "@/components/ui";
import { formatDate, formatINR } from "@/lib/format";
import { useToast } from "@/components/ToastProvider";

type Tab = "billing" | "payments" | "ledger" | "settlements" | "expenses";

export default function FinancePage() {
  const { showToast } = useToast();
  const [tab, setTab] = useState<Tab>("billing");
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 10;
  const [properties, setProperties] = useState<any[]>([]);
  const [propertyId, setPropertyId] = useState("");
  const [invoices, setInvoices] = useState<any[]>([]);
  const [payments, setPayments] = useState<any[]>([]);
  const [ledger, setLedger] = useState<any[]>([]);
  const [settlements, setSettlements] = useState<any[]>([]);
  const [residents, setResidents] = useState<any[]>([]);
  const [expensesData, setExpensesData] = useState<any>({ expenses: [], summary: {} });
  const [refreshing, setRefreshing] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  // Billing Cycle Form
  const [billingCycle, setBillingCycle] = useState("2026-12");

  // Payment Modal
  const [payModal, setPayModal] = useState(false);
  const [payForm, setPayForm] = useState({
    invoiceId: "",
    amountINR: "",
    method: "CASH",
    proofNote: "",
  });

  // Settlement Modal
  const [settleModal, setSettleModal] = useState(false);
  const [settleStayId, setSettleStayId] = useState("");
  const [deductionLabel, setDeductionLabel] = useState("Painting / Cleaning Fee");
  const [deductionINR, setDeductionINR] = useState("2000");

  // Expense Modal
  const [expenseModal, setExpenseModal] = useState(false);
  const [expenseForm, setExpenseForm] = useState({
    propertyId: "",
    category: "Electricity",
    vendor: "",
    amountINR: "",
    description: "",
  });

  // Late Fee / Penalty Modal
  const [lateFeeTarget, setLateFeeTarget] = useState<any>(null);
  const [lateFeeINR, setLateFeeINR] = useState("500");
  const [lateFeeReason, setLateFeeReason] = useState("Late payment penalty");

  const loadAll = useCallback(async () => {
    const qs = propertyId ? `?propertyId=${propertyId}` : "";
    const [pRes, invRes, payRes, ledRes, setRes, expRes, resRes] = await Promise.all([
      fetch("/api/properties"),
      fetch(`/api/finance/billing${qs}`),
      fetch(`/api/finance/payments${qs}`),
      fetch(`/api/finance/ledger${qs}`),
      fetch(`/api/finance/settlements${qs}`),
      fetch(`/api/finance/expenses${qs}`),
      fetch(`/api/residents${qs}`),
    ]);

    if (pRes.ok) {
      const props = (await pRes.json()).properties ?? [];
      setProperties(props);
      if (props[0]) {
        setExpenseForm((f) => ({ ...f, propertyId: f.propertyId || props[0].id }));
      }
    }
    if (invRes.ok) setInvoices((await invRes.json()).invoices ?? []);
    if (payRes.ok) setPayments((await payRes.json()).payments ?? []);
    if (ledRes.ok) setLedger((await ledRes.json()).entries ?? []);
    if (setRes.ok) setSettlements((await setRes.json()).settlements ?? []);
    if (expRes.ok) setExpensesData(await expRes.json());
    if (resRes.ok) setResidents((await resRes.json()).residents ?? []);
  }, [propertyId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function handleRunBilling() {
    setErr("");
    setMsg("");
    const targetProp = propertyId || properties[0]?.id;
    if (!targetProp) return;

    const res = await fetch("/api/finance/billing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ propertyId: targetProp, billingCycle }),
    });
    const data = await res.json();
    if (!res.ok) {
      const m = data.error || "Billing run failed";
      setErr(m);
      showToast(m, "error");
      return;
    }
    const ok = `Billing ${billingCycle}: ${data.createdCount} invoice(s) generated, ${data.skippedCount} skipped.`;
    setMsg(ok);
    showToast(ok, "success");
    loadAll();
  }

  async function handleRecordPayment(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    setMsg("");
    const inv = invoices.find((i) => i.id === payForm.invoiceId);
    if (!inv) {
      setErr("Select an invoice");
      showToast("Select an invoice", "error");
      return;
    }
    const res = await fetch("/api/finance/payments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        propertyId: inv.propertyId,
        residentId: inv.residentId,
        stayId: inv.stayId,
        invoiceId: inv.id,
        amountINR: Number(payForm.amountINR),
        method: payForm.method,
        idempotencyKey: `staff-pay-${Date.now()}`,
        proofNote: payForm.proofNote,
        autoComplete: true,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      const m = data.error || "Failed to record payment";
      setErr(m);
      showToast(m, "error");
      return;
    }
    setMsg("Payment recorded and reconciled to ledger!");
    showToast("Payment recorded & reconciled!", "success");
    setPayModal(false);
    loadAll();
  }

  async function handlePrepareSettlement(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    setMsg("");
    const res = await fetch("/api/finance/settlements", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "PREPARE_SETTLEMENT",
        stayId: settleStayId,
        deductions:
          Number(deductionINR) > 0
            ? [{ label: deductionLabel, amountINR: Number(deductionINR) }]
            : [],
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      const m = data.error || "Failed to prepare settlement";
      setErr(m);
      showToast(m, "error");
      return;
    }
    const ok = `Settlement prepared! Refundable: ${formatINR(data.settlement.refundablePaise)}`;
    setMsg(ok);
    showToast(ok, "success");
    setSettleModal(false);
    loadAll();
  }

  async function handleRefund(settlementId: string) {
    setErr("");
    setMsg("");
    const res = await fetch(`/api/finance/settlements/${settlementId}/refund`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    const data = await res.json();
    if (!res.ok) {
      const m = data.error || "Refund failed";
      setErr(m);
      showToast(m, "error");
      return;
    }
    setMsg("Deposit refunded, stay checked out, and bed moved to CLEANING!");
    showToast("Deposit refunded & stay checked out!", "success");
    loadAll();
  }

  async function handleCreateExpense(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    setMsg("");
    const res = await fetch("/api/finance/expenses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...expenseForm,
        amountINR: Number(expenseForm.amountINR),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      const m = data.error || "Expense creation failed";
      setErr(m);
      showToast(m, "error");
      return;
    }
    setMsg("Expense recorded!");
    showToast("Expense recorded!", "success");
    setExpenseModal(false);
    loadAll();
  }

  async function handleAddLateFee(e: React.FormEvent) {
    e.preventDefault();
    if (!lateFeeTarget) return;
    setErr("");
    setMsg("");
    const res = await fetch("/api/finance/billing", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        invoiceId: lateFeeTarget.id,
        lateFeeINR: Number(lateFeeINR),
        reason: lateFeeReason,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      const m = data.error || "Failed to add penalty";
      setErr(m);
      showToast(m, "error");
      return;
    }
    const ok = `Penalty of ₹${lateFeeINR} added to ${lateFeeTarget.resident?.fullName}`;
    setMsg(ok);
    showToast(ok, "success");
    setLateFeeTarget(null);
    loadAll();
  }

  const activeStaysForCheckout = residents.flatMap((r) =>
    (r.stays ?? [])
      .filter((s: any) => s.status === "ACTIVE" || s.status === "NOTICE_GIVEN")
      .map((s: any) => ({ ...s, residentName: r.fullName }))
  );

  const summary = expensesData.summary ?? {};

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#111511]">Finance & Rent Tracker</h1>
          <p className="text-xs text-[#6B7280] mt-0.5">
            See monthly rent, payments received, remaining balance, late penalties, and security deposits in one place
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Select
            value={propertyId}
            onChange={(e) => setPropertyId(e.target.value)}
            className="w-52"
          >
            <option value="">All Properties</option>
            {properties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.code})
              </option>
            ))}
          </Select>
          <button
            type="button"
            disabled={refreshing}
            onClick={async () => {
              setRefreshing(true);
              await loadAll();
              setRefreshing(false);
              showToast("Finance data refreshed", "success");
            }}
            aria-label="Refresh finance data"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#123530] text-white shadow-sm transition-opacity hover:opacity-90 disabled:opacity-70 cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#82D736] focus:ring-offset-1"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5">
          <p className="text-xs font-medium text-[#6B7280]">Total Rent Collected</p>
          <p className="text-2xl font-bold text-[#1D7A22] mt-1">
            {formatINR(summary.totalRevenueCollectedPaise ?? 0)}
          </p>
          <p className="text-[11px] text-[#6B7280] mt-1">Excludes refundable deposits</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs font-medium text-[#6B7280]">Pending Rent (To Collect)</p>
          <p className="text-2xl font-bold text-[#991B1B] mt-1">
            {formatINR(summary.outstandingDuesPaise ?? 0)}
          </p>
          <p className="text-[11px] text-[#6B7280] mt-1">Total remaining balance</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs font-medium text-[#6B7280]">Security Deposits Held</p>
          <p className="text-2xl font-bold text-[#123530] mt-1">
            {formatINR(summary.depositLiabilityPaise ?? 0)}
          </p>
          <p className="text-[11px] text-[#6B7280] mt-1">Refundable on checkout</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs font-medium text-[#6B7280]">Total Expenses</p>
          <p className="text-2xl font-bold text-[#92400E] mt-1">
            {formatINR(summary.totalExpensesPaise ?? 0)}
          </p>
          <p className="text-[11px] text-[#6B7280] mt-1">Power, repairs & housekeeping</p>
        </Card>
      </div>

      {err && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {err}
        </div>
      )}
      {msg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {msg}
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[#111511]/[0.08] pb-3">
        {(
          [
            ["billing", "Rent & Invoices"],
            ["payments", "Payments Received"],
            ["ledger", "Account History"],
            ["settlements", "Checkout & Deposit Refund"],
            ["expenses", "Expenses"],
          ] as Array<[Tab, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            onClick={() => {
              setTab(key);
              setPage(1);
            }}
            className={`px-4 py-2 rounded-full text-xs font-semibold cursor-pointer transition-colors ${
              tab === key
                ? "bg-[#123530] text-white"
                : "bg-white text-[#434B43] border border-[#111511]/12 hover:bg-[#F7FAF5]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "billing" && (
        <Card>
          <CardHeader
            title="Monthly Rent & Dues Breakdown"
            subtitle="Instantly see rent, extras, late penalty, paid amount, and remaining balance"
            action={
              <div className="flex items-center gap-2">
                <input
                  type="month"
                  value={billingCycle}
                  onChange={(e) => setBillingCycle(e.target.value)}
                  className="rounded-xl border border-[#111511]/12 px-3 py-1.5 text-xs"
                />
                <Button size="sm" onClick={handleRunBilling}>
                  <Play className="h-3.5 w-3.5" />
                  Generate Cycle
                </Button>
              </div>
            }
          />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#F9FBF8] text-xs font-semibold text-[#434B43] border-b border-[#111511]/[0.08]">
                <tr>
                  <th className="px-4 py-3">Resident & Bed</th>
                  <th className="px-4 py-3">Month</th>
                  <th className="px-4 py-3">Rent</th>
                  <th className="px-4 py-3">Extras / Penalty</th>
                  <th className="px-4 py-3">Total Due</th>
                  <th className="px-4 py-3">Paid</th>
                  <th className="px-4 py-3">Remaining</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#111511]/[0.06]">
                {paginate(invoices, page, PAGE_SIZE).map((inv) => {
                  const remainingPaise = Math.max(0, inv.totalPaise - inv.paidPaise);
                  const extrasAndPenalty = (inv.extrasPaise ?? 0) + (inv.lateFeePaise ?? 0);
                  return (
                    <tr key={inv.id} className="hover:bg-[#F9FBF8]">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-[#111511]">{inv.resident?.fullName}</div>
                        <div className="text-[11px] text-[#6B7280]">
                          {inv.property?.code}
                          {inv.stay?.bed?.label ? ` · Bed ${inv.stay.bed.label}` : ""}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-[#434B43]">
                        {inv.billingCycle}
                      </td>
                      <td className="px-4 py-3 font-medium text-[#111511]">
                        {formatINR(inv.rentPaise)}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {extrasAndPenalty > 0 ? (
                          <span className="font-semibold text-[#991B1B]">
                            +{formatINR(extrasAndPenalty)}
                            {inv.lateFeePaise > 0 ? ` (Penalty: ${formatINR(inv.lateFeePaise)})` : ""}
                          </span>
                        ) : (
                          <span className="text-[#6B7280]">₹0</span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-semibold text-[#111511]">
                        {formatINR(inv.totalPaise)}
                      </td>
                      <td className="px-4 py-3 font-semibold text-[#1D7A22]">
                        {formatINR(inv.paidPaise)}
                      </td>
                      <td className="px-4 py-3 font-bold text-[#991B1B]">
                        {formatINR(remainingPaise)}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={inv.status} />
                      </td>
                      <td className="px-4 py-3">
                        {remainingPaise > 0 ? (
                          <div className="flex items-center gap-1.5">
                            <Button
                              size="sm"
                              onClick={() => {
                                setPayForm({
                                  invoiceId: inv.id,
                                  amountINR: String(remainingPaise / 100),
                                  method: "CASH",
                                  proofNote: "",
                                });
                                setPayModal(true);
                              }}
                            >
                              Pay
                            </Button>
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => {
                                setLateFeeTarget(inv);
                                setLateFeeINR("500");
                                setLateFeeReason("Late payment penalty");
                              }}
                            >
                              + Penalty
                            </Button>
                          </div>
                        ) : (
                          <span className="text-xs text-[#1D7A22] font-medium">Settled</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <Pagination page={page} pageSize={PAGE_SIZE} total={invoices.length} onPageChange={setPage} />
          </div>
        </Card>
      )}

      {tab === "payments" && (
        <Card>
          <CardHeader
            title="Payment Receipts"
            action={
              <Button
                size="sm"
                onClick={() => {
                  const openInv = invoices.find((i) => i.status !== "PAID");
                  if (openInv) {
                    setPayForm({
                      invoiceId: openInv.id,
                      amountINR: String((openInv.totalPaise - openInv.paidPaise) / 100),
                      method: "CASH",
                      proofNote: "",
                    });
                  }
                  setPayModal(true);
                }}
              >
                <Plus className="h-3.5 w-3.5" />
                Record Payment
              </Button>
            }
          />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Resident</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Method</th>
                  <th className="px-4 py-3">Ref / Proof</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginate(payments, page, PAGE_SIZE).map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 font-medium">{p.resident?.fullName}</td>
                    <td className="px-4 py-3 font-semibold">{formatINR(p.amountPaise)}</td>
                    <td className="px-4 py-3 text-xs">{p.method}</td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {p.providerRef || p.proofNote || p.idempotencyKey}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={p.status} />
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">{formatDate(p.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pagination page={page} pageSize={PAGE_SIZE} total={payments.length} onPageChange={setPage} />
          </div>
        </Card>
      )}

      {tab === "ledger" && (
        <Card>
          <CardHeader
            title="Append-Only Resident Ledger"
            subtitle="Deposit liabilities are tagged separately from rent revenue"
          />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Resident</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Description</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Bucket</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginate(ledger, page, PAGE_SIZE).map((e) => (
                  <tr key={e.id}>
                    <td className="px-4 py-3 font-medium">{e.resident?.fullName}</td>
                    <td className="px-4 py-3 text-xs font-mono">{e.category}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{e.description}</td>
                    <td className="px-4 py-3 font-semibold">{formatINR(e.amountPaise)}</td>
                    <td className="px-4 py-3 text-xs">
                      {e.isDeposit ? (
                        <span className="text-[#123530] font-semibold">Deposit Liability</span>
                      ) : (
                        <span className="text-slate-600">Operating</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pagination page={page} pageSize={PAGE_SIZE} total={ledger.length} onPageChange={setPage} />
          </div>
        </Card>
      )}

      {tab === "settlements" && (
        <Card>
          <CardHeader
            title="Checkout & Deposit Settlements"
            action={
              <Button
                size="sm"
                onClick={() => {
                  setSettleStayId(activeStaysForCheckout[0]?.id ?? "");
                  setSettleModal(true);
                }}
              >
                <Plus className="h-3.5 w-3.5" />
                Prepare Settlement
              </Button>
            }
          />
          <div className="p-5 space-y-3">
            {settlements.length === 0 ? (
              <EmptyState
                title="No settlements yet"
                description="Prepare a checkout settlement for an active or notice-given stay."
              />
            ) : (
              paginate(settlements, page, PAGE_SIZE).map((s) => (
                <div
                  key={s.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 p-4"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-900">{s.resident?.fullName}</span>
                      <StatusBadge status={s.status} />
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      Bed {s.stay?.bed?.label} · Deposit {formatINR(s.depositHeldPaise)} − Dues{" "}
                      {formatINR(s.pendingDuesPaise)} − Deductions {formatINR(s.deductionsPaise)} ={" "}
                      <strong className="text-slate-900">
                        Refundable {formatINR(s.refundablePaise)}
                      </strong>
                    </p>
                  </div>
                  {s.status !== "REFUNDED" && (
                    <Button size="sm" onClick={() => handleRefund(s.id)}>
                      Approve & Refund {formatINR(s.refundablePaise)}
                    </Button>
                  )}
                </div>
              ))
            )}
          </div>
          <Pagination page={page} pageSize={PAGE_SIZE} total={settlements.length} onPageChange={setPage} />
        </Card>
      )}

      {tab === "expenses" && (
        <Card>
          <CardHeader
            title="Property Expenses"
            action={
              <Button size="sm" onClick={() => setExpenseModal(true)}>
                <Plus className="h-3.5 w-3.5" />
                Add Expense
              </Button>
            }
          />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Property</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Vendor</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginate(expensesData.expenses ?? [], page, PAGE_SIZE).map((ex: any) => (
                  <tr key={ex.id}>
                    <td className="px-4 py-3 text-xs">{ex.property?.code}</td>
                    <td className="px-4 py-3 font-medium">{ex.category}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{ex.vendor}</td>
                    <td className="px-4 py-3 font-semibold text-rose-700">
                      {formatINR(ex.amountPaise)}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {formatDate(ex.expenseDate)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pagination
              page={page}
              pageSize={PAGE_SIZE}
              total={(expensesData.expenses ?? []).length}
              onPageChange={setPage}
            />
          </div>
        </Card>
      )}

      {/* Record Payment Modal */}
      <Modal open={payModal} onClose={() => setPayModal(false)} title="Record Payment">
        <form onSubmit={handleRecordPayment} className="space-y-3">
          <Select
            label="Invoice"
            value={payForm.invoiceId}
            onChange={(e) => setPayForm({ ...payForm, invoiceId: e.target.value })}
            required
          >
            <option value="">Select open invoice...</option>
            {invoices
              .filter((i) => i.status !== "PAID")
              .map((i) => (
                <option key={i.id} value={i.id}>
                  {i.resident?.fullName} — {i.billingCycle} (Bal:{" "}
                  {formatINR(i.totalPaise - i.paidPaise)})
                </option>
              ))}
          </Select>
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Amount (INR)"
              type="number"
              value={payForm.amountINR}
              onChange={(e) => setPayForm({ ...payForm, amountINR: e.target.value })}
              required
            />
            <Select
              label="Method"
              value={payForm.method}
              onChange={(e) => setPayForm({ ...payForm, method: e.target.value })}
            >
              <option value="CASH">Cash</option>
              <option value="UPI_OFFLINE">UPI (Offline Proof)</option>
              <option value="BANK_TRANSFER">Bank Transfer</option>
              <option value="UPI_ONLINE">UPI Online</option>
            </Select>
          </div>
          <Input
            label="Receipt / Reference Note"
            value={payForm.proofNote}
            onChange={(e) => setPayForm({ ...payForm, proofNote: e.target.value })}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setPayModal(false)}>
              Cancel
            </Button>
            <Button type="submit">Record Payment</Button>
          </div>
        </form>
      </Modal>

      {/* Settlement Modal */}
      <Modal
        open={settleModal}
        onClose={() => setSettleModal(false)}
        title="Prepare Checkout Settlement"
      >
        <form onSubmit={handlePrepareSettlement} className="space-y-3">
          <Select
            label="Resident Stay"
            value={settleStayId}
            onChange={(e) => setSettleStayId(e.target.value)}
            required
          >
            {activeStaysForCheckout.map((s) => (
              <option key={s.id} value={s.id}>
                {s.residentName} — Bed {s.bed?.label} ({s.status})
              </option>
            ))}
          </Select>
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Deduction Reason"
              value={deductionLabel}
              onChange={(e) => setDeductionLabel(e.target.value)}
            />
            <Input
              label="Deduction (INR)"
              type="number"
              value={deductionINR}
              onChange={(e) => setDeductionINR(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setSettleModal(false)}>
              Cancel
            </Button>
            <Button type="submit">Calculate Settlement</Button>
          </div>
        </form>
      </Modal>

      {/* Expense Modal */}
      <Modal open={expenseModal} onClose={() => setExpenseModal(false)} title="Record Expense">
        <form onSubmit={handleCreateExpense} className="space-y-3">
          <Select
            label="Property"
            value={expenseForm.propertyId}
            onChange={(e) => setExpenseForm({ ...expenseForm, propertyId: e.target.value })}
            required
          >
            {properties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.code})
              </option>
            ))}
          </Select>
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Category"
              value={expenseForm.category}
              onChange={(e) => setExpenseForm({ ...expenseForm, category: e.target.value })}
              required
            />
            <Input
              label="Vendor"
              value={expenseForm.vendor}
              onChange={(e) => setExpenseForm({ ...expenseForm, vendor: e.target.value })}
              required
            />
          </div>
          <Input
            label="Amount (INR)"
            type="number"
            value={expenseForm.amountINR}
            onChange={(e) => setExpenseForm({ ...expenseForm, amountINR: e.target.value })}
            required
          />
          <Input
            label="Description"
            value={expenseForm.description}
            onChange={(e) => setExpenseForm({ ...expenseForm, description: e.target.value })}
            required
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setExpenseModal(false)}>
              Cancel
            </Button>
            <Button type="submit">Save Expense</Button>
          </div>
        </form>
      </Modal>

      {/* Late Fee / Penalty Modal */}
      <Modal
        open={!!lateFeeTarget}
        onClose={() => setLateFeeTarget(null)}
        title={`Add Penalty — ${lateFeeTarget?.resident?.fullName ?? ""}`}
      >
        <form onSubmit={handleAddLateFee} className="space-y-3">
          <p className="text-xs text-[#6B7280]">
            Current Remaining Balance:{" "}
            <strong className="text-[#111511]">
              {lateFeeTarget
                ? formatINR(Math.max(0, lateFeeTarget.totalPaise - lateFeeTarget.paidPaise))
                : "—"}
            </strong>
          </p>
          <Input
            label="Penalty / Late Fee (INR)"
            type="number"
            min={1}
            value={lateFeeINR}
            onChange={(e) => setLateFeeINR(e.target.value)}
            required
          />
          <Input
            label="Reason"
            value={lateFeeReason}
            onChange={(e) => setLateFeeReason(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setLateFeeTarget(null)}>
              Cancel
            </Button>
            <Button type="submit">Apply Penalty</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
