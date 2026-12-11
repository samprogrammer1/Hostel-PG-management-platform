"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, ShieldCheck, KeyRound, ArrowRight } from "lucide-react";
import { Button, Input } from "@/components/ui";
import { useToast } from "@/components/ToastProvider";

const DEMO_ACCOUNTS = [
  {
    role: "OWNER",
    name: "Aarav Mehta",
    email: "owner@urbanstay.in",
    scope: "All properties, full finance, staff & audit",
  },
  {
    role: "ACCOUNTANT",
    name: "Rohan Kulkarni",
    email: "accountant@urbanstay.in",
    scope: "Billing, payments, ledger, refunds & expenses",
  },
  {
    role: "WARDEN",
    name: "Vikram Singh",
    email: "warden@urbanstay.in",
    scope: "Koramangala PG — beds, check-in, tickets",
  },
  {
    role: "MAINTENANCE",
    name: "Suresh Babu",
    email: "maintenance@urbanstay.in",
    scope: "Koramangala PG — assigned repairs only",
  },
  {
    role: "RESIDENT",
    name: "Ananya Sharma",
    email: "resident@urbanstay.in",
    scope: "Self-service portal — room, dues, UPI pay, tickets",
  },
];

export default function LoginPage() {
  const router = useRouter();
  const { showToast } = useToast();
  const [email, setEmail] = useState("owner@urbanstay.in");
  const [password, setPassword] = useState("Password@123");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleLogin(targetEmail: string, targetPassword: string) {
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: targetEmail, password: targetPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Login failed";
        setError(msg);
        showToast(msg, "error");
        return;
      }
      showToast(`Signed in as ${data.user.name} (${data.user.role})`, "success");
      router.push("/");
      router.refresh();
    } catch {
      setError("Network error while signing in");
      showToast("Network error while signing in", "error");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative min-h-screen flex flex-col justify-center overflow-hidden bg-white py-12 px-4">
      {/* Subtle radial mint-lime ambient glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 65% 55% at 50% 22%, rgba(229, 247, 209, 0.72) 0%, rgba(229, 247, 209, 0) 75%)",
        }}
      />

      <div className="relative z-10 mx-auto w-full max-w-4xl grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
        <div className="rounded-[24px] border border-[#111511]/[0.08] bg-white p-7 sm:p-9 shadow-[0_18px_48px_rgba(17,21,17,0.08)]">
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#123530] text-[#E4FF91]">
                <Building2 className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-xl font-semibold tracking-[-0.02em] text-[#111511]">
                  AwasOps
                </h1>
                <p className="text-xs text-[#6B7280]">Hostel & PG Operations</p>
              </div>
            </div>
            <span className="inline-flex items-center rounded-full bg-[#E4FF91] px-3 py-1 text-[11px] font-semibold text-[#123530]">
              Live Workspace
            </span>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleLogin(email, password);
            }}
            className="space-y-4"
          >
            <Input
              label="Work or Resident Email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <Input
              label="Password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
                {error}
              </div>
            )}

            <Button type="submit" className="w-full" disabled={loading}>
              <KeyRound className="h-4 w-4" />
              {loading ? "Signing in..." : "Sign In to Workspace"}
            </Button>
          </form>

          <div className="mt-6 rounded-2xl bg-[#F9FBF8] border border-[#111511]/[0.06] p-3.5 text-xs text-[#434B43]">
            <div className="flex items-center gap-1.5 font-semibold text-[#123530] mb-1">
              <ShieldCheck className="h-4 w-4 text-[#82D736]" />
              JWT + Deny-by-Default RBAC
            </div>
            HTTP-only signed JWT verified against DB{" "}
            <code className="font-mono text-[#123530]">sessionVersion</code> for instant staff revocation.
          </div>
        </div>

        <div className="rounded-[24px] border border-[#111511]/[0.08] bg-white p-7 shadow-[0_18px_48px_rgba(17,21,17,0.06)]">
          <h2 className="text-[16px] font-semibold tracking-[-0.01em] text-[#111511]">
            1-Click Demo Role Switcher
          </h2>
          <p className="text-xs text-[#6B7280] mt-1 mb-4">
            UrbanStay Hospitality (password:{" "}
            <code className="font-mono text-[#111511]">Password@123</code>)
          </p>

          <div className="space-y-2.5">
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.email}
                type="button"
                disabled={loading}
                onClick={() => {
                  setEmail(acc.email);
                  setPassword("Password@123");
                  handleLogin(acc.email, "Password@123");
                }}
                className="w-full text-left rounded-2xl border border-[#111511]/[0.08] bg-white p-3.5 hover:border-[#82D736] hover:bg-[#F9FBF8] transition-all flex items-center justify-between gap-3 cursor-pointer disabled:opacity-50"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-semibold px-2.5 py-0.5 rounded-full bg-[#E4FF91] text-[#123530]">
                      {acc.role}
                    </span>
                    <span className="text-sm font-semibold text-[#111511]">
                      {acc.name}
                    </span>
                  </div>
                  <p className="text-xs text-[#6B7280] mt-1">{acc.scope}</p>
                </div>
                <ArrowRight className="h-4 w-4 text-[#6B7280] shrink-0" />
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
