"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { X } from "lucide-react";
import { cn } from "@/lib/format";

export function Card({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "rounded-[22px] border border-[#111511]/[0.08] bg-white shadow-[0_10px_32px_rgba(17,21,17,0.04)]",
        className
      )}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#111511]/[0.06] px-6 py-4">
      <div>
        <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-[#111511]">
          {title}
        </h2>
        {subtitle && <p className="text-xs text-[#6B7280] mt-0.5">{subtitle}</p>}
      </div>
      {action && <div>{action}</div>}
    </div>
  );
}

export function Button({
  variant = "primary",
  size = "md",
  className,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "danger" | "ghost";
  size?: "sm" | "md";
}) {
  const variants = {
    primary:
      "bg-[#123530] text-white hover:opacity-90 disabled:opacity-50 shadow-sm",
    secondary:
      "bg-white text-[#111511] border border-[#111511]/12 hover:bg-[#F7FAF5] disabled:opacity-50",
    danger: "bg-rose-600 text-white hover:bg-rose-700 disabled:bg-rose-300",
    ghost: "text-[#434B43] hover:bg-[#111511]/[0.04] hover:text-[#111511]",
  };
  const sizes = {
    sm: "px-3.5 py-1.5 text-xs",
    md: "px-5 py-2.5 text-sm",
  };
  return (
    <button
      className={cn(
        "inline-flex items-center justify-center gap-1.5 rounded-full font-semibold transition-all focus:outline-none focus:ring-2 focus:ring-[#82D736] focus:ring-offset-1 cursor-pointer disabled:cursor-not-allowed",
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    VACANT: "bg-[#E8FBE0] text-[#1D7A22]",
    ACTIVE: "bg-[#E8FBE0] text-[#1D7A22]",
    VERIFIED: "bg-[#E8FBE0] text-[#1D7A22]",
    PAID: "bg-[#E8FBE0] text-[#1D7A22]",
    COMPLETED: "bg-[#E8FBE0] text-[#1D7A22]",
    REFUNDED: "bg-[#E8FBE0] text-[#1D7A22]",
    RESOLVED: "bg-[#E8FBE0] text-[#1D7A22]",

    OCCUPIED: "bg-[#E0F2FE] text-[#075985]",
    CLEANING: "bg-[#E0F2FE] text-[#075985]",

    RESERVED: "bg-[#FEF3C7] text-[#92400E]",
    NOTICE_GIVEN: "bg-[#FEF3C7] text-[#92400E]",
    PARTIALLY_PAID: "bg-[#FEF3C7] text-[#92400E]",
    PENDING: "bg-[#FEF3C7] text-[#92400E]",
    PENDING_APPROVAL: "bg-[#FEF3C7] text-[#92400E]",
    IN_PROGRESS: "bg-[#FEF3C7] text-[#92400E]",
    MEDIUM: "bg-[#FEF3C7] text-[#92400E]",

    MAINTENANCE: "bg-[#FADBD8] text-[#991B1B]",
    ISSUED: "bg-[#FADBD8] text-[#991B1B]",
    OPEN: "bg-[#FADBD8] text-[#991B1B]",
    EMERGENCY: "bg-[#FADBD8] text-[#991B1B]",
    HIGH: "bg-[#FFE4E6] text-[#9F1239]",
    REOPENED: "bg-[#FFE4E6] text-[#9F1239]",
    REVOKED: "bg-[#FADBD8] text-[#991B1B]",

    CHECKED_OUT: "bg-[#27272A] text-white",
    CLOSED: "bg-[#27272A] text-white",
    LOW: "bg-slate-100 text-slate-700",
  };

  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-wide",
        map[status] ?? "bg-slate-100 text-slate-700"
      )}
    >
      {status.replace(/_/g, " ")}
    </span>
  );
}

export function Input({
  label,
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { label?: string }) {
  return (
    <label className="block space-y-1.5">
      {label && <span className="text-xs font-medium text-[#434B43]">{label}</span>}
      <input
        className={cn(
          "w-full rounded-xl border border-[#111511]/12 bg-white px-3.5 py-2.5 text-sm text-[#111511] placeholder:text-[#9CA3AF] focus:border-[#123530] focus:outline-none focus:ring-2 focus:ring-[#82D736]/30",
          className
        )}
        {...props}
      />
    </label>
  );
}

export function Select({
  label,
  className,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement> & { label?: string }) {
  return (
    <label className="block space-y-1.5">
      {label && <span className="text-xs font-medium text-[#434B43]">{label}</span>}
      <select
        className={cn(
          "w-full rounded-xl border border-[#111511]/12 bg-white px-3.5 py-2.5 text-sm text-[#111511] focus:border-[#123530] focus:outline-none focus:ring-2 focus:ring-[#82D736]/30",
          className
        )}
        {...props}
      >
        {children}
      </select>
    </label>
  );
}

const EASE_OUT_EXPO = [0.22, 1, 0.36, 1] as const;

let lastPointerPoint: { x: number; y: number; ts: number } | null = null;
let pointerTrackerAttached = false;

function ensurePointerTracker() {
  if (typeof document === "undefined" || pointerTrackerAttached) return;
  pointerTrackerAttached = true;
  document.addEventListener(
    "pointerdown",
    (e: PointerEvent) => {
      lastPointerPoint = { x: e.clientX, y: e.clientY, ts: Date.now() };
    },
    { capture: true, passive: true }
  );
}

function getOriginOffset(): { x: number; y: number; scale: number } {
  if (typeof window === "undefined") {
    return { x: 0, y: 12, scale: 0.92 };
  }

  const cx = window.innerWidth / 2;
  const cy = window.innerHeight / 2;

  if (lastPointerPoint && Date.now() - lastPointerPoint.ts < 1500) {
    return {
      x: lastPointerPoint.x - cx,
      y: lastPointerPoint.y - cy,
      scale: 0.28,
    };
  }

  const active = document.activeElement as HTMLElement | null;
  if (active && active !== document.body && typeof active.getBoundingClientRect === "function") {
    const rect = active.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      return {
        x: rect.left + rect.width / 2 - cx,
        y: rect.top + rect.height / 2 - cy,
        scale: 0.28,
      };
    }
  }

  return { x: 0, y: 12, scale: 0.92 };
}

export function Modal({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}) {
  const prefersReducedMotion = useReducedMotion();
  const [mounted, setMounted] = useState(false);
  const originRef = useRef<{ x: number; y: number; scale: number }>({
    x: 0,
    y: 12,
    scale: 0.92,
  });
  const wasOpenRef = useRef(false);

  if (open && !wasOpenRef.current) {
    originRef.current = getOriginOffset();
  }
  wasOpenRef.current = open;

  useEffect(() => {
    ensurePointerTracker();
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;

    const html = document.documentElement;
    const body = document.body;
    const prevHtmlOverflow = html.style.overflow;
    const prevBodyOverflow = body.style.overflow;
    const prevBodyPaddingRight = body.style.paddingRight;
    const scrollbarWidth = window.innerWidth - html.clientWidth;

    html.style.overflow = "hidden";
    body.style.overflow = "hidden";
    if (scrollbarWidth > 0) {
      body.style.paddingRight = `${scrollbarWidth}px`;
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      html.style.overflow = prevHtmlOverflow;
      body.style.overflow = prevBodyOverflow;
      body.style.paddingRight = prevBodyPaddingRight;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onClose]);

  const origin = originRef.current;

  const modalContent = (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center p-4 overscroll-contain"
          role="presentation"
        >
          {/* Backdrop */}
          <motion.div
            aria-hidden="true"
            initial={prefersReducedMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={prefersReducedMotion ? undefined : { opacity: 0 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            onClick={onClose}
            className="fixed inset-0 bg-black/45 touch-none"
          />

          {/* Dialog Panel */}
          <motion.div
            role="dialog"
            aria-modal="true"
            initial={
              prefersReducedMotion
                ? false
                : { opacity: 0, scale: origin.scale, x: origin.x, y: origin.y }
            }
            animate={{ opacity: 1, scale: 1, x: 0, y: 0 }}
            exit={
              prefersReducedMotion
                ? undefined
                : { opacity: 0, scale: origin.scale, x: origin.x, y: origin.y }
            }
            transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
            style={{ willChange: "transform, opacity" }}
            className="relative z-10 w-full max-w-lg rounded-[28px] bg-white p-0 text-[#111511] shadow-2xl overflow-hidden"
          >
            <div className="max-h-[90svh] overflow-y-auto">
              <div className="flex items-center justify-between border-b border-[#111511]/[0.06] px-6 py-4">
                <h3 className="text-base font-semibold tracking-[-0.01em] text-[#111511]">
                  {title}
                </h3>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close modal"
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border-[1.5px] border-[#111511] text-[#111511] transition-colors hover:bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#82D736]"
                >
                  <X className="h-4 w-4 stroke-[2.2]" aria-hidden="true" />
                </button>
              </div>
              <div className="p-6">{children}</div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );

  if (!mounted) return null;
  return createPortal(modalContent, document.body);
}

export function EmptyState({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-[20px] border border-dashed border-[#111511]/15 bg-[#F9FBF8] px-6 py-10 text-center">
      <p className="text-sm font-semibold text-[#111511]">{title}</p>
      <p className="mt-1 text-xs text-[#6B7280] max-w-sm">{description}</p>
    </div>
  );
}

export function paginate<T>(items: T[], page: number, pageSize: number): T[] {
  const start = (page - 1) * pageSize;
  return items.slice(start, start + pageSize);
}

export function Pagination({
  page,
  pageSize,
  total,
  onPageChange,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (nextPage: number) => void;
}) {
  if (total === 0) return null;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * pageSize + 1;
  const end = Math.min(total, safePage * pageSize);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#111511]/[0.06] px-5 py-3.5 text-xs text-[#6B7280]">
      <span>
        Showing <strong className="text-[#111511]">{start}</strong>–
        <strong className="text-[#111511]">{end}</strong> of{" "}
        <strong className="text-[#111511]">{total}</strong>
      </span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={safePage <= 1}
          onClick={() => onPageChange(safePage - 1)}
          className="rounded-full border border-[#111511]/12 bg-white px-3 py-1 font-semibold text-[#111511] hover:bg-[#F7FAF5] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed transition-colors"
        >
          Prev
        </button>
        <span className="px-2.5 font-medium text-[#111511]">
          Page {safePage} / {totalPages}
        </span>
        <button
          type="button"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(safePage + 1)}
          className="rounded-full border border-[#111511]/12 bg-white px-3 py-1 font-semibold text-[#111511] hover:bg-[#F7FAF5] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed transition-colors"
        >
          Next
        </button>
      </div>
    </div>
  );
}
