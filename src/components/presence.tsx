"use client";

import { Briefcase, Palmtree } from "lucide-react";
import { useApp } from "@/lib/store";
import { findAbsence, absenceShort } from "@/lib/absence";
import { PRESENCE_DOT, PRESENCE_LABEL, toPresence, type PresenceInfo } from "@/lib/presence";
import { cn } from "@/lib/utils";
import type { Schedule } from "@/types";

/** 이 사람의 상태: 휴가·출장 > 직접 설정 > 자동. 나 자신은 내 설정 기준 */
export function usePresenceOf(staffId?: string): PresenceInfo & { absence?: Schedule } {
  const me = useApp((s) => s.currentUserId);
  const myStatus = useApp((s) => s.myStatus);
  const presence = useApp((s) => s.presence);
  const official = useApp((s) => s.officialSchedules);
  if (!staffId) return { presence: "offline" };
  const absence = findAbsence(official, staffId);
  const base = staffId === me ? toPresence(myStatus, true) : (presence[staffId] ?? { presence: "offline" });
  return { ...base, absence };
}

/** 아바타 오른쪽 아래 상태 점 (휴가·출장이면 아이콘) */
export function PresenceDot({ staffId, ring = "ring-white", className }: { staffId: string; ring?: string; className?: string }) {
  const p = usePresenceOf(staffId);
  if (p.absence) {
    const Icon = p.absence.type === "휴가" ? Palmtree : Briefcase;
    return (
      <span className={cn("absolute -right-1 -bottom-1 flex h-4 w-4 items-center justify-center rounded-full bg-white ring-2", ring, className)} title={absenceShort(p.absence)}>
        <Icon size={10} className={p.absence.type === "휴가" ? "text-rose-500" : "text-sky-600"} />
      </span>
    );
  }
  return <span className={cn("absolute -right-0.5 -bottom-0.5 h-3 w-3 rounded-full ring-2", PRESENCE_DOT[p.presence], ring, className)} title={PRESENCE_LABEL[p.presence]} />;
}

/** "온라인 · 상태 메시지" 같은 짧은 문구 */
export function PresenceText({ staffId, className }: { staffId: string; className?: string }) {
  const p = usePresenceOf(staffId);
  if (p.absence) return null;
  const color = { online: "text-emerald-600", away: "text-amber-600", meeting: "text-orange-600", dnd: "text-rose-600", offline: "text-slate-400" }[p.presence];
  return (
    <span className={cn("text-[11px]", color, className)}>
      {PRESENCE_LABEL[p.presence]}
      {p.message && p.presence !== "offline" && <span className="text-slate-500"> · {p.message}</span>}
    </span>
  );
}
