"use client";

import React, { useEffect, useState, useCallback } from "react";
import { Plus, ShieldOff, Megaphone, Building2 } from "lucide-react";
import {
  Button,
  Card,
  CardHeader,
  Input,
  Modal,
  Pagination,
  Select,
  StatusBadge,
  paginate,
} from "@/components/ui";
import { useToast } from "@/components/ToastProvider";

export default function SettingsPage() {
  const { showToast } = useToast();
  const [properties, setProperties] = useState<any[]>([]);
  const [staff, setStaff] = useState<any[]>([]);
  const [staffPage, setStaffPage] = useState(1);
  const PAGE_SIZE = 10;
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  // Add Property Modal
  const [propModal, setPropModal] = useState(false);
  const [propForm, setPropForm] = useState({
    name: "",
    code: "",
    mode: "PG",
    address: "",
    city: "Bengaluru",
    floorCount: "2",
  });

  // Invite Staff Modal
  const [staffModal, setStaffModal] = useState(false);
  const [staffForm, setStaffForm] = useState({
    name: "",
    email: "",
    role: "WARDEN",
    propertyIds: [] as string[],
  });

  // Announcement Form
  const [annForm, setAnnForm] = useState({
    propertyId: "",
    title: "",
    body: "",
  });

  const loadAll = useCallback(async () => {
    const [pRes, sRes] = await Promise.all([
      fetch("/api/properties"),
      fetch("/api/staff"),
    ]);
    if (pRes.ok) setProperties((await pRes.json()).properties ?? []);
    if (sRes.ok) setStaff((await sRes.json()).staff ?? []);
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function handleCreateProperty(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    setMsg("");
    const res = await fetch("/api/properties", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...propForm,
        floorCount: Number(propForm.floorCount),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      const m = data.error || "Failed to create property";
      setErr(m);
      showToast(m, "error");
      return;
    }
    const ok = `Property ${data.property.name} created!`;
    setMsg(ok);
    showToast(ok, "success");
    setPropModal(false);
    loadAll();
  }

  async function handleInviteStaff(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    setMsg("");
    const res = await fetch("/api/staff", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(staffForm),
    });
    const data = await res.json();
    if (!res.ok) {
      const m = data.error || "Failed to invite staff";
      setErr(m);
      showToast(m, "error");
      return;
    }
    const ok = `Invited ${data.staff.email} (Password@123)`;
    setMsg(ok);
    showToast(ok, "success");
    setStaffModal(false);
    setStaffForm({ name: "", email: "", role: "WARDEN", propertyIds: [] });
    loadAll();
  }

  async function handleRevoke(membershipId: string) {
    setErr("");
    setMsg("");
    const res = await fetch(`/api/staff/${membershipId}/revoke`, { method: "POST" });
    const data = await res.json();
    if (!res.ok) {
      const m = data.error || "Revocation failed";
      setErr(m);
      showToast(m, "error");
      return;
    }
    setMsg("Staff access revoked and active JWT sessions invalidated!");
    showToast("Staff access revoked & JWT invalidated!", "success");
    loadAll();
  }

  async function handlePublishAnnouncement(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    setMsg("");
    const res = await fetch("/api/announcements", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        propertyId: annForm.propertyId || null,
        title: annForm.title,
        body: annForm.body,
        dedupeKey: `ann-${annForm.title.toLowerCase().replace(/\s+/g, "-")}-${new Date().toISOString().slice(0, 10)}`,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      const m = data.error || "Failed to publish";
      setErr(m);
      showToast(m, "error");
      return;
    }
    const ok = data.deduplicated
      ? "Announcement already published today (deduplicated)."
      : "Announcement published!";
    setMsg(ok);
    showToast(ok, "success");
    setAnnForm({ propertyId: "", title: "", body: "" });
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Properties, Staff & Announcements</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Multi-property configuration, scoped RBAC staff access, and instant session revocation
        </p>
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

      {/* Properties */}
      <Card>
        <CardHeader
          title="Properties"
          subtitle="Scoped multi-property portfolio"
          action={
            <Button size="sm" onClick={() => setPropModal(true)}>
              <Plus className="h-3.5 w-3.5" />
              Add Property
            </Button>
          }
        />
        <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
          {properties.map((p) => (
            <div key={p.id} className="rounded-xl border border-slate-200 p-4 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-900 flex items-center gap-1.5">
                  <Building2 className="h-4 w-4 text-indigo-600" />
                  {p.name}
                </span>
                <span className="text-xs font-mono bg-slate-100 px-2 py-0.5 rounded">
                  {p.code} · {p.mode}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                {p.address}, {p.city}
              </p>
              <p className="text-xs text-slate-700 pt-1">
                Occupied: <strong>{p.metrics.occupiedBeds}</strong> / Sellable:{" "}
                <strong>{p.metrics.sellableBeds}</strong> (Physical: {p.metrics.physicalBeds})
              </p>
            </div>
          ))}
        </div>
      </Card>

      {/* Staff Access */}
      <Card>
        <CardHeader
          title="Staff & Role Access"
          subtitle="Least-privilege roles with instant JWT revocation"
          action={
            <Button size="sm" onClick={() => setStaffModal(true)}>
              <Plus className="h-3.5 w-3.5" />
              Invite Staff
            </Button>
          }
        />
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">Staff</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paginate(staff, staffPage, PAGE_SIZE).map((s) => (
                <tr key={s.membershipId}>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">{s.name}</div>
                    <div className="text-xs text-slate-500">{s.email}</div>
                  </td>
                  <td className="px-4 py-3 text-xs font-semibold text-[#123530]">{s.role}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={s.isActive ? "ACTIVE" : "REVOKED"} />
                  </td>
                  <td className="px-4 py-3">
                    {s.isActive && s.role !== "OWNER" && (
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => handleRevoke(s.membershipId)}
                      >
                        <ShieldOff className="h-3.5 w-3.5" />
                        Revoke
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pagination
            page={staffPage}
            pageSize={PAGE_SIZE}
            total={staff.length}
            onPageChange={setStaffPage}
          />
        </div>
      </Card>

      {/* Publish Announcement */}
      <Card>
        <CardHeader
          title="Publish Announcement"
          subtitle="Deduplicated per day by title"
          action={<Megaphone className="h-4 w-4 text-slate-400" />}
        />
        <form onSubmit={handlePublishAnnouncement} className="p-5 space-y-3 max-w-xl">
          <Select
            label="Target Property"
            value={annForm.propertyId}
            onChange={(e) => setAnnForm({ ...annForm, propertyId: e.target.value })}
          >
            <option value="">All Properties</option>
            {properties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.code})
              </option>
            ))}
          </Select>
          <Input
            label="Title"
            value={annForm.title}
            onChange={(e) => setAnnForm({ ...annForm, title: e.target.value })}
            required
          />
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700">Message</span>
            <textarea
              rows={2}
              value={annForm.body}
              onChange={(e) => setAnnForm({ ...annForm, body: e.target.value })}
              className="w-full rounded-lg border border-slate-300 p-2.5 text-sm focus:border-indigo-500 focus:outline-none"
              required
            />
          </label>
          <Button type="submit">Publish Notice</Button>
        </form>
      </Card>

      {/* Add Property Modal */}
      <Modal open={propModal} onClose={() => setPropModal(false)} title="Add Property">
        <form onSubmit={handleCreateProperty} className="space-y-3">
          <Input
            label="Property Name"
            value={propForm.name}
            onChange={(e) => setPropForm({ ...propForm, name: e.target.value })}
            required
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Code (e.g. US-IND)"
              value={propForm.code}
              onChange={(e) => setPropForm({ ...propForm, code: e.target.value.toUpperCase() })}
              required
            />
            <Select
              label="Mode"
              value={propForm.mode}
              onChange={(e) => setPropForm({ ...propForm, mode: e.target.value })}
            >
              <option value="PG">PG</option>
              <option value="PRIVATE_HOSTEL">Private Hostel</option>
              <option value="COLLEGE_HOSTEL">College Hostel</option>
              <option value="COLIVING">Co-living</option>
            </Select>
          </div>
          <Input
            label="Address"
            value={propForm.address}
            onChange={(e) => setPropForm({ ...propForm, address: e.target.value })}
            required
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="City"
              value={propForm.city}
              onChange={(e) => setPropForm({ ...propForm, city: e.target.value })}
              required
            />
            <Input
              label="Floors"
              type="number"
              min={1}
              max={10}
              value={propForm.floorCount}
              onChange={(e) => setPropForm({ ...propForm, floorCount: e.target.value })}
              required
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setPropModal(false)}>
              Cancel
            </Button>
            <Button type="submit">Create Property</Button>
          </div>
        </form>
      </Modal>

      {/* Invite Staff Modal */}
      <Modal open={staffModal} onClose={() => setStaffModal(false)} title="Invite Staff Member">
        <form onSubmit={handleInviteStaff} className="space-y-3">
          <Input
            label="Full Name"
            value={staffForm.name}
            onChange={(e) => setStaffForm({ ...staffForm, name: e.target.value })}
            required
          />
          <Input
            label="Email"
            type="email"
            value={staffForm.email}
            onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })}
            required
          />
          <Select
            label="Role"
            value={staffForm.role}
            onChange={(e) => setStaffForm({ ...staffForm, role: e.target.value })}
          >
            <option value="ADMIN">ADMIN</option>
            <option value="ACCOUNTANT">ACCOUNTANT</option>
            <option value="WARDEN">WARDEN</option>
            <option value="MAINTENANCE">MAINTENANCE</option>
          </Select>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setStaffModal(false)}>
              Cancel
            </Button>
            <Button type="submit">Send Invite</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
