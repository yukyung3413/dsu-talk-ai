"use client";

import { useMemo, useState } from "react";
import { Briefcase, ChevronLeft, ChevronRight, EyeOff, FileText, FileUp, MapPin, MessageSquare, Palmtree, Paperclip, Plus, RefreshCw, Trash2, UserCheck } from "lucide-react";
import { LeaveFormModal, TripUploadModal } from "@/components/ScheduleForms";
import { departments } from "@/data/mock";
import { deptName, getStaff } from "@/lib/directory";
import { useApp } from "@/lib/store";
import { useMe, useSchedules } from "@/lib/hooks";
import { periodLabel, proxyOf } from "@/lib/absence";
import { cn, formatTime, ymd } from "@/lib/utils";
import { holidayName, isWorkday } from "@/lib/holidays";
import { askConfirm } from "@/components/ConfirmHost";
import { Avatar, Badge, Button } from "@/components/ui";
import type { Schedule, ScheduleSource, ScheduleType } from "@/types";

const TYPE_STYLE: Record<ScheduleType, string> = {
  휴가: "bg-rose-100 text-rose-700",
  출장: "bg-sky-100 text-sky-700",
  교육: "bg-violet-100 text-violet-700",
  외근: "bg-amber-100 text-amber-700",
};
const TYPES: ScheduleType[] = ["휴가", "출장", "교육", "외근"];
const SOURCES: { key: ScheduleSource; label: string; icon: typeof Palmtree }[] = [
  { key: "휴가등록", label: "휴가등록", icon: Palmtree },
  { key: "출장신청", label: "출장신청서", icon: Briefcase },
  { key: "대화추출", label: "대화추출(미확정)", icon: MessageSquare },
];

/** 출장·휴가 공유 캘린더 — 학사행정 휴가등록 + 출장신청서(공식) + 메신저 대화추출(미확정) */
export default function SchedulePage() {
  const schedules = useSchedules();
  const { lastSyncedAt, syncOfficial } = useApp();
  const now = new Date();
  const [cursor, setCursor] = useState(new Date(now.getFullYear(), now.getMonth(), 1));
  const [selected, setSelected] = useState(ymd(now));
  const me = useMe();
  // 처음엔 내 부서 일정부터 (null = 아직 고르지 않음 → 내 부서)
  const [deptPick, setDept] = useState<string | null>(null);
  const dept = deptPick ?? me?.departmentId ?? "";
  const [types, setTypes] = useState<ScheduleType[]>(TYPES);
  const [sources, setSources] = useState<ScheduleSource[]>(["휴가등록", "출장신청", "대화추출"]);
  const [syncing, setSyncing] = useState(false);
  const [form, setForm] = useState<null | "leave" | "trip">(null);
  const { pushToast } = useApp();

  // 등록하면 그 날짜로 이동해서 새 일정을 바로 보여줌
  const jumpTo = (date: string, what: string) => {
    setForm(null);
    const d = new Date(date);
    setCursor(new Date(d.getFullYear(), d.getMonth(), 1));
    setSelected(date);
    pushToast({ title: `${what}을 일정에 등록했어요`, body: `${Number(date.slice(5, 7))}월 ${Number(date.slice(8, 10))}일에 표시돼요.` });
  };

  const filtered = useMemo(
    () =>
      schedules
        .filter((s) => types.includes(s.type) && sources.includes(s.source))
        .filter((s) => !dept || getStaff(s.staffId)?.departmentId === dept)
        .sort((a, b) => (a.source === "대화추출" ? 1 : 0) - (b.source === "대화추출" ? 1 : 0)),
    [schedules, types, sources, dept],
  );

  const cells = useMemo(() => {
    const offset = (cursor.getDay() + 6) % 7;
    return Array.from({ length: 42 }, (_, i) => new Date(cursor.getFullYear(), cursor.getMonth(), 1 - offset + i));
  }, [cursor]);

  // 휴가는 근무일에만 표시 (기간 중 주말·공휴일은 빼고 보여 줌)
  const on = (day: string) => filtered.filter((s) => s.start <= day && s.end >= day && (s.type !== "휴가" || isWorkday(day)));
  const dayItems = on(selected);
  const today = ymd(now);

  const sync = () => {
    setSyncing(true);
    setTimeout(() => {
      syncOfficial();
      setSyncing(false);
    }, 600);
  };

  return (
    <div className="scroll-thin flex-1 overflow-y-auto bg-white">
      <div className="mx-auto max-w-6xl px-6 py-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold">출장·휴가 일정</h1>
            <p className="mt-1 text-sm text-slate-500">학사행정 휴가등록과 출장신청서 일정을 연동해 보여주고, 메신저 대화에서 언급된 일정은 미확정으로 함께 표시합니다.</p>
          </div>
          <div className="flex items-center gap-2">
            <Button onClick={() => setForm("leave")}>
              <Plus size={15} /> 휴가 등록
            </Button>
            <Button variant="outline" onClick={() => setForm("trip")}>
              <FileUp size={15} /> 출장 신청서 올리기
            </Button>
          </div>
          <select value={dept} onChange={(e) => setDept(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none">
            {me && <option value={me.departmentId}>내 부서 ({deptName(me.departmentId)})</option>}
            <option value="">전체 부서</option>
            {departments
              .filter((d) => d.id !== me?.departmentId)
              .map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
          </select>
        </div>

        {/* 연동 상태 */}
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-[13px]">
          <span className="flex items-center gap-1.5 font-medium text-slate-700">
            <span className="h-2 w-2 rounded-full bg-emerald-500" /> 학사행정 연동
          </span>
          <span className="text-slate-500">휴가등록 · 출장 신청서</span>
          <Badge tone="amber">프로토타입 · 가상 데이터</Badge>
          <span className="ml-auto text-xs text-slate-400">마지막 동기화 {lastSyncedAt ? formatTime(lastSyncedAt) : "-"}</span>
          <button onClick={sync} disabled={syncing} className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100">
            <RefreshCw size={12} className={cn(syncing && "animate-spin")} /> {syncing ? "동기화 중" : "동기화"}
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-1.5">
          {SOURCES.map(({ key, label, icon: Icon }) => {
            const active = sources.includes(key);
            return (
              <button
                key={key}
                onClick={() => setSources((xs) => (active ? xs.filter((x) => x !== key) : [...xs, key]))}
                className={cn("flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium", active ? "border-slate-700 bg-slate-800 text-white" : "border-slate-200 text-slate-400")}
              >
                <Icon size={12} /> {label}
              </button>
            );
          })}
          <span className="mx-1 h-4 w-px bg-slate-200" />
          {TYPES.map((t) => {
            const active = types.includes(t);
            return (
              <button key={t} onClick={() => setTypes((ts) => (active ? ts.filter((x) => x !== t) : [...ts, t]))} className={cn("rounded-full px-3 py-1 text-xs font-medium transition", active ? TYPE_STYLE[t] : "bg-slate-100 text-slate-400 line-through")}>
                {t}
              </button>
            );
          })}
        </div>

        <div className="mt-5 grid gap-6 lg:grid-cols-[1fr_340px]">
          {/* 달력 */}
          <div className="rounded-2xl border border-slate-200 p-4">
            <div className="mb-3 flex items-center justify-between">
              <button onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))} className="rounded-lg p-1.5 hover:bg-slate-100">
                <ChevronLeft size={18} />
              </button>
              <h2 className="font-semibold">
                {cursor.getFullYear()}년 {cursor.getMonth() + 1}월
              </h2>
              <button onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))} className="rounded-lg p-1.5 hover:bg-slate-100">
                <ChevronRight size={18} />
              </button>
            </div>
            <div className="grid grid-cols-7 text-center text-xs font-medium text-slate-400">
              {["월", "화", "수", "목", "금", "토", "일"].map((d, i) => (
                <div key={d} className={cn("py-1", i === 5 && "text-sky-500", i === 6 && "text-rose-500")}>
                  {d}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {cells.map((d) => {
                const key = ymd(d);
                const items = on(key);
                const inMonth = d.getMonth() === cursor.getMonth();
                return (
                  <button
                    key={key}
                    onClick={() => setSelected(key)}
                    className={cn("flex min-h-[84px] flex-col items-stretch rounded-xl border p-1.5 text-left transition", selected === key ? "border-brand-500 bg-brand-50/50" : "border-transparent hover:bg-slate-50", !inMonth && "opacity-40")}
                  >
                    <span className="mb-1 flex items-center gap-1">
                      <span className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs", key === today ? "bg-brand-600 font-bold text-white" : holidayName(key) || d.getDay() === 0 ? "text-rose-500" : d.getDay() === 6 ? "text-sky-500" : "text-slate-600")}>{d.getDate()}</span>
                      {holidayName(key) && <span className="truncate text-[9.5px] text-rose-500">{holidayName(key)}</span>}
                    </span>
                    {items.slice(0, 2).map((s) => (
                      <span
                        key={s.id}
                        className={cn(
                          "mb-0.5 truncate rounded px-1 text-[10px] font-medium",
                          TYPE_STYLE[s.type],
                          (s.source === "대화추출" || s.status === "결재중") && "border border-dashed border-current bg-transparent",
                        )}
                      >
                        {getStaff(s.staffId)?.name} {s.source === "휴가등록" ? s.leaveKind : s.type}
                      </span>
                    ))}
                    {items.length > 2 && <span className="text-[10px] text-slate-400">+{items.length - 2}</span>}
                  </button>
                );
              })}
            </div>
            <p className="mt-3 text-[11px] text-slate-400">점선 표시 = 결재중이거나 대화에서 추출한 미확정 일정</p>
          </div>

          {/* 선택한 날짜 상세 */}
          <div>
            <h3 className="mb-3 font-semibold">
              {Number(selected.slice(5, 7))}월 {Number(selected.slice(8, 10))}일 부재 현황 <span className="text-slate-400">{dayItems.length}</span>
            </h3>
            <ul className="space-y-2">
              {dayItems.map((s) => (
                <ScheduleCard key={s.id} s={s} />
              ))}
              {!dayItems.length && <li className="rounded-xl bg-slate-50 py-10 text-center text-sm text-slate-400">등록된 부재 일정이 없습니다.</li>}
            </ul>
          </div>
        </div>
      </div>
      <LeaveFormModal open={form === "leave"} onClose={() => setForm(null)} onDone={(d) => jumpTo(d, "휴가")} />
      <TripUploadModal open={form === "trip"} onClose={() => setForm(null)} onDone={(d) => jumpTo(d, "출장")} />
    </div>
  );
}

function ScheduleCard({ s }: { s: Schedule }) {
  const me = useApp((st) => st.currentUserId);
  const cancel = useApp((st) => st.cancelSchedule);
  const p = getStaff(s.staffId)!;
  const mine = s.staffId === me;
  // 업무대행자: 다른 사람에게는 본인이 공개한 경우만, 본인에게는 항상 (공개 여부 표시)
  const proxy = mine && s.proxyStaffId ? getStaff(s.proxyStaffId) : proxyOf(s);
  // 앱에서 올린 결재중 출장 → 결재 끝난 신청서를 다시 올려 승인으로 갱신
  const canApprove = mine && s.registeredInApp && s.source === "출장신청" && s.status === "결재중";
  const [approveOpen, setApproveOpen] = useState(false);

  return (
    <li className={cn("rounded-xl border p-3", s.source === "대화추출" ? "border-dashed border-slate-300" : "border-slate-200")}>
      <div className="flex gap-3">
        <Avatar staff={p} size={36} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5 text-sm">
            <span className="font-semibold">{p.name}</span>
            <span className={cn("rounded px-1.5 text-[11px] font-medium", TYPE_STYLE[s.type])}>{s.source === "휴가등록" ? s.leaveKind : s.type}</span>
            {s.status === "결재중" && <Badge tone="amber">결재중</Badge>}
            {s.source === "대화추출" && <Badge>미확정</Badge>}
            {s.registeredInApp && <Badge tone="brand">앱에서 등록</Badge>}
          </div>
          <div className="text-xs text-slate-500">
            {deptName(p.departmentId)} · {periodLabel(s)}
            {s.days ? ` (${s.days}일)` : ""}
          </div>
        </div>
      </div>

      <dl className="mt-2.5 space-y-1 border-t border-slate-100 pt-2.5 text-[12.5px] text-slate-600">
        {s.source === "휴가등록" && (
          <>
            {proxy && (
              <Row icon={UserCheck} label="업무대행자">
                {proxy.name} {proxy.position}
                {mine && <span className="ml-1 text-[11px] text-slate-400">({s.showProxy ? "부재 안내에 표시" : "나만 보임"})</span>}
              </Row>
            )}
            <Row icon={EyeOff} label="사유">
              {mine ? s.reason : <span className="text-slate-400">본인만 볼 수 있습니다</span>}
            </Row>
          </>
        )}
        {s.source === "출장신청" && (
          <>
            {s.location && (
              <Row icon={MapPin} label="장소">
                {s.location}
              </Row>
            )}
            {s.purpose && (
              <Row icon={Briefcase} label="목적">
                {s.purpose}
              </Row>
            )}
            {s.fileName && (
              <Row icon={Paperclip} label="첨부">
                {s.fileName}
              </Row>
            )}
          </>
        )}
        {s.source === "대화추출" && (
          <Row icon={MessageSquare} label="내용">
            {s.title}
          </Row>
        )}
      </dl>

      <div className="mt-2 flex items-center gap-1 text-[11px] text-slate-400">
        {s.source === "대화추출" ? <MessageSquare size={11} /> : <FileText size={11} />}
        {s.source === "휴가등록" ? (s.registeredInApp ? "휴가 등록 (앱)" : "학사행정 휴가등록") : s.source === "출장신청" ? `출장 신청서 ${s.docNo ?? ""}` : "메신저 대화에서 추출 (공식 일정 아님)"}
        {mine && s.registeredInApp && (
          <button
            onClick={async () => {
              if (await askConfirm({ title: "이 일정을 취소할까요?", body: "일정표에서 지워지고 되돌릴 수 없어요.", confirmLabel: "일정 취소", cancelLabel: "닫기", danger: true })) cancel(s.id);
            }}
            className="ml-auto flex items-center gap-0.5 text-slate-400 hover:text-rose-500"
          >
            <Trash2 size={11} /> 취소
          </button>
        )}
      </div>
      {canApprove && (
        <>
          <button onClick={() => setApproveOpen(true)} className="mt-2 flex w-full items-center justify-center gap-1 rounded-lg border border-amber-200 bg-amber-50 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100">
            <FileUp size={13} /> 결재완료 문서로 갱신
          </button>
          <TripUploadModal open={approveOpen} target={s} onClose={() => setApproveOpen(false)} onDone={() => setApproveOpen(false)} />
        </>
      )}
    </li>
  );
}

function Row({ icon: Icon, label, children }: { icon: typeof MapPin; label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-2">
      <dt className="flex w-[72px] shrink-0 items-center gap-1 text-slate-400">
        <Icon size={12} /> {label}
      </dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}
