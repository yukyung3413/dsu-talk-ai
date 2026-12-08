"use client";

import { BellOff, Briefcase, Palmtree } from "lucide-react";
import { useApp } from "@/lib/store";
import { getStaff } from "@/lib/directory";
import { findAbsence, periodLabel, proxyOf } from "@/lib/absence";
import { cn } from "@/lib/utils";

/**
 * 메시지를 받을 사람이 부재·방해금지 중일 때 입력창 위에 뜨는 안내 (안내만 하고 연락을 유도하지 않음)
 *  - 휴가: 기간과 휴가형태. 업무대행자는 본인이 "표시"를 고른 경우에만 이름만 표시
 *  - 출장: 기간과 장소 (출장 신청서에는 업무대행자 항목이 없음)
 *  - 휴가·출장 중에는 알림이 가지 않고 복귀 후 모아서 전달된다는 점을 알려 줌
 *  - 방해금지: 중요 표시를 해야 알림이 간다는 점을 알려 줌
 */
export function AbsenceBanner({ staffIds }: { staffIds: string[] }) {
  const { officialSchedules, currentUserId, presence } = useApp();
  const others = staffIds.filter((id) => id !== currentUserId);

  const away = others.map((id) => ({ person: getStaff(id)!, absence: findAbsence(officialSchedules, id) })).filter((x) => x.person && x.absence);
  const dnd = others.filter((id) => !away.some((a) => a.person.id === id) && presence[id]?.presence === "dnd").map((id) => getStaff(id)!);

  if (!away.length && !dnd.length) return null;

  return (
    <div className="mb-2 space-y-1.5">
      {away.map(({ person, absence }) => {
        const a = absence!;
        const isLeave = a.source === "휴가등록";
        const proxy = proxyOf(a);
        return (
          <div key={person.id} className={cn("animate-fade-up flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-[13px] leading-relaxed", isLeave ? "border-rose-200 bg-rose-50" : "border-sky-200 bg-sky-50")}>
            {isLeave ? <Palmtree size={16} className="mt-0.5 shrink-0 text-rose-500" /> : <Briefcase size={16} className="mt-0.5 shrink-0 text-sky-600" />}
            <div className="text-slate-700">
              <b>{person.name}</b>님은 {periodLabel(a)} <b>{isLeave ? a.leaveKind ?? "휴가" : a.type}</b> 중이에요{!isLeave && a.location ? ` (${a.location})` : ""}.
              {a.status === "결재중" && <span className="ml-1 rounded bg-amber-100 px-1 text-[11px] text-amber-700">결재중</span>}
              {proxy && <> 업무대행: {proxy.name} {proxy.position}.</>} 메시지는 보내지되 알림은 복귀 후 모아서 전달돼요.
            </div>
          </div>
        );
      })}
      {dnd.map((p) => (
        <div key={p.id} className="animate-fade-up flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[13px] leading-relaxed text-amber-800">
          <BellOff size={16} className="mt-0.5 shrink-0" />
          <div>
            <b>{p.name}</b>님은 방해금지 중이라 알림이 가지 않아요{presence[p.id]?.message ? ` (${presence[p.id]?.message})` : ""}. 급한 내용이면 <b>중요</b> 표시를 하세요.
          </div>
        </div>
      ))}
    </div>
  );
}
