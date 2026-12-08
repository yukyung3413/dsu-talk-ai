"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { CalendarCheck, CalendarPlus, X } from "lucide-react";
import { useApp } from "@/lib/store";
import { detectTripMention } from "@/lib/tripMention";
import { uid } from "@/lib/utils";
import type { Message } from "@/types";

/**
 * 내가 보낸 메시지에 "12/27 일산 출장" 같은 일정 언급이 있으면, 내 화면에만 일정표 추가를 제안
 * - 규칙으로 찾음 (AI 호출 없음 → 토큰 0)
 * - 자동 등록하지 않음: 본인이 [추가]를 눌러야 '대화추출(미확정)' 일정으로 올라감
 * - 나중에 공식 출장 신청(그룹웨어 연동)이 들어오면 같은 기간의 미확정 일정은 자동으로 가려짐
 */

const DISMISS_KEY = "dsu-trip-suggest-dismissed";
const readDismissed = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(DISMISS_KEY) ?? "[]");
  } catch {
    return [];
  }
};

const WD = "일월화수목금토";
const label = (d: string) => {
  const [, m, day] = d.split("-").map(Number);
  return `${m}/${day}(${WD[new Date(`${d}T00:00:00`).getDay()]})`;
};

export function TripSuggest({ message, me }: { message: Message; me: string }) {
  const { schedules, officialSchedules, addSchedules } = useApp();
  const [dismissed, setDismissed] = useState(false);
  const [busy, setBusy] = useState(false);

  const trip = useMemo(() => {
    if (message.senderId !== me || message.deletedAt || message.system || !message.content) return null;
    const t = detectTripMention(message.content, new Date(message.createdAt));
    if (!t) return null;
    const today = new Date();
    const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    return t.end >= todayStr ? t : null; // 이미 지난 일정은 제안하지 않음
  }, [message, me]);

  if (!trip || dismissed) return null;
  if (typeof window !== "undefined" && readDismissed().includes(message.id)) return null;

  const what = `${trip.location ? `${trip.location} ` : ""}${trip.type}`;
  const period = trip.start === trip.end ? label(trip.start) : `${label(trip.start)}~${label(trip.end)}`;
  const added = [...schedules, ...officialSchedules].some((s) => s.staffId === me && s.type === trip.type && s.start <= trip.start && s.end >= trip.start);

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, JSON.stringify([...readDismissed(), message.id].slice(-200)));
    } catch {}
    setDismissed(true);
  };

  return (
    <div className="mt-1 flex justify-end">
      {added ? (
        <Link href="/schedule" className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-[11.5px] text-emerald-700 hover:underline">
          <CalendarCheck size={13} /> {period} {what} · 일정표에 있어요
        </Link>
      ) : (
        <div className="inline-flex items-center gap-2 rounded-full border border-brand-200 bg-brand-50 py-1 pl-3 pr-1 text-[11.5px] text-brand-700">
          <CalendarPlus size={13} />
          <span>
            <b>{period} {what}</b>을(를) 일정표에 추가할까요?
          </span>
          <button
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await addSchedules([
                { id: uid("sc"), staffId: me, type: trip.type, title: `${what} (대화에서 등록)`, start: trip.start, end: trip.end, source: "대화추출", location: trip.location },
              ]);
              setBusy(false);
            }}
            className="rounded-full bg-brand-600 px-2.5 py-0.5 font-medium text-white hover:bg-brand-700 disabled:opacity-50"
          >
            추가
          </button>
          <button onClick={dismiss} aria-label="제안 닫기" className="rounded-full p-0.5 text-brand-400 hover:bg-brand-100 hover:text-brand-700">
            <X size={13} />
          </button>
        </div>
      )}
    </div>
  );
}
