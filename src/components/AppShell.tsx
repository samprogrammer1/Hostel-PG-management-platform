"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  BedDouble,
  Users,
  IndianRupee,
  Wrench,
  Settings,
  LogOut,
  Building2,
  Menu,
  X,
} from "lucide-react";
import { SessionUser } from "@/lib/auth";
import { cn } from "@/lib/format";
import { useToast } from "@/components/ToastProvider";
import { motion } from "framer-motion";

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: string[];
}

const NAV_ITEMS: NavItem[] = [
  {
    href: "/",
    label: "Overview",
    icon: LayoutDashboard,
    roles: ["OWNER", "ADMIN", "ACCOUNTANT", "WARDEN", "MAINTENANCE", "RESIDENT"],
  },
  {
    href: "/inventory",
    label: "Rooms & Beds",
    icon: BedDouble,
    roles: ["OWNER", "ADMIN", "ACCOUNTANT", "WARDEN", "MAINTENANCE"],
  },
  {
    href: "/residents",
    label: "Residents",
    icon: Users,
    roles: ["OWNER", "ADMIN", "ACCOUNTANT", "WARDEN"],
  },
  {
    href: "/finance",
    label: "Finance & Ledger",
    icon: IndianRupee,
    roles: ["OWNER", "ADMIN", "ACCOUNTANT"],
  },
  {
    href: "/maintenance",
    label: "Maintenance",
    icon: Wrench,
    roles: ["OWNER", "ADMIN", "WARDEN", "MAINTENANCE", "RESIDENT"],
  },
  {
    href: "/settings",
    label: "Properties & Staff",
    icon: Settings,
    roles: ["OWNER", "ADMIN", "WARDEN"],
  },
];

export function AppShell({
  user,
  children,
}: {
  user: SessionUser;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { showToast } = useToast();
  const [mobileOpen, setMobileOpen] = useState(false);

  const allowedNav = NAV_ITEMS.filter((item) => item.roles.includes(user.role));

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    showToast("Signed out successfully", "success");
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="min-h-screen md:h-screen md:overflow-hidden bg-white flex flex-col md:flex-row">
      {/* Mobile Header */}
      <header className="md:hidden sticky top-0 z-30 flex items-center justify-between bg-white border-b border-[#111511]/[0.08] px-4 py-3">
        <div className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-full bg-[#123530] text-[#E4FF91] flex items-center justify-center">
            <Building2 className="h-4 w-4" />
          </div>
          <span className="font-semibold tracking-[-0.01em] text-[#111511]">AwasOps</span>
        </div>
        <button
          onClick={() => setMobileOpen(!mobileOpen)}
          className="p-2 rounded-full text-[#434B43] hover:bg-[#111511]/[0.04]"
          aria-label="Toggle navigation"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </header>

      {/* Sidebar (fixed/sticky in place on desktop) */}
      <aside
        className={cn(
          "w-full md:w-64 md:h-screen md:sticky md:top-0 bg-white border-r border-[#111511]/[0.08] flex-col justify-between shrink-0 overflow-y-auto",
          mobileOpen ? "flex" : "hidden md:flex"
        )}
      >
        <div>
          <div className="hidden md:flex items-center gap-3 px-5 py-5 border-b border-[#111511]/[0.06]">
            <div className="h-9 w-9 rounded-full bg-[#123530] text-[#E4FF91] flex items-center justify-center">
              <Building2 className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="font-semibold tracking-[-0.02em] text-[#111511] leading-tight">
                AwasOps
              </div>
              <div className="text-[11px] text-[#6B7280] truncate">
                {user.organizationName}
              </div>
            </div>
          </div>

          <nav className="p-3.5 space-y-1">
            {allowedNav.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={cn(
                    "flex items-center gap-3 rounded-full px-4 py-2.5 text-[13px] font-medium transition-all",
                    active
                      ? "bg-[#E4FF91] text-[#123530] font-semibold shadow-xs"
                      : "text-[#434B43] hover:bg-[#111511]/[0.04] hover:text-[#111511]"
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-[#111511]/[0.06] space-y-3">
          <div className="rounded-2xl bg-[#F9FBF8] p-3.5 border border-[#111511]/[0.07]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#111511] truncate">
                {user.name}
              </span>
              <span className="text-[10px] font-semibold px-2.5 py-0.5 rounded-full bg-[#E4FF91] text-[#123530] shrink-0">
                {user.role}
              </span>
            </div>
            <p className="text-[11px] text-[#6B7280] truncate mt-1">{user.email}</p>
          </div>
          <button
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 rounded-full border border-[#111511]/12 px-3 py-2 text-xs font-semibold text-[#111511] hover:bg-[#F3F6F1] cursor-pointer transition-colors"
          >
            <LogOut className="h-3.5 w-3.5" />
            Switch Role / Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content (scrolls independently) */}
      <main className="flex-1 min-w-0 md:h-screen md:overflow-y-auto">
        <motion.div
          key={pathname}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          className="p-4 md:p-8 max-w-7xl mx-auto w-full"
        >
          {children}
        </motion.div>
      </main>
    </div>
  );
}
