"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Mail, MessageCircle, Phone, Search } from "lucide-react";
import { departments, staff } from "@/data/mock";
import { deptName, searchStaff } from "@/lib/directory";
import { useApp } from "@/lib/store";
import { cn } from "@/lib/utils";
import { absenceShort, findAbsence, proxyOf } from "@/lib/absence";
import type { Schedule } from "@/types";
import { Avatar, Badge, Button } from "@/components/ui";
import { PresenceDot, PresenceText } from "@/components/presence";
import { toPresence } from "@/lib/presence";

/** 교직원 검색: 연락처 등록 없이 이름·부서로 찾아 바로 대화 */
export default function DirectoryPage() {
  const router = useRouter();
  const { currentUserId, startDm, officialSchedules } = useApp();
  const [q, setQ] = useState("");
  const [dept, setDept] = useState<string | null>(null);

  // 오늘 부재 (학사행정 연동 공식 일정 기준)
  const awayMap = useMemo(() => {
    const map = new Map<string, Schedule>();
    staff.forEach((s) => {
      const a = findAbsence(officialSchedules, s.id);
      if (a) map.set(s.id, a);
    });
    return map;
  }, [officialSchedules]);

  const { presence, myStatus } = useApp();
  // 접속 중인 사람을 위로 (나 → 온라인 → 회의중·방해금지 → 자리비움 → 오프라인)
  const rank = { online: 0, meeting: 1, dnd: 1, away: 2, offline: 3 } as const;
  const list = searchStaff(q)
    .filter((s) => !dept || s.departmentId === dept)
    .sort((a, b) => {
      const pa = a.id === currentUserId ? -1 : rank[(a.id === currentUserId ? toPresence(myStatus, true) : presence[a.id] ?? { presence: "offline" as const }).presence];
      const pb = b.id === currentUserId ? -1 : rank[(presence[b.id] ?? { presence: "offline" as const }).presence];
      return pa - pb;
    });

  return (
    <div className="scroll-thin flex-1 overflow-y-auto bg-white">
      <div className="mx-auto max-w-4xl px-6 py-8">
        <h1 className="text-xl font-bold">교직원 찾기</h1>
        <p className="mt-1 text-sm text-slate-500">연락처를 저장하지 않아도 이름이나 부서로 검색해 바로 대화할 수 있어요.</p>

        <label className="mt-5 flex items-center gap-2 rounded-2xl border border-slate-200 px-4 py-3 focus-within:border-brand-500">
          <Search size={18} className="text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="예) 김민준, 기획처, 팀장" className="flex-1 text-[15px] outline-none" autoFocus />
        </label>

        <div className="mt-3 flex flex-wrap gap-1.5">
          <button onClick={() => setDept(null)} className={cn("rounded-full px-3 py-1 text-xs font-medium", !dept ? "bg-brand-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200")}>
            전체 {staff.length}
          </button>
          {departments.map((d) => (
            <button key={d.id} onClick={() => setDept(d.id)} className={cn("rounded-full px-3 py-1 text-xs font-medium", dept === d.id ? "bg-brand-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200")}>
              {d.name} {staff.filter((s) => s.departmentId === d.id).length}
            </button>
          ))}
        </div>

        <ul className="mt-5 grid gap-3 sm:grid-cols-2">
          {list.map((s) => {
            const away = awayMap.get(s.id);
            const isMe = s.id === currentUserId;
            return (
              <li key={s.id} className="flex items-center gap-3 rounded-2xl border border-slate-200 p-4">
                <div className="relative">
                  <Avatar staff={s} size={48} />
                  <PresenceDot staffId={s.id} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold">{s.name}</span>
                    <span className="text-sm text-slate-500">{s.position}</span>
                    {isMe && <Badge tone="brand">나</Badge>}
                  </div>
                  {away && (
                    <div className="mt-1 flex flex-wrap items-center gap-1">
                      <Badge tone={away.type === "휴가" ? "rose" : "brand"}>
                        {absenceShort(away)}
                        {away.status === "결재중" && " (결재중)"}
                      </Badge>
                      {proxyOf(away) && <Badge>업무대행 {proxyOf(away)!.name}</Badge>}
                    </div>
                  )}
                  <div className="text-sm text-slate-500">{deptName(s.departmentId)}</div>
                  <PresenceText staffId={s.id} />
                  <div className="mt-1 flex gap-3 text-xs text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      <Phone size={11} /> {s.extension}
                    </span>
                    <span className="inline-flex items-center gap-1 truncate">
                      <Mail size={11} /> {s.email}
                    </span>
                  </div>
                </div>
                {!isMe && (
                  <Button variant="outline" onClick={async () => router.push(`/chats/${await startDm(s.id)}`)}>
                    <MessageCircle size={15} /> 대화
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
        {!list.length && <p className="py-16 text-center text-sm text-slate-400">검색 결과가 없습니다.</p>}
      </div>
    </div>
  );
}
