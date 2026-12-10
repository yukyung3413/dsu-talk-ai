"use client";

import { X } from "lucide-react";
import { useEffect } from "react";
import { createPortal } from "react-dom";
import type { Staff } from "@/types";
import { cn } from "@/lib/utils";

export function Avatar({ staff, size = 40, className }: { staff?: Staff; size?: number; className?: string }) {
  const name = staff?.name ?? "?";
  return (
    <div
      className={cn("flex shrink-0 items-center justify-center rounded-2xl font-semibold text-white select-none", className)}
      style={{ width: size, height: size, background: staff?.color ?? "#94a3b8", fontSize: size * 0.36 }}
      aria-hidden
    >
      {name.slice(-2)}
    </div>
  );
}

/** 단체방 아이콘: 멤버 아바타 최대 4개를 겹쳐 표시 */
export function GroupAvatar({ members, size = 40 }: { members: (Staff | undefined)[]; size?: number }) {
  const shown = members.filter(Boolean).slice(0, 4) as Staff[];
  const half = size / 2 - 1;
  return (
    <div className="grid shrink-0 grid-cols-2 gap-0.5 overflow-hidden rounded-2xl bg-slate-200 p-0.5" style={{ width: size, height: size }}>
      {shown.map((s) => (
        <div key={s.id} className="flex items-center justify-center rounded-md text-[9px] font-semibold text-white" style={{ background: s.color, width: half - 1, height: half - 1 }}>
          {s.name.slice(-1)}
        </div>
      ))}
    </div>
  );
}

export function Modal({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; footer?: React.ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open || typeof document === "undefined") return null;
  // body에 바로 그려서, 말풍선·옆 패널 안에서 열어도 화면 전체를 덮는 창으로 보이게 함
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" onMouseDown={onClose}>
      <div className={cn("animate-fade-up flex max-h-[88vh] w-full flex-col rounded-2xl bg-white shadow-xl", wide ? "max-w-xl" : "max-w-md")} onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-label={title}>
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h2 className="text-base font-semibold">{title}</h2>
          <button onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600" aria-label="닫기">
            <X size={18} />
          </button>
        </div>
        <div className="scroll-thin flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-slate-100 px-5 py-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export function Button({ variant = "primary", className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" | "outline" }) {
  return (
    <button
      {...props}
      className={cn(
        "inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-40",
        variant === "primary" && "bg-brand-600 text-white hover:bg-brand-700",
        variant === "outline" && "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
        variant === "ghost" && "text-slate-600 hover:bg-slate-100",
        className,
      )}
    />
  );
}

export function Badge({ children, tone = "slate" }: { children: React.ReactNode; tone?: "slate" | "brand" | "amber" | "green" | "rose" }) {
  const tones = {
    slate: "bg-slate-100 text-slate-600",
    brand: "bg-brand-50 text-brand-700",
    amber: "bg-amber-50 text-amber-700",
    green: "bg-emerald-50 text-emerald-700",
    rose: "bg-rose-50 text-rose-700",
  };
  return <span className={cn("inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium", tones[tone])}>{children}</span>;
}
