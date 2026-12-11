"use client";

import React, { useEffect, useState, useCallback } from "react";
import { Plus, Upload, Search, Download, CheckCircle, Pencil } from "lucide-react";
import {
  Button,
  Card,
  EmptyState,
  Input,
  Modal,
  Pagination,
  Select,
  StatusBadge,
  paginate,
} from "@/components/ui";
import { useToast } from "@/components/ToastProvider";

const SAMPLE_CSV = `fullName,phone,email,bedLabel,monthlyRentINR,depositINR,openingDueINR
Arjun Nair,9810001122,arjun.nair@example.com,102-B,8500,15000,2500`;

export default function ResidentsPage() {
  const { showToast } = useToast();
  const [residents, setResidents] = useState<any[]>([]);
  const [properties, setProperties] = useState<any[]>([]);
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 10;
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  // Onboard modal
  const [onboardOpen, setOnboardOpen] = useState(false);
  const [form, setForm] = useState({
    propertyId: "",
    fullName: "",
    phone: "",
    email: "",
    password: "Password@123",
    emergencyContactName: "",
    emergencyContactPhone: "",
    idDocType: "PAN",
    idDocLast4: "",
    kycStatus: "VERIFIED",
    agreementAccepted: true,
  });

  // Edit modal
  const [editingResident, setEditingResident] = useState<any>(null);
  const [editForm, setEditForm] = useState({
    fullName: "",
    phone: "",
    email: "",
    kycStatus: "PENDING",
    idDocType: "PAN",
    idDocLast4: "",
  });

  // CSV Import modal
  const [importOpen, setImportOpen] = useState(false);
  const [csvPropertyId, setCsvPropertyId] = useState("");
  const [csvText, setCsvText] = useState(SAMPLE_CSV);
  const [batchKey, setBatchKey] = useState(`batch-${Date.now()}`);
  const [dryRunResult, setDryRunResult] = useState<any>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [rRes, pRes] = await Promise.all([
        fetch(`/api/residents${q ? `?q=${encodeURIComponent(q)}` : ""}`),
        fetch("/api/properties"),
      ]);
      if (rRes.ok) setResidents((await rRes.json()).residents ?? []);
      if (pRes.ok) {
        const props = (await pRes.json()).properties ?? [];
        setProperties(props);
        if (props[0]) {
          setForm((f) => ({ ...f, propertyId: f.propertyId || props[0].id }));
          setCsvPropertyId((prev) => prev || props[0].id);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [q]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleOnboard(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    setMsg("");
    const res = await fetch("/api/residents", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    const data = await res.json();
    if (!res.ok) {
      const m = data.error || "Failed to onboard resident";
      setErr(m);
      showToast(m, "error");
      return;
    }
    const ok = `Resident ${data.resident.fullName} onboarded!`;
    setMsg(ok);
    showToast(ok, "success");
    setOnboardOpen(false);
    setForm({ ...form, fullName: "", phone: "", email: "", idDocLast4: "" });
    loadData();
  }

  async function handleEditSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingResident) return;
    setErr("");
    setMsg("");
    const res = await fetch(`/api/residents/${editingResident.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName: editForm.fullName,
        phone: editForm.phone,
        ...(editForm.email ? { email: editForm.email } : {}),
        kycStatus: editForm.kycStatus,
        idDocType: editForm.idDocType,
        idDocLast4: editForm.idDocLast4,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      const m = data.error || "Failed to update resident";
      setErr(m);
      showToast(m, "error");
      return;
    }
    const ok = `Updated ${data.resident.fullName}!`;
    setMsg(ok);
    showToast(ok, "success");
    setEditingResident(null);
    loadData();
  }

  async function handleCheckIn(stayId: string) {
    setErr("");
    setMsg("");
    const res = await fetch(`/api/stays/${stayId}/checkin`, { method: "POST" });
    const data = await res.json();
    if (!res.ok) {
      const m = data.error || "Check-in failed";
      setErr(m);
      showToast(m, "error");
      return;
    }
    setMsg("Reserved stay checked in!");
    showToast("Reserved stay checked in!", "success");
    loadData();
  }

  async function runCsvImport(dryRun: boolean) {
    setErr("");
    setMsg("");
    const res = await fetch("/api/residents/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        propertyId: csvPropertyId,
        batchKey,
        fileName: "migration.csv",
        csvText,
        dryRun,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      const m = data.error || "Import failed";
      setErr(m);
      showToast(m, "error");
      return;
    }
    setDryRunResult(data);
    if (dryRun) {
      showToast(`Dry-run: ${data.validRows} valid, ${data.errorRows} errors`, "success");
    } else {
      const ok = data.alreadyImported
        ? "Batch already imported (idempotent skip)."
        : `Imported ${data.validRows} resident(s) successfully!`;
      setMsg(ok);
      showToast(ok, "success");
      loadData();
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Residents & Onboarding</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            KYC status, stay history, check-ins, and idempotent CSV bulk migration
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a href="/api/export?type=residents">
            <Button variant="secondary" size="sm">
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
          </a>
          <Button
            variant="secondary"
            onClick={() => {
              setDryRunResult(null);
              setBatchKey(`batch-${Date.now()}`);
              setImportOpen(true);
            }}
          >
            <Upload className="h-4 w-4" />
            Bulk CSV Import
          </Button>
          <Button onClick={() => setOnboardOpen(true)}>
            <Plus className="h-4 w-4" />
            Onboard Resident
          </Button>
        </div>
      </div>

      {err && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {err}
        </div>
      )}
      {msg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {msg}
        </div>
      )}

      <div className="relative max-w-sm">
        <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
        <input
          type="search"
          placeholder="Search name, phone, or email..."
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
        />
      </div>

      <Card className="overflow-hidden">
        {loading && residents.length === 0 ? (
          <div className="p-6 text-sm text-slate-500">Loading residents...</div>
        ) : residents.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No residents found"
              description="Onboard a resident or run Bulk CSV Import to migrate existing registers."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Resident</th>
                  <th className="px-4 py-3">Property</th>
                  <th className="px-4 py-3">Bed / Stay</th>
                  <th className="px-4 py-3">KYC</th>
                  <th className="px-4 py-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginate(residents, page, PAGE_SIZE).map((r) => {
                  const latestStay = r.stays?.[0];
                  return (
                    <tr key={r.id} className="hover:bg-slate-50/50">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{r.fullName}</div>
                        <div className="text-xs text-slate-500">
                          {r.phone} {r.email ? `· ${r.email}` : ""}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {r.property?.name} ({r.property?.code})
                      </td>
                      <td className="px-4 py-3">
                        {latestStay ? (
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-slate-800">
                              {latestStay.bed?.label}
                            </span>
                            <StatusBadge status={latestStay.status} />
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">Unallocated</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={r.kycStatus} />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setEditingResident(r);
                              setEditForm({
                                fullName: r.fullName ?? "",
                                phone: r.phone ?? "",
                                email: r.email ?? "",
                                kycStatus: r.kycStatus ?? "PENDING",
                                idDocType: r.idDocType ?? "PAN",
                                idDocLast4: r.idDocLast4 ?? "",
                              });
                            }}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Edit
                          </Button>
                          {latestStay?.status === "RESERVED" && (
                            <Button size="sm" onClick={() => handleCheckIn(latestStay.id)}>
                              <CheckCircle className="h-3.5 w-3.5" />
                              Check-In
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <Pagination
              page={page}
              pageSize={PAGE_SIZE}
              total={residents.length}
              onPageChange={setPage}
            />
          </div>
        )}
      </Card>

      {/* Onboard Modal */}
      <Modal open={onboardOpen} onClose={() => setOnboardOpen(false)} title="Onboard Resident">
        <form onSubmit={handleOnboard} className="space-y-3">
          <Select
            label="Property"
            value={form.propertyId}
            onChange={(e) => setForm({ ...form, propertyId: e.target.value })}
            required
          >
            {properties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.code})
              </option>
            ))}
          </Select>
          <Input
            label="Full Name"
            value={form.fullName}
            onChange={(e) => setForm({ ...form, fullName: e.target.value })}
            required
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Phone (10-15 digits)"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              required
            />
            <Input
              label="Email (Portal Login)"
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              required
            />
          </div>
          <Input
            label="Portal Password (min 6 chars)"
            type="text"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            minLength={6}
            required
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Emergency Contact"
              value={form.emergencyContactName}
              onChange={(e) => setForm({ ...form, emergencyContactName: e.target.value })}
            />
            <Input
              label="Emergency Phone"
              value={form.emergencyContactPhone}
              onChange={(e) => setForm({ ...form, emergencyContactPhone: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Select
              label="ID Type"
              value={form.idDocType}
              onChange={(e) => setForm({ ...form, idDocType: e.target.value })}
            >
              <option value="PAN">PAN</option>
              <option value="PASSPORT">Passport</option>
              <option value="DL">Driving License</option>
            </Select>
            <Input
              label="Last 4 Digits"
              maxLength={4}
              value={form.idDocLast4}
              onChange={(e) => setForm({ ...form, idDocLast4: e.target.value })}
            />
            <Select
              label="KYC Status"
              value={form.kycStatus}
              onChange={(e) => setForm({ ...form, kycStatus: e.target.value })}
            >
              <option value="VERIFIED">VERIFIED</option>
              <option value="PENDING">PENDING</option>
            </Select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setOnboardOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Save Resident</Button>
          </div>
        </form>
      </Modal>

      {/* CSV Import Modal */}
      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Bulk CSV Migration (Dry-Run & Idempotent)"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Select
              label="Target Property"
              value={csvPropertyId}
              onChange={(e) => setCsvPropertyId(e.target.value)}
            >
              {properties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.code})
                </option>
              ))}
            </Select>
            <Input
              label="Idempotency Batch Key"
              value={batchKey}
              onChange={(e) => setBatchKey(e.target.value)}
            />
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700">CSV Content</span>
            <textarea
              rows={5}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              className="w-full rounded-lg border border-slate-300 p-2.5 font-mono text-xs focus:border-indigo-500 focus:outline-none"
            />
          </label>

          {dryRunResult && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs space-y-1.5">
              <p className="font-semibold text-slate-800">
                {dryRunResult.dryRun ? "Dry-Run Preview" : "Import Result"}: {dryRunResult.validRows}{" "}
                valid / {dryRunResult.totalRows} total ({dryRunResult.errorRows} errors)
              </p>
              {dryRunResult.errors?.map((e: any, idx: number) => (
                <p key={idx} className="text-rose-600">
                  Row {e.rowNumber}: {e.error}
                </p>
              ))}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => runCsvImport(true)}>
              1. Dry-Run Validate
            </Button>
            <Button type="button" onClick={() => runCsvImport(false)}>
              2. Commit Import
            </Button>
          </div>
        </div>
      </Modal>

      {/* Edit Resident Modal */}
      <Modal
        open={!!editingResident}
        onClose={() => setEditingResident(null)}
        title={`Edit ${editingResident?.fullName ?? "Resident"}`}
      >
        <form onSubmit={handleEditSubmit} className="space-y-3">
          <Input
            label="Full Name"
            value={editForm.fullName}
            onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })}
            required
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Phone (10-15 digits)"
              value={editForm.phone}
              onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
              required
            />
            <Input
              label="Email (Portal Login)"
              type="email"
              value={editForm.email}
              onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
              required
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Select
              label="ID Type"
              value={editForm.idDocType}
              onChange={(e) => setEditForm({ ...editForm, idDocType: e.target.value })}
            >
              <option value="PAN">PAN</option>
              <option value="PASSPORT">Passport</option>
              <option value="DL">Driving License</option>
            </Select>
            <Input
              label="Last 4 Digits"
              maxLength={4}
              value={editForm.idDocLast4}
              onChange={(e) => setEditForm({ ...editForm, idDocLast4: e.target.value })}
            />
            <Select
              label="KYC Status"
              value={editForm.kycStatus}
              onChange={(e) => setEditForm({ ...editForm, kycStatus: e.target.value })}
            >
              <option value="VERIFIED">VERIFIED</option>
              <option value="PENDING">PENDING</option>
              <option value="REJECTED">REJECTED</option>
            </Select>
          </div>
          <p className="text-[11px] text-[#6B7280]">
            If this resident didn&apos;t have a portal login yet, saving a valid email provisions it automatically (default password: <code className="font-mono text-[#111511]">Password@123</code>).
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setEditingResident(null)}>
              Cancel
            </Button>
            <Button type="submit">Save Changes</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
