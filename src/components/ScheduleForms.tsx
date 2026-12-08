"use client";

import { useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Download, FileUp, Loader2, Lock, Search, Sparkles, X } from "lucide-react";
import { useApp } from "@/lib/store";
import { extractTrip } from "@/lib/ai";
import { deptName, getStaff, searchStaff } from "@/lib/directory";
import { cn, uid } from "@/lib/utils";
import { addWorkdays, countWorkdays, isWorkday, offDayReason } from "@/lib/holidays";
import type { Schedule, ScheduleType } from "@/types";
import type { TripFields } from "@/lib/tripParse";
import { Avatar, Button, Modal } from "./ui";
import { AiEngineBadge } from "./AiEngineBadge";

const LEAVE_KINDS = ["연차", "오전반차", "오후반차", "병가", "공가", "특별휴가"];

/** 주말·공휴일을 뺀 휴가일수 (반차는 근무일이면 0.5일) */
function countDays(start: string, end: string, kind: string) {
  if (kind.includes("반차")) return start && isWorkday(start) ? 0.5 : 0;
  return countWorkdays(start, end);
}

const label = "mb-1 block text-xs font-medium text-slate-500";
const field = "w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-500";

export function StaffPicker({ value, onChange, exclude }: { value?: string; onChange: (id?: string) => void; exclude: string }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const picked = value ? getStaff(value) : undefined;
  const list = searchStaff(q, exclude).slice(0, 6);
  if (picked)
    return (
      <div className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-1.5">
        <Avatar staff={picked} size={24} />
        <span className="flex-1 text-sm">
          {picked.name} <span className="text-xs text-slate-500">{picked.position} · {deptName(picked.departmentId)}</span>
        </span>
        <button onClick={() => onChange(undefined)} className="text-slate-400 hover:text-slate-600" aria-label="지우기">
          <X size={14} />
        </button>
      </div>
    );
  return (
    <div className="relative">
      <label className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 focus-within:border-brand-500">
        <Search size={14} className="text-slate-400" />
        <input
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          placeholder="이름 또는 부서로 검색 (선택)"
          className="flex-1 text-sm outline-none"
        />
      </label>
      {open && q && (
        <ul className="absolute z-10 mt-1 w-full overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
          {list.map((s) => (
            <li key={s.id}>
              <button
                onMouseDown={(e) => {
                  e.preventDefault();
                  onChange(s.id);
                  setQ("");
                  setOpen(false);
                }}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-slate-50"
              >
                <Avatar staff={s} size={22} /> {s.name} <span className="text-xs text-slate-400">{deptName(s.departmentId)}</span>
              </button>
            </li>
          ))}
          {!list.length && <li className="px-3 py-2 text-xs text-slate-400">검색 결과가 없어요</li>}
        </ul>
      )}
    </div>
  );
}

/** 휴가 등록 — 학사행정 휴가등록과 같은 항목. 등록하면 결재 없이 바로 확정 */
export function LeaveFormModal({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: (date: string) => void }) {
  const { currentUserId, registerSchedule } = useApp();
  const me = currentUserId!;
  const today = addWorkdays(new Date(), 0); // 기본값: 오늘이 쉬는 날이면 다음 근무일
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState(today);
  const [kind, setKind] = useState("연차");
  const [proxy, setProxy] = useState<string | undefined>();
  const [showProxy, setShowProxy] = useState(false);
  const [location, setLocation] = useState("");
  const [reason, setReason] = useState("");
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);
  const half = kind.includes("반차");
  const days = countDays(start, half ? start : end, kind);

  const reset = () => {
    setStart(today);
    setEnd(today);
    setKind("연차");
    setProxy(undefined);
    setShowProxy(false);
    setLocation("");
    setReason("");
    setErr("");
  };

  const submit = async () => {
    const e2 = half ? start : end;
    if (!start || !e2) return setErr("휴가 기간을 입력하세요.");
    if (e2 < start) return setErr("종료일이 시작일보다 빠를 수 없어요.");
    // 휴가는 근무일에만: 시작일·종료일이 주말·공휴일이면 등록하지 않음
    if (offDayReason(start)) return setErr(`시작일(${start.slice(5).replace("-", "/")})은 ${offDayReason(start)}이라 휴가를 쓸 수 없어요. 근무일을 골라 주세요.`);
    if (offDayReason(e2)) return setErr(`종료일(${e2.slice(5).replace("-", "/")})은 ${offDayReason(e2)}이라 휴가를 쓸 수 없어요. 근무일을 골라 주세요.`);
    if (!days) return setErr("근무일이 없는 기간이에요. 평일이 포함되게 기간을 고르세요.");
    setSaving(true);
    const s: Schedule = { id: uid("lv"), staffId: me, type: "휴가", title: kind, start, end: e2, source: "휴가등록", status: "승인", leaveKind: kind, days, proxyStaffId: proxy, showProxy: !!proxy && showProxy, location: location.trim() || undefined, reason: reason.trim() || undefined };
    const ok = await registerSchedule(s);
    setSaving(false);
    if (ok) {
      reset();
      onDone(start);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="휴가 등록"
      footer={
        <>
          <span className="mr-auto self-center text-[11px] text-slate-400">등록하면 바로 일정표에 확정으로 표시돼요</span>
          <Button variant="ghost" onClick={onClose}>
            취소
          </Button>
          <Button onClick={submit} disabled={saving}>
            {saving ? "등록 중…" : "등록"}
          </Button>
        </>
      }
    >
      <div className="space-y-3.5">
        <div>
          <span className={label}>신청기간</span>
          <div className="flex items-center gap-2">
            <input type="date" value={start} onChange={(e) => setStart(e.target.value)} className={field} />
            <span className="text-slate-400">~</span>
            <input type="date" value={half ? start : end} min={start} disabled={half} onChange={(e) => setEnd(e.target.value)} className={cn(field, half && "bg-slate-50 text-slate-400")} />
          </div>
        </div>
        <div className="grid grid-cols-[1fr_90px] gap-2">
          <div>
            <span className={label}>휴가형태</span>
            <select value={kind} onChange={(e) => setKind(e.target.value)} className={field}>
              {LEAVE_KINDS.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </div>
          <div>
            <span className={label}>휴가일수</span>
            <div className="rounded-xl bg-slate-50 px-3 py-2 text-center text-sm font-medium">{days}일</div>
          </div>
        </div>
        <div>
          <span className={label}>업무대행자</span>
          <StaffPicker value={proxy} onChange={setProxy} exclude={me} />
          <label className={cn("mt-2 flex items-start gap-2 rounded-xl border px-3 py-2.5", proxy ? "border-slate-200" : "border-slate-100 opacity-50")}>
            <input type="checkbox" checked={showProxy} disabled={!proxy} onChange={(e) => setShowProxy(e.target.checked)} className="mt-0.5" />
            <span className="text-[13px]">
              부재 안내에 업무대행자 표시
              <span className="block text-[11px] text-slate-500">기본은 표시하지 않아요. 표시하면 대행자 이름만 보이고(대화 버튼 없음), 대행자에게 안내 알림이 가요.</span>
            </span>
          </label>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <span className={label}>행선지</span>
            <input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="예) 부산" className={field} />
          </div>
          <div>
            <span className={label}>
              사유 <Lock size={10} className="inline" /> 본인만 열람
            </span>
            <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="예) 개인 사정" className={field} />
          </div>
        </div>
        {err && <p className="text-[13px] text-rose-600">{err}</p>}
      </div>
    </Modal>
  );
}

/** 출장 등록 — 결재 완료된 출장 신청서(PDF·이미지)를 올리면 AI가 항목을 읽어 채움 → 확인·수정 후 등록 */
export function TripUploadModal({ open, onClose, onDone, target }: { open: boolean; onClose: () => void; onDone: (date: string) => void; /** 있으면 '결재중 출장 → 결재완료 신청서로 갱신' 모드 */ target?: Schedule }) {
  const { currentUserId, registerSchedule, approveTrip, logAiUsage } = useApp();
  const me = getStaff(currentUserId!)!;
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [fields, setFields] = useState<TripFields | null>(null);
  const [filled, setFilled] = useState<Set<string>>(new Set());
  const [meta, setMeta] = useState<{ engine: "claude" | "rule"; tokens?: { input: number; output: number }; chars?: number } | null>(null);
  const [saving, setSaving] = useState(false);

  const reset = () => {
    setFile(null);
    setFields(null);
    setFilled(new Set());
    setMeta(null);
    setErr("");
  };

  const read = async (f: File) => {
    setFile(f);
    setBusy(true);
    setErr("");
    setFields(null);
    try {
      const r = await extractTrip(f);
      setFields(r.fields);
      setFilled(new Set(Object.entries(r.fields).filter(([, v]) => v !== undefined && v !== "" && v !== null).map(([k]) => k)));
      setMeta({ engine: r.engine, tokens: r.tokens, chars: r.chars });
      if (r.engine === "claude" && r.tokens) logAiUsage("trip_extract", r.tokens);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "파일을 읽지 못했어요.");
    }
    setBusy(false);
  };

  const set = (k: keyof TripFields, v: string) => {
    setFields((f) => ({ ...(f ?? {}), [k]: v }));
    setFilled((s) => {
      const n = new Set(s);
      n.delete(k);
      return n;
    });
  };

  const warnings = useMemo(() => {
    if (!fields) return [];
    const w: string[] = [];
    if (fields.applicant && fields.applicant !== me.name) w.push(`신청자가 '${fields.applicant}'로 읽혔어요. 본인(${me.name}) 신청서가 맞는지 확인하세요.`);
    if (!fields.approved) w.push(target ? "결재 완료 표시를 찾지 못했어요. 결재가 끝난 신청서를 올려야 승인으로 바꿀 수 있어요." : "결재 완료 표시를 찾지 못했어요. 등록하면 '결재중'으로 표시돼요.");
    if (target?.docNo && fields.doc_no && target.docNo !== fields.doc_no) w.push(`문서번호가 달라요 (등록된 것 ${target.docNo} / 올린 것 ${fields.doc_no}). 같은 출장의 신청서가 맞는지 확인하세요.`);
    if (target && fields.start && fields.end && (fields.start !== target.start || fields.end !== target.end)) w.push(`출장 기간이 바뀌었어요 (${target.start}~${target.end} → ${fields.start}~${fields.end}). 갱신하면 새 기간으로 바뀌어요.`);
    if (!fields.start || !fields.end) w.push("출장 기간을 읽지 못했어요. 직접 입력하세요.");
    return w;
  }, [fields, me.name, target]);

  const submit = async () => {
    if (!fields?.start || !fields.end) return setErr("출장 기간을 입력하세요.");
    if (fields.end < fields.start) return setErr("종료일이 시작일보다 빠를 수 없어요.");
    if (!fields.location?.trim()) return setErr("출장지를 입력하세요.");
    if (target) {
      if (!fields.approved) return setErr("결재 완료된 신청서만 승인으로 갱신할 수 있어요.");
      setSaving(true);
      const ok = await approveTrip(target.id, { start: fields.start, end: fields.end, location: fields.location, purpose: fields.purpose, title: fields.purpose ?? target.title, docNo: fields.doc_no, fileName: file?.name });
      setSaving(false);
      if (ok) {
        const d = fields.start;
        reset();
        onDone(d);
      }
      return;
    }
    setSaving(true);
    const kind = (fields.kind ?? "출장") as ScheduleType;
    const ok = await registerSchedule({
      id: uid("tr"),
      staffId: me.id,
      type: kind === "교육" || kind === "외근" ? kind : "출장",
      title: fields.purpose ?? "출장",
      start: fields.start,
      end: fields.end,
      source: "출장신청",
      status: fields.approved ? "승인" : "결재중",
      location: fields.location,
      purpose: fields.purpose,
      docNo: fields.doc_no,
      fileName: file?.name,
    });
    setSaving(false);
    if (ok) {
      const d = fields.start;
      reset();
      onDone(d);
    }
  };

  const F = (k: keyof TripFields, name: string, type = "text") => (
    <div key={k}>
      <span className={label}>
        {name} {filled.has(k) && <span className="text-[10px] font-normal text-brand-600">· {meta?.engine === "claude" ? "AI가 채움" : "자동으로 채움"}</span>}
      </span>
      <input type={type} value={String(fields?.[k] ?? "")} onChange={(e) => set(k, e.target.value)} className={cn(field, filled.has(k) && "border-brand-200 bg-brand-50/60")} />
    </div>
  );

  return (
    <Modal
      open={open}
      wide
      onClose={() => {
        reset();
        onClose();
      }}
      title={target ? "결재완료 신청서로 갱신" : "출장 등록 · 결재 완료된 신청서 올리기"}
      footer={
        fields ? (
          <>
            <Button variant="ghost" onClick={reset}>
              다른 파일
            </Button>
            <Button onClick={submit} disabled={saving || (!!target && !fields.approved)}>
              {saving ? (target ? "갱신 중…" : "등록 중…") : target ? "승인으로 갱신" : "일정에 등록"}
            </Button>
          </>
        ) : undefined
      }
    >
      <input ref={fileRef} type="file" accept=".pdf,image/png,image/jpeg,image/webp" hidden onChange={(e) => e.target.files?.[0] && read(e.target.files[0])} />

      {!fields && (
        <div className="space-y-3">
          {target && (
            <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-800">
              결재중인 출장 <b>{target.title}</b> ({target.start}~{target.end}{target.docNo ? ` · ${target.docNo}` : ""})의 결재가 끝났다면, 결재 완료된 신청서를 올려 주세요. 확인 후 같은 일정이 <b>승인</b>으로 바뀌어요.
            </p>
          )}
          <button
            onClick={() => fileRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files?.[0];
              if (f) read(f);
            }}
            className="flex w-full flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 px-4 py-10 text-center hover:border-brand-400 hover:bg-brand-50/40"
          >
            {busy ? <Loader2 size={28} className="animate-spin text-brand-600" /> : <FileUp size={28} className="text-slate-400" />}
            <span className="text-sm font-medium">{busy ? `${file?.name} 읽는 중…` : "결재 완료된 출장 신청서를 끌어다 놓거나 눌러서 고르세요"}</span>
            <span className="text-xs text-slate-500">PDF 또는 캡처 이미지(PNG·JPG) · 8MB 이하</span>
          </button>
          <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-500">
            시연용 가상 신청서 ({me.name} 명의)
            <span className="flex gap-2">
              {/* 교직원마다 미리 만들어 둔 신청서 (npm run make-trip-demo) */}
              <a href={`/demo/trip/${me.employeeNo}.pdf`} download={`출장신청서_${me.name}_시연용.pdf`} className="flex items-center gap-1 text-brand-600 hover:underline">
                <Download size={12} /> PDF
              </a>
              <a href={`/demo/trip/${me.employeeNo}.png`} download={`출장신청서_${me.name}_시연용.png`} className="flex items-center gap-1 text-brand-600 hover:underline">
                <Download size={12} /> 이미지
              </a>
            </span>
          </div>
          {err && <p className="text-[13px] text-rose-600">{err}</p>}
        </div>
      )}

      {fields && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 rounded-xl bg-brand-50 px-3 py-2 text-xs text-brand-700">
            <Sparkles size={14} />
            <span className="flex-1">
              {file?.name}에서 {filled.size}개 항목을 읽었어요. 파란 칸을 확인하고 필요하면 고친 뒤 등록하세요.
            </span>
            {fields.approved && (
              <span className="flex items-center gap-1 font-medium text-emerald-700">
                <CheckCircle2 size={13} /> 결재완료 문서
              </span>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            {F("start", "출장 시작일", "date")}
            {F("end", "출장 종료일", "date")}
          </div>
          {F("location", "출장지")}
          {F("purpose", "출장 목적")}
          <div className="grid grid-cols-2 gap-2.5">
            {F("applicant", "신청자")}
            {F("doc_no", "문서번호")}
          </div>
          {warnings.map((w) => (
            <p key={w} className="flex items-start gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800">
              <AlertTriangle size={13} className="mt-0.5 shrink-0" /> {w}
            </p>
          ))}
          <div className="text-[11px] text-slate-400">
            <AiEngineBadge engine={meta?.engine} tokens={meta?.tokens} />
            {meta?.chars ? ` · PDF에서 글자 ${meta.chars.toLocaleString()}자를 뽑아 텍스트만 처리 (원본 파일을 통째로 보내지 않음)` : ""}
          </div>
          {err && <p className="text-[13px] text-rose-600">{err}</p>}
        </div>
      )}
    </Modal>
  );
}
