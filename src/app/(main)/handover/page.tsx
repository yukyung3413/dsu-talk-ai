"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowRight, CheckCircle2, EyeOff, FileText, Inbox, Lock, MessageCircle, Plus, Send, ShieldCheck, Sparkles, Trash2, Users } from "lucide-react";
import { useApp } from "@/lib/store";
import { draftHandover, maskSensitive } from "@/lib/ai";
import { deptName, getStaff, roomTitle } from "@/lib/directory";
import { canSee } from "@/lib/visibility";
import { cn, formatListTime, uid } from "@/lib/utils";
import type { HandoverItem, HandoverNote } from "@/types";
import { Avatar, Badge, Button } from "@/components/ui";
import { StaffPicker } from "@/components/ScheduleForms";
import { AiPanel } from "@/components/AiPanel";
import { AiEngineBadge } from "@/components/AiEngineBadge";
import { askConfirm } from "@/components/ConfirmHost";

const CATS: HandoverItem["category"][] = ["정기 업무", "마감·일정", "담당자", "절차·양식", "기타"];
const STALE_DAYS = 365; // 1년 넘은 근거는 "오래된 정보" 표시 (AI 답변과 같은 기준)
const isStale = (d?: string) => !!d && Date.now() - new Date(d).getTime() > STALE_DAYS * 86400000;

/**
 * 인수인계 노트
 *  - 전임자: 자기 업무방 대화로 AI 초안 → 본인만 보고 검토·수정·민감정보 확인 → 후임자에게 공유
 *  - 후임자: 공유된 노트만 봄 (대화 원문은 넘어가지 않음) + AI에게 질문
 *  - 1:1 대화는 상대방 동의 문제로 넘기지 않음
 */
export default function HandoverPage() {
  const { currentUserId, handoverNotes } = useApp();
  const me = currentUserId!;
  const received = handoverNotes.filter((n) => n.toId === me && n.status === "shared");
  const mine = handoverNotes.filter((n) => n.fromId === me);
  const [tab, setTab] = useState<"received" | "give">(received.length ? "received" : "give");

  return (
    <div className="scroll-thin flex-1 overflow-y-auto bg-white">
      <div className="mx-auto max-w-5xl px-6 py-8">
        <h1 className="text-xl font-bold">인수인계 노트</h1>
        <p className="mt-1 text-sm text-slate-500">대화 원문은 넘기지 않고, 전임자가 검토한 노트만 후임자에게 전달해요.</p>
        <div className="mt-4 mb-5 flex gap-1 border-b border-slate-200">
          {(
            [
              ["received", `받은 노트 ${received.length}`, Inbox],
              ["give", "인수인계 하기", Send],
            ] as const
          ).map(([k, label, Icon]) => (
            <button key={k} onClick={() => setTab(k)} className={cn("-mb-px flex items-center gap-1.5 border-b-2 px-4 py-2 text-sm font-medium", tab === k ? "border-brand-600 text-brand-700" : "border-transparent text-slate-500 hover:text-slate-700")}>
              <Icon size={14} /> {label}
            </button>
          ))}
        </div>
        {tab === "received" ? <Received notes={received} /> : <Give notes={mine} />}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────
// 후임자: 받은 노트
// ─────────────────────────────────────────────

function NoteItems({ items, showSources, onJump }: { items: HandoverItem[]; showSources?: boolean; onJump?: (ids: string[]) => void }) {
  return (
    <div className="space-y-3">
      {CATS.map((c) => {
        const list = items.filter((i) => i.category === c);
        if (!list.length) return null;
        return (
          <section key={c}>
            <h3 className="mb-1.5 text-[13px] font-semibold text-slate-700">{c}</h3>
            <ul className="space-y-1">
              {list.map((it) => (
                <li key={it.id} className="rounded-lg bg-slate-50 px-3 py-2 text-[13px] leading-relaxed text-slate-700">
                  {it.text}
                  <span className="ml-1.5 inline-flex flex-wrap gap-1 align-middle">
                    {it.sourceDate && <span className="text-[11px] text-slate-400">({it.sourceDate.slice(0, 7)} 대화 기준)</span>}
                    {isStale(it.sourceDate) && (
                      <Badge tone="amber">
                        <AlertTriangle size={10} /> 오래된 정보 · 현재와 다를 수 있어요
                      </Badge>
                    )}
                    {it.masked && (
                      <Badge tone="rose">
                        <EyeOff size={10} /> 민감정보 가림
                      </Badge>
                    )}
                    {showSources && !!it.sourceIds.length && onJump && (
                      <button onClick={() => onJump(it.sourceIds)} className="text-[11px] font-medium text-brand-600 hover:underline">
                        근거 {it.sourceIds.length}건
                      </button>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function Received({ notes }: { notes: HandoverNote[] }) {
  const router = useRouter();
  const [openId, setOpenId] = useState(notes[0]?.id);
  const note = notes.find((n) => n.id === openId) ?? notes[0];
  if (!notes.length)
    return (
      <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-slate-300 py-16 text-center text-sm text-slate-500">
        <Inbox size={28} className="text-slate-300" />
        아직 받은 인수인계 노트가 없어요.
        <span className="text-xs text-slate-400">전임자가 노트를 공유하면 여기에 나타나고 알림이 가요.</span>
      </div>
    );
  const from = getStaff(note.fromId);
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
      <div>
        {notes.length > 1 && (
          <div className="mb-3 flex flex-wrap gap-1.5">
            {notes.map((n) => (
              <button key={n.id} onClick={() => setOpenId(n.id)} className={cn("rounded-full px-3 py-1 text-xs", n.id === note.id ? "bg-brand-900 text-white" : "bg-slate-100 text-slate-600")}>
                {n.title}
              </button>
            ))}
          </div>
        )}
        <div className="rounded-2xl border border-slate-200 p-5">
          <div className="mb-1 flex items-center gap-2">
            <FileText size={18} className="text-brand-600" />
            <h2 className="text-[16px] font-semibold">{note.title}</h2>
          </div>
          <div className="mb-4 flex items-center gap-2 text-xs text-slate-500">
            <Avatar staff={from} size={22} /> 전임자 {from?.name} ({from && deptName(from.departmentId)}) · {note.sharedAt && formatListTime(note.sharedAt)} 공유 · 전임자가 검토한 노트
          </div>
          <NoteItems items={note.items} />
          <p className="mt-4 flex items-center gap-1.5 rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
            <ShieldCheck size={13} /> 전임자의 대화 원문과 1:1 대화는 넘어오지 않아요. 노트에 없는 내용은 AI 비서에게 물어보세요.
          </p>
        </div>
      </div>
      <div className="flex h-[560px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-slate-50/50">
        <div className="flex items-center gap-1.5 border-b border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold">
          <Sparkles size={15} className="text-brand-600" /> 인수인계 AI 비서
        </div>
        <AiPanel mode="handover" suggestions={["장학금 증빙은 언제까지 누구한테 내야 돼?", "성과관리 시스템 입력은 언제까지야?", "참여 학생 모집 공고는 언제 올려?"]} onOpenMail={(id) => router.push(`/mail?open=${id}`)} />
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────
// 전임자: 인수인계 하기
// ─────────────────────────────────────────────

function Give({ notes }: { notes: HandoverNote[] }) {
  const [editing, setEditing] = useState<HandoverNote | null>(null);
  if (editing) return <Editor initial={editing} onDone={() => setEditing(null)} />;
  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <p className="text-sm text-slate-500">부서를 옮기거나 업무를 넘길 때, 내 업무방 대화로 노트 초안을 만들어 후임자에게 공유해요.</p>
        <Button onClick={() => setEditing({ id: uid("ho"), fromId: "", toId: "", title: "", items: [], status: "draft", createdAt: new Date().toISOString(), engine: "rule" })}>
          <Plus size={15} /> 새 인수인계 노트
        </Button>
      </div>
      <ul className="space-y-2">
        {notes.map((n) => (
          <li key={n.id} className="flex items-center gap-3 rounded-xl border border-slate-200 px-4 py-3">
            <FileText size={18} className="text-slate-400" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 text-sm font-medium">
                {n.title} <Badge tone={n.status === "shared" ? "green" : "slate"}>{n.status === "shared" ? "공유됨" : "초안 · 나만 보임"}</Badge>
              </div>
              <div className="text-xs text-slate-500">
                후임자 {getStaff(n.toId)?.name} · 항목 {n.items.length}개 · {formatListTime(n.createdAt)}
              </div>
            </div>
            <Button variant="outline" onClick={() => setEditing(n)}>
              {n.status === "shared" ? "보기·수정" : "이어서 작성"}
            </Button>
          </li>
        ))}
        {!notes.length && <li className="rounded-2xl border border-dashed border-slate-300 py-12 text-center text-sm text-slate-400">아직 만든 노트가 없어요.</li>}
      </ul>
    </div>
  );
}

function Editor({ initial, onDone }: { initial: HandoverNote; onDone: () => void }) {
  const router = useRouter();
  const { currentUserId, rooms, messages, saveHandover, deleteHandover, logAiUsage, setHighlight } = useApp();
  const me = currentUserId!;
  const meStaff = getStaff(me)!;
  const [toId, setToId] = useState<string | undefined>(initial.toId || undefined);
  const [title, setTitle] = useState(initial.title || `${meStaff.name}님 담당 업무 인수인계`);
  const [items, setItems] = useState<HandoverItem[]>(initial.items);
  const [engine, setEngine] = useState(initial.engine);
  const [tokens, setTokens] = useState<{ input: number; output: number } | undefined>();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [addText, setAddText] = useState("");

  // 내가 참여한 방: 단체방은 기본 선택, 1:1은 넘기지 않음(초안 참고용으로만 선택 가능)
  const myRooms = useMemo(() => rooms.filter((r) => r.memberIds.includes(me)), [rooms, me]);
  const groupRooms = myRooms.filter((r) => r.type === "group");
  const dmRooms = myRooms.filter((r) => r.type === "dm");
  const [picked, setPicked] = useState<string[]>(groupRooms.map((r) => r.id));
  const [dmPicked, setDmPicked] = useState<string[]>([]);
  const toggle = (list: string[], set: (v: string[]) => void, id: string) => set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const countIn = (roomId: string) => messages.filter((m) => m.roomId === roomId && !m.isPrivate && !m.system).length;

  const generate = async () => {
    setErr("");
    const roomIds = [...picked, ...dmPicked];
    if (!roomIds.length) return setErr("노트에 쓸 대화방을 하나 이상 고르세요.");
    setBusy(true);
    const roomMap = new Map(rooms.map((r) => [r.id, r]));
    const msgs = messages.filter((m) => roomIds.includes(m.roomId) && canSee(m, roomMap.get(m.roomId)!, me));
    const r = await draftHandover(me, msgs, (id) => roomTitle(roomMap.get(id)!, me));
    setItems(r.items);
    setEngine(r.engine);
    setTokens(r.tokens);
    if (r.engine === "claude") logAiUsage("handover", r.tokens);
    setBusy(false);
  };

  const save = async (status: "draft" | "shared") => {
    if (!toId) return setErr("후임자를 고르세요.");
    if (!items.length) return setErr("노트 항목이 없어요. 초안을 만들거나 항목을 추가하세요.");
    if (status === "shared" && !(await askConfirm({ title: `${getStaff(toId)?.name}님에게 공유할까요?`, body: "노트 내용만 전달되고, 대화 원문은 넘어가지 않아요.", confirmLabel: "공유하기" }))) return;
    await saveHandover({ ...initial, fromId: me, toId, title: title.trim() || "업무 인수인계", items, status, engine, sharedAt: status === "shared" ? new Date().toISOString() : initial.sharedAt });
    onDone();
  };

  const update = (id: string, text: string) => setItems((list) => list.map((it) => (it.id === id ? { ...it, text } : it)));

  return (
    <div className="space-y-5">
      <button onClick={onDone} className="text-xs text-slate-500 hover:underline">
        ← 목록으로
      </button>

      <section className="rounded-2xl border border-slate-200 p-5">
        <h2 className="mb-3 flex items-center gap-2 text-[15px] font-semibold">
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand-900 text-[11px] text-white">1</span> 후임자와 제목
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <div className="mb-1 text-xs text-slate-500">후임자</div>
            <StaffPicker value={toId} onChange={setToId} exclude={me} />
          </div>
          <div>
            <div className="mb-1 text-xs text-slate-500">제목</div>
            <input value={title} onChange={(e) => setTitle(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-500" />
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 p-5">
        <h2 className="mb-1 flex items-center gap-2 text-[15px] font-semibold">
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand-900 text-[11px] text-white">2</span> 초안에 참고할 대화
        </h2>
        <p className="mb-3 text-xs text-slate-500">고른 방의 공개 대화로 AI가 초안을 만들어요. 초안은 나만 보이고, 귓속말은 항상 빠져요.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <div className="mb-1.5 flex items-center gap-1 text-xs font-medium text-slate-600">
              <Users size={12} /> 업무 단체방
            </div>
            {groupRooms.map((r) => (
              <label key={r.id} className="flex items-center gap-2 py-1 text-[13px]">
                <input type="checkbox" checked={picked.includes(r.id)} onChange={() => toggle(picked, setPicked, r.id)} />
                {roomTitle(r, me)} <span className="text-xs text-slate-400">메시지 {countIn(r.id)}</span>
              </label>
            ))}
            {!groupRooms.length && <p className="text-xs text-slate-400">참여 중인 단체방이 없어요.</p>}
          </div>
          <div>
            <div className="mb-1.5 flex items-center gap-1 text-xs font-medium text-slate-600">
              <MessageCircle size={12} /> 1:1 대화 <span className="font-normal text-slate-400">(초안 참고용 · 기본 선택 안 함)</span>
            </div>
            {dmRooms.map((r) => (
              <label key={r.id} className="flex items-center gap-2 py-1 text-[13px]">
                <input type="checkbox" checked={dmPicked.includes(r.id)} onChange={() => toggle(dmPicked, setDmPicked, r.id)} />
                {roomTitle(r, me)}
              </label>
            ))}
            <p className="mt-1 flex items-start gap-1 text-[11px] text-slate-500">
              <Lock size={11} className="mt-0.5 shrink-0" /> 1:1 대화는 상대방 동의 문제로 원문을 넘기지 않아요. 고르면 내 초안을 만드는 데만 참고하고, 넘어가는 건 내가 검토한 노트 문장뿐이에요.
            </p>
          </div>
        </div>
        <div className="mt-4 flex items-center gap-3">
          <Button onClick={generate} disabled={busy}>
            <Sparkles size={14} /> {busy ? "초안 만드는 중…" : items.length ? "초안 다시 만들기" : "AI로 초안 만들기"}
          </Button>
          {items.length > 0 && <AiEngineBadge engine={engine} tokens={tokens} />}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 p-5">
        <h2 className="mb-1 flex items-center gap-2 text-[15px] font-semibold">
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand-900 text-[11px] text-white">3</span> 검토하고 고치기 <Badge>나만 보임</Badge>
        </h2>
        <p className="mb-3 text-xs text-slate-500">빼고 싶은 내용은 지우고, 필요한 건 고치세요. 연락처·계정·건강 관련 내용은 자동으로 가렸어요.</p>
        {CATS.map((c) => {
          const list = items.filter((i) => i.category === c);
          if (!list.length) return null;
          return (
            <div key={c} className="mb-3">
              <div className="mb-1 text-[13px] font-semibold text-slate-700">{c}</div>
              <ul className="space-y-1.5">
                {list.map((it) => (
                  <li key={it.id} className={cn("rounded-xl border p-2", it.masked ? "border-rose-200 bg-rose-50/50" : "border-slate-200")}>
                    <textarea value={it.text} onChange={(e) => update(it.id, e.target.value)} rows={2} className="w-full resize-none bg-transparent text-[13px] leading-relaxed outline-none" />
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      {it.masked && (
                        <Badge tone="rose">
                          <EyeOff size={10} /> 민감정보 가림 · 꼭 필요한지 확인하세요
                        </Badge>
                      )}
                      {it.sourceDate && <span className="text-slate-400">{it.sourceDate} 대화</span>}
                      {isStale(it.sourceDate) && <Badge tone="amber">오래된 정보</Badge>}
                      {!!it.sourceIds.length && (
                        <button
                          onClick={() => {
                            const m = messages.find((x) => x.id === it.sourceIds[0]);
                            if (m) {
                              setHighlight(m.roomId, it.sourceIds);
                              router.push(`/chats/${m.roomId}`);
                            }
                          }}
                          className="font-medium text-brand-600 hover:underline"
                        >
                          근거 {it.sourceIds.length}건 (나만 보임)
                        </button>
                      )}
                      <button onClick={() => setItems((l) => l.filter((x) => x.id !== it.id))} className="ml-auto flex items-center gap-0.5 text-slate-400 hover:text-rose-500">
                        <Trash2 size={11} /> 빼기
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
        {/* 브라우저 prompt()는 일부 환경에서 막혀 있어 입력칸으로 */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!addText.trim()) return;
            const m = maskSensitive(addText.trim());
            setItems((l) => [...l, { id: uid("hi"), category: "기타", text: m.text, sourceIds: [], masked: m.masked }]);
            setAddText("");
          }}
          className="mt-1 flex items-center gap-1.5"
        >
          <input value={addText} onChange={(e) => setAddText(e.target.value)} placeholder="직접 추가할 내용 (기타 항목으로 들어가요)" className="flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-brand-500" />
          <button type="submit" disabled={!addText.trim()} className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-brand-600 hover:bg-brand-50 disabled:opacity-40">
            <Plus size={12} /> 항목 추가
          </button>
        </form>
        {!items.length && <p className="py-6 text-center text-sm text-slate-400">위에서 초안을 만들면 여기에 항목이 나타나요.</p>}
      </section>

      {err && <p className="text-sm text-rose-600">{err}</p>}
      <div className="flex items-center gap-2">
        <Button variant="outline" onClick={() => save("draft")}>
          초안 저장
        </Button>
        <Button onClick={() => save("shared")}>
          <CheckCircle2 size={15} /> 검토 완료 · 후임자에게 공유 <ArrowRight size={14} />
        </Button>
        {initial.fromId && (
          <button
            onClick={async () => {
              if (await askConfirm({ title: "이 노트를 삭제할까요?", body: "삭제하면 되돌릴 수 없어요.", confirmLabel: "삭제", danger: true })) {
                await deleteHandover(initial.id);
                onDone();
              }
            }}
            className="ml-auto text-xs text-slate-400 hover:text-rose-500"
          >
            노트 삭제
          </button>
        )}
      </div>
    </div>
  );
}
