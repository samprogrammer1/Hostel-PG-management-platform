"use client";

import React, { useEffect, useState, useCallback } from "react";
import { Plus, RotateCcw } from "lucide-react";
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
import { formatDateTime } from "@/lib/format";
import { useToast } from "@/components/ToastProvider";

export default function MaintenancePage() {
  const { showToast } = useToast();
  const [tickets, setTickets] = useState<any[]>([]);
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 10;
  const [properties, setProperties] = useState<any[]>([]);
  const [me, setMe] = useState<any>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const [form, setForm] = useState({
    propertyId: "",
    title: "",
    description: "",
    category: "Plumbing",
    priority: "MEDIUM",
  });

  const loadAll = useCallback(async () => {
    const [tRes, pRes, meRes] = await Promise.all([
      fetch("/api/tickets"),
      fetch("/api/properties"),
      fetch("/api/auth/me"),
    ]);
    if (tRes.ok) setTickets((await tRes.json()).tickets ?? []);
    if (pRes.ok) {
      const props = (await pRes.json()).properties ?? [];
      setProperties(props);
      if (props[0]) {
        setForm((f) => ({ ...f, propertyId: f.propertyId || props[0].id }));
      }
    }
    if (meRes.ok) setMe((await meRes.json()).user);
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    setMsg("");
    const res = await fetch("/api/tickets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    const data = await res.json();
    if (!res.ok) {
      const errorMsg = data.error || "Failed to submit ticket";
      setErr(errorMsg);
      showToast(errorMsg, "error");
      return;
    }
    setMsg("Ticket submitted!");
    showToast("Maintenance ticket submitted!", "success");
    setModalOpen(false);
    setForm({ ...form, title: "", description: "" });
    loadAll();
  }

  async function handleStatusChange(ticketId: string, status: string) {
    setErr("");
    setMsg("");
    const res = await fetch(`/api/tickets/${ticketId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    const data = await res.json();
    if (!res.ok) {
      const errorMsg = data.error || "Update failed";
      setErr(errorMsg);
      showToast(errorMsg, "error");
      return;
    }
    setMsg(`Ticket updated to ${status}`);
    showToast(`Ticket updated to ${status}`, "success");
    loadAll();
  }

  const isResident = me?.role === "RESIDENT";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Maintenance & Complaints</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Track repairs, emergency routing, resolution notes, and reopen history
          </p>
        </div>
        <Button onClick={() => setModalOpen(true)}>
          <Plus className="h-4 w-4" />
          Raise Ticket
        </Button>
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

      <div className="space-y-3">
        {tickets.length === 0 ? (
          <EmptyState title="No maintenance tickets" description="Raise a ticket if anything needs repair." />
        ) : (
          <>
            {paginate(tickets, page, PAGE_SIZE).map((t) => (
              <Card key={t.id} className="p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1 max-w-2xl">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900">{t.title}</span>
                    <StatusBadge status={t.priority} />
                    <StatusBadge status={t.status} />
                  </div>
                  <p className="text-xs text-slate-600">{t.description}</p>
                  <p className="text-[11px] text-slate-400">
                    {t.property?.code} · {t.category}
                    {t.room ? ` · Room ${t.room.roomNumber}` : ""}
                    {t.assignedTo ? ` · Assigned: ${t.assignedTo.name}` : ""}
                    {t.reopenedCount > 0 ? ` · Reopened ${t.reopenedCount}x` : ""} ·{" "}
                    {formatDateTime(t.createdAt)}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {!isResident && t.status !== "IN_PROGRESS" && t.status !== "CLOSED" && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => handleStatusChange(t.id, "IN_PROGRESS")}
                    >
                      Start Work
                    </Button>
                  )}
                  {!isResident && t.status !== "RESOLVED" && t.status !== "CLOSED" && (
                    <Button size="sm" onClick={() => handleStatusChange(t.id, "RESOLVED")}>
                      Mark Resolved
                    </Button>
                  )}
                  {isResident && (t.status === "RESOLVED" || t.status === "CLOSED") && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => handleStatusChange(t.id, "REOPENED")}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reopen
                    </Button>
                  )}
                </div>
              </Card>
            ))}
            <Card className="overflow-hidden">
              <Pagination
                page={page}
                pageSize={PAGE_SIZE}
                total={tickets.length}
                onPageChange={setPage}
              />
            </Card>
          </>
        )}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Raise Maintenance Ticket">
        <form onSubmit={handleCreate} className="space-y-3">
          {!isResident && (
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
          )}
          <Input
            label="Issue Title"
            placeholder="e.g., Bathroom tap leaking"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            required
          />
          <div className="grid grid-cols-2 gap-3">
            <Select
              label="Category"
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
            >
              <option value="Plumbing">Plumbing</option>
              <option value="Electrical">Electrical</option>
              <option value="Wi-Fi / Internet">Wi-Fi / Internet</option>
              <option value="Housekeeping">Housekeeping</option>
              <option value="Furniture">Furniture</option>
            </Select>
            <Select
              label="Priority"
              value={form.priority}
              onChange={(e) => setForm({ ...form, priority: e.target.value })}
            >
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
              <option value="EMERGENCY">Emergency</option>
            </Select>
          </div>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700">Description</span>
            <textarea
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full rounded-lg border border-slate-300 p-2.5 text-sm focus:border-indigo-500 focus:outline-none"
              required
            />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Submit Ticket</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
