"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, BellOff, FileText, Palmtree, UserCheck, X } from "lucide-react";
import { useApp } from "@/lib/store";
import { formatListTime } from "@/lib/utils";
import { cn } from "@/lib/utils";

/** 알림함 (업무대행자 안내, 인수인계 도착, 휴가 중 모아 둔 메시지) */
export function NotificationsPanel({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const me = useApp((s) => s.currentUserId);
  const list = useApp((s) => s.notifications).filter((n) => n.toId === me);
  const markAll = useApp((s) => s.markNotificationsRead);

  return (
    <div className="animate-fade-up absolute bottom-2 left-[84px] z-50 w-80 rounded-2xl border border-slate-200 bg-white text-slate-800 shadow-xl" onMouseDown={(e) => e.stopPropagation()}>
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5">
        <span className="text-sm font-semibold">알림</span>
        <div className="flex items-center gap-1">
          <button onClick={markAll} className="rounded-md px-2 py-1 text-[11px] text-slate-500 hover:bg-slate-100">
            모두 읽음
          </button>
          <Link href="/settings" onClick={onClose} className="rounded-md px-2 py-1 text-[11px] text-slate-500 hover:bg-slate-100">
            알림 설정
          </Link>
        </div>
      </div>
      <ul className="scroll-thin max-h-96 overflow-y-auto py-1">
        {list.map((n) => {
          const Icon = n.held ? Palmtree : n.kind === "proxy" ? UserCheck : n.kind === "handover" ? FileText : AlertCircle;
          return (
            <li key={n.id}>
              <button
                onClick={() => {
                  onClose();
                  if (n.link) router.push(n.link);
                }}
                className={cn("flex w-full gap-2.5 px-4 py-2.5 text-left hover:bg-slate-50", !n.read && "bg-brand-50/40")}
              >
                <Icon size={16} className={cn("mt-0.5 shrink-0", n.held ? "text-rose-500" : "text-brand-600")} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-medium">
                    {n.title}
                    {n.held && <span className="ml-1 rounded bg-rose-50 px-1 text-[10px] text-rose-600">휴가 중 도착</span>}
                  </span>
                  <span className="line-clamp-2 block text-xs text-slate-500">{n.body}</span>
                  <span className="text-[10px] text-slate-400">{formatListTime(n.createdAt)}</span>
                </span>
              </button>
            </li>
          );
        })}
        {!list.length && (
          <li className="flex flex-col items-center gap-2 px-4 py-10 text-center text-xs text-slate-400">
            <BellOff size={20} />
            새 알림이 없어요
          </li>
        )}
      </ul>
    </div>
  );
}

/** 화면 오른쪽 위에 잠깐 뜨는 알림 */
export function Toasts() {
  const router = useRouter();
  const toasts = useApp((s) => s.toasts);
  const dismiss = useApp((s) => s.dismissToast);
  if (!toasts.length) return null;
  return (
    <div className="fixed top-4 right-4 z-[60] flex w-80 flex-col gap-2">
      {toasts.map((t) => (
        <div key={t.id} className={cn("animate-fade-up flex gap-2.5 rounded-xl border bg-white px-3.5 py-3 shadow-lg", t.important ? "border-rose-300" : "border-slate-200")}>
          <button
            className="min-w-0 flex-1 text-left"
            onClick={() => {
              dismiss(t.id);
              if (t.link) router.push(t.link);
            }}
          >
            <div className="flex items-center gap-1.5 text-[13px] font-semibold">
              {t.important && <AlertCircle size={14} className="text-rose-500" />}
              {t.important ? `${t.title}님이 중요로 보냄` : t.title}
            </div>
            {t.reason && <div className="text-xs text-rose-600">사유: {t.reason}</div>}
            <div className="line-clamp-2 text-xs text-slate-600">{t.body}</div>
          </button>
          <button onClick={() => dismiss(t.id)} className="self-start text-slate-400 hover:text-slate-600" aria-label="닫기">
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
