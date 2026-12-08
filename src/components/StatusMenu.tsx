"use client";

import { useState } from "react";
import { Check, EyeOff } from "lucide-react";
import { useApp } from "@/lib/store";
import { cn, formatTime } from "@/lib/utils";
import { isStatusActive } from "@/lib/notify";
import type { MyStatus, StatusMode } from "@/types";

const MODES: { mode: StatusMode; label: string; hint: string; dot?: string }[] = [
  { mode: "auto", label: "자동", hint: "온라인 · 10분 활동 없으면 자리비움", dot: "bg-emerald-500" },
  { mode: "meeting", label: "회의중", hint: "알림은 그대로 받음", dot: "bg-orange-500" },
  { mode: "dnd", label: "방해금지", hint: "허용한 사람의 중요 메시지만 알림", dot: "bg-rose-500" },
  { mode: "hidden", label: "접속 상태 숨기기", hint: "다른 사람에게 오프라인으로 보임" },
];

const DURATIONS: { label: string; minutes: number | null }[] = [
  { label: "30분", minutes: 30 },
  { label: "1시간", minutes: 60 },
  { label: "오늘 하루", minutes: -1 },
  { label: "직접 해제", minutes: null },
];

function untilFrom(minutes: number | null) {
  if (minutes === null) return undefined;
  const now = new Date();
  if (minutes === -1) return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59).toISOString();
  return new Date(now.getTime() + minutes * 60000).toISOString();
}

/** 내 상태 설정 — 사이드바 아래 내 프로필을 누르면 열림 */
export function StatusMenu({ onClose }: { onClose: () => void }) {
  const myStatus = useApp((s) => s.myStatus);
  const setMyStatus = useApp((s) => s.setMyStatus);
  const active = isStatusActive(myStatus) ? myStatus.mode : "auto";
  const [mode, setMode] = useState<StatusMode>(active);
  const [duration, setDuration] = useState<number | null>(60);
  const [message, setMessage] = useState(myStatus.message ?? "");

  const apply = () => {
    const next: MyStatus = mode === "auto" ? { mode: "auto", message: message.trim() || undefined } : { mode, until: untilFrom(duration), message: message.trim() || undefined };
    setMyStatus(next);
    onClose();
  };

  return (
    <div className="animate-fade-up absolute bottom-2 left-[84px] z-50 w-72 rounded-2xl border border-slate-200 bg-white p-3 text-slate-800 shadow-xl" onMouseDown={(e) => e.stopPropagation()}>
      <div className="mb-2 px-1 text-sm font-semibold">내 상태</div>
      <ul className="space-y-0.5">
        {MODES.map((m) => (
          <li key={m.mode}>
            <button onClick={() => setMode(m.mode)} className={cn("flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left", mode === m.mode ? "bg-brand-50" : "hover:bg-slate-50")}>
              {m.dot ? <span className={cn("h-2.5 w-2.5 rounded-full", m.dot)} /> : <EyeOff size={12} className="text-slate-500" />}
              <span className="flex-1">
                <span className="text-[13px] font-medium">{m.label}</span>
                <span className="block text-[11px] text-slate-500">{m.hint}</span>
              </span>
              {mode === m.mode && <Check size={14} className="text-brand-600" />}
            </button>
          </li>
        ))}
      </ul>

      {mode !== "auto" && (
        <div className="mt-2 border-t border-slate-100 px-1 pt-2">
          <div className="mb-1.5 text-[11px] text-slate-500">유지 시간 (지나면 자동으로 돌아와요)</div>
          <div className="flex flex-wrap gap-1">
            {DURATIONS.map((d) => (
              <button key={d.label} onClick={() => setDuration(d.minutes)} className={cn("rounded-full px-2.5 py-1 text-xs", duration === d.minutes ? "bg-brand-900 text-white" : "border border-slate-200 text-slate-600")}>
                {d.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="mt-2 border-t border-slate-100 px-1 pt-2">
        <div className="mb-1 text-[11px] text-slate-500">상태 메시지</div>
        <input value={message} onChange={(e) => setMessage(e.target.value)} maxLength={30} placeholder="예) 오후 3시까지 회의" className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-[13px] outline-none focus:border-brand-500" />
      </div>

      {isStatusActive(myStatus) && myStatus.until && <div className="mt-2 px-1 text-[11px] text-slate-400">현재 설정은 {formatTime(myStatus.until)}에 자동 해제돼요</div>}

      <div className="mt-3 flex justify-end gap-1.5">
        <button onClick={onClose} className="rounded-lg px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-100">
          취소
        </button>
        <button onClick={apply} className="rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-700">
          적용
        </button>
      </div>
    </div>
  );
}
