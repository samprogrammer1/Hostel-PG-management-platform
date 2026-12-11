"use client";

import React, { useEffect, useState, useCallback } from "react";
import { Plus, ArrowLeftRight, UserPlus, Wrench } from "lucide-react";
import {
  Button,
  Card,
  CardHeader,
  EmptyState,
  Input,
  Modal,
  Select,
  StatusBadge,
} from "@/components/ui";
import { formatINR } from "@/lib/format";
import { useToast } from "@/components/ToastProvider";

export default function InventoryPage() {
  const { showToast } = useToast();
  const [rooms, setRooms] = useState<any[]>([]);
  const [properties, setProperties] = useState<any[]>([]);
  const [residents, setResidents] = useState<any[]>([]);
  const [propertyId, setPropertyId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Allocate Modal
  const [allocateBedTarget, setAllocateBedTarget] = useState<any>(null);
  const [selectedResidentId, setSelectedResidentId] = useState("");
  const [allocateMode, setAllocateMode] = useState<"CHECK_IN" | "RESERVE">("CHECK_IN");
  const [allocateRentINR, setAllocateRentINR] = useState("");
  const [allocateDepositINR, setAllocateDepositINR] = useState("");

  // Transfer Modal
  const [transferStay, setTransferStay] = useState<any>(null);
  const [targetBedId, setTargetBedId] = useState("");
  const [transferReason, setTransferReason] = useState("");

  // Create Room Modal
  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [newRoom, setNewRoom] = useState({
    propertyId: "",
    floorId: "",
    roomNumber: "",
    roomType: "2-Sharing AC",
    monthlyRentINR: "10000",
    depositINR: "20000",
    capacity: "2",
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const qs = propertyId ? `?propertyId=${propertyId}` : "";
      const [rRes, pRes, resRes] = await Promise.all([
        fetch(`/api/rooms${qs}`),
        fetch("/api/properties"),
        fetch(`/api/residents${qs}`),
      ]);
      if (rRes.ok) setRooms((await rRes.json()).rooms ?? []);
      if (pRes.ok) {
        const props = (await pRes.json()).properties ?? [];
        setProperties(props);
        if (!newRoom.propertyId && props[0]) {
          setNewRoom((prev) => ({ ...prev, propertyId: props[0].id }));
        }
      }
      if (resRes.ok) setResidents((await resRes.json()).residents ?? []);
    } finally {
      setLoading(false);
    }
  }, [propertyId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const vacantBeds = rooms.flatMap((r) =>
    r.beds
      .filter((b: any) => b.status === "VACANT" && b.isSellable)
      .map((b: any) => ({ ...b, roomNumber: r.roomNumber, propertyName: r.property.code }))
  );

  async function handleAllocate(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSuccess("");
    const res = await fetch("/api/stays/allocate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        propertyId: allocateBedTarget.propertyId,
        residentId: selectedResidentId,
        bedId: allocateBedTarget.id,
        mode: allocateMode,
        ...(allocateRentINR ? { monthlyRentINR: Number(allocateRentINR) } : {}),
        ...(allocateDepositINR ? { depositINR: Number(allocateDepositINR) } : {}),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      const m = data.error || "Allocation failed";
      setError(m);
      showToast(m, "error");
      return;
    }
    const okMsg = `Bed ${allocateBedTarget.label} ${allocateMode === "CHECK_IN" ? "checked in" : "reserved"}!`;
    setSuccess(okMsg);
    showToast(okMsg, "success");
    setAllocateBedTarget(null);
    loadAll();
  }

  async function handleTransfer(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSuccess("");
    const res = await fetch(`/api/stays/${transferStay.id}/transfer`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        targetBedId,
        reason: transferReason,
        markOldBedCleaning: true,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      const m = data.error || "Transfer failed";
      setError(m);
      showToast(m, "error");
      return;
    }
    setSuccess("Bed transferred atomically!");
    showToast("Bed transferred atomically!", "success");
    setTransferStay(null);
    setTransferReason("");
    loadAll();
  }

  async function handleBedStatus(bedId: string, status: "VACANT" | "CLEANING" | "MAINTENANCE") {
    setError("");
    setSuccess("");
    const res = await fetch(`/api/beds/${bedId}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    const data = await res.json();
    if (!res.ok) {
      const m = data.error || "Failed to update bed status";
      setError(m);
      showToast(m, "error");
      return;
    }
    setSuccess(`Bed updated to ${status}`);
    showToast(`Bed updated to ${status}`, "success");
    loadAll();
  }

  async function handleCreateRoom(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const matchingRoom = rooms.find((r) => r.propertyId === newRoom.propertyId);
    const floorId = newRoom.floorId || matchingRoom?.floorId;
    if (!floorId) {
      setError("No floor found for this property yet.");
      showToast("No floor found for this property yet.", "error");
      return;
    }

    const res = await fetch("/api/rooms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        propertyId: newRoom.propertyId,
        floorId,
        roomNumber: newRoom.roomNumber,
        roomType: newRoom.roomType,
        monthlyRentINR: Number(newRoom.monthlyRentINR),
        depositINR: Number(newRoom.depositINR),
        capacity: Number(newRoom.capacity),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      const m = data.error || "Failed to create room";
      setError(m);
      showToast(m, "error");
      return;
    }
    const okMsg = `Room ${newRoom.roomNumber} created with ${newRoom.capacity} beds!`;
    setSuccess(okMsg);
    showToast(okMsg, "success");
    setRoomModalOpen(false);
    loadAll();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Rooms & Bed Occupancy Board</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Distinguishes sellable vacant beds from cleaning and maintenance holds
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Select
            value={propertyId}
            onChange={(e) => setPropertyId(e.target.value)}
            className="w-52"
          >
            <option value="">All Scoped Properties</option>
            {properties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.code})
              </option>
            ))}
          </Select>
          <Button onClick={() => setRoomModalOpen(true)}>
            <Plus className="h-4 w-4" />
            Add Room
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}
      {success && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {success}
        </div>
      )}

      {loading && rooms.length === 0 ? (
        <div className="h-40 rounded-xl bg-slate-200 animate-pulse" />
      ) : rooms.length === 0 ? (
        <EmptyState title="No rooms configured" description="Add a room to generate sellable beds." />
      ) : (
        <div className="grid grid-cols-1 gap-5">
          {rooms.map((room) => (
            <Card key={room.id}>
              <CardHeader
                title={`Room ${room.roomNumber} — ${room.roomType}`}
                subtitle={`${room.property.name} · ${room.floor.name} · Rent ${formatINR(
                  room.monthlyRentPaise
                )}/mo · Deposit ${formatINR(room.depositPaise)}`}
              />
              <div className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {room.beds.map((bed: any) => {
                  const activeStay = bed.stays?.[0];
                  return (
                    <div
                      key={bed.id}
                      className="rounded-xl border border-slate-200 p-4 flex flex-col justify-between gap-3 bg-slate-50/40"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-base font-bold text-slate-900">{bed.label}</span>
                          <StatusBadge status={bed.status} />
                        </div>
                        {activeStay ? (
                          <div className="mt-2 text-xs text-slate-600">
                            <p className="font-semibold text-slate-900">
                              {activeStay.resident.fullName}
                            </p>
                            <p>{activeStay.resident.phone}</p>
                            <p className="mt-1">Stay: {activeStay.status}</p>
                          </div>
                        ) : (
                          <p className="mt-2 text-xs text-slate-500">
                            {bed.notes || (bed.isSellable ? "Ready for allocation" : "Blocked from sale")}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
                        {bed.status === "VACANT" && bed.isSellable && (
                          <>
                            <Button
                              size="sm"
                              onClick={() => {
                                setAllocateBedTarget(bed);
                                setSelectedResidentId(residents[0]?.id ?? "");
                                setAllocateRentINR(String(room.monthlyRentPaise / 100));
                                setAllocateDepositINR(String(room.depositPaise / 100));
                              }}
                            >
                              <UserPlus className="h-3.5 w-3.5" />
                              Allocate
                            </Button>
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => handleBedStatus(bed.id, "MAINTENANCE")}
                            >
                              <Wrench className="h-3.5 w-3.5" />
                              Block
                            </Button>
                          </>
                        )}

                        {(bed.status === "MAINTENANCE" || bed.status === "CLEANING") && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => handleBedStatus(bed.id, "VACANT")}
                          >
                            Mark Vacant & Sellable
                          </Button>
                        )}

                        {activeStay && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setTransferStay(activeStay);
                              setTargetBedId(vacantBeds[0]?.id ?? "");
                            }}
                          >
                            <ArrowLeftRight className="h-3.5 w-3.5" />
                            Transfer
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Allocate Modal */}
      <Modal
        open={!!allocateBedTarget}
        onClose={() => setAllocateBedTarget(null)}
        title={`Allocate Bed ${allocateBedTarget?.label ?? ""}`}
      >
        <form onSubmit={handleAllocate} className="space-y-4">
          <Select
            label="Select Resident"
            value={selectedResidentId}
            onChange={(e) => setSelectedResidentId(e.target.value)}
            required
          >
            <option value="">Choose resident...</option>
            {residents.map((r) => (
              <option key={r.id} value={r.id}>
                {r.fullName} ({r.phone})
              </option>
            ))}
          </Select>
          <Select
            label="Allocation Mode"
            value={allocateMode}
            onChange={(e) => setAllocateMode(e.target.value as "CHECK_IN" | "RESERVE")}
          >
            <option value="CHECK_IN">Direct Check-In (Occupied + Deposit)</option>
            <option value="RESERVE">Reserve Hold (48h Hold)</option>
          </Select>
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Monthly Rent (INR)"
              type="number"
              min={0}
              value={allocateRentINR}
              onChange={(e) => setAllocateRentINR(e.target.value)}
              required
            />
            <Input
              label="Security Deposit (INR)"
              type="number"
              min={0}
              value={allocateDepositINR}
              onChange={(e) => setAllocateDepositINR(e.target.value)}
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setAllocateBedTarget(null)}>
              Cancel
            </Button>
            <Button type="submit">Confirm Allocation</Button>
          </div>
        </form>
      </Modal>

      {/* Transfer Modal */}
      <Modal
        open={!!transferStay}
        onClose={() => setTransferStay(null)}
        title={`Transfer ${transferStay?.resident?.fullName ?? ""}`}
      >
        <form onSubmit={handleTransfer} className="space-y-4">
          <Select
            label="Target Vacant Bed"
            value={targetBedId}
            onChange={(e) => setTargetBedId(e.target.value)}
            required
          >
            <option value="">Select vacant bed...</option>
            {vacantBeds.map((b) => (
              <option key={b.id} value={b.id}>
                {b.propertyName} — {b.label} (Room {b.roomNumber})
              </option>
            ))}
          </Select>
          <Input
            label="Transfer Reason"
            placeholder="e.g., Upgraded to AC room"
            value={transferReason}
            onChange={(e) => setTransferReason(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setTransferStay(null)}>
              Cancel
            </Button>
            <Button type="submit">Atomic Transfer</Button>
          </div>
        </form>
      </Modal>

      {/* Add Room Modal */}
      <Modal open={roomModalOpen} onClose={() => setRoomModalOpen(false)} title="Add Room & Beds">
        <form onSubmit={handleCreateRoom} className="space-y-3">
          <Select
            label="Property"
            value={newRoom.propertyId}
            onChange={(e) => setNewRoom({ ...newRoom, propertyId: e.target.value })}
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
              label="Room Number"
              placeholder="103"
              value={newRoom.roomNumber}
              onChange={(e) => setNewRoom({ ...newRoom, roomNumber: e.target.value })}
              required
            />
            <Input
              label="Room Type"
              value={newRoom.roomType}
              onChange={(e) => setNewRoom({ ...newRoom, roomType: e.target.value })}
              required
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Input
              label="Rent (INR)"
              type="number"
              value={newRoom.monthlyRentINR}
              onChange={(e) => setNewRoom({ ...newRoom, monthlyRentINR: e.target.value })}
              required
            />
            <Input
              label="Deposit (INR)"
              type="number"
              value={newRoom.depositINR}
              onChange={(e) => setNewRoom({ ...newRoom, depositINR: e.target.value })}
              required
            />
            <Input
              label="Beds"
              type="number"
              min={1}
              max={12}
              value={newRoom.capacity}
              onChange={(e) => setNewRoom({ ...newRoom, capacity: e.target.value })}
              required
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setRoomModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Create Room</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
