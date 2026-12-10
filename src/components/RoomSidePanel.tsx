"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CalendarClock, CalendarPlus, CheckCircle2, Coins, Crown, ListTodo, Lock, MapPin, MessagesSquare, Pencil, Pin, RefreshCw, Sparkles, Tag, UserPlus, X } from "lucide-react";
import { summarizeRoom, schedulesFromSummary, mailOneLiner } from "@/lib/ai";
import { getStaff, deptName } from "@/lib/directory";
import { mailFromName } from "@/lib/integrations/mail";
import { useApp } from "@/lib/store";
import { cn, formatListTime } from "@/lib/utils";
import type { AiSource, KeyInfo, Mail, Message, Room, SummaryItem } from "@/types";
import { Avatar, Badge, Button } from "./ui";
import { AiPanel } from "./AiPanel";
import { useMailViewer } from "./MailResults";
import { AiEngineBadge } from "./AiEngineBadge";
import { InviteDialog } from "./InviteDialog";
import { PresenceText } from "./presence";

export type SideTab = "summary" | "ai" | "members";

export function RoomSidePanel({ room, messages, tab, setTab, onClose, onJump }: { room: Room; messages: Message[]; tab: SideTab; setTab: (t: SideTab) => void; onClose: () => void; onJump: (ids: string[]) => void }) {
  return (
    <aside className="animate-fade-up flex w-full shrink-0 flex-col border-l border-slate-200 bg-white lg:w-[360px]">
      <header className="flex items-center gap-1 border-b border-slate-100 px-3 py-2.5">
        {(
          [
            ["summary", "AI 요약"],
            ["ai", "AI 비서"],
            ["members", `참여자 ${room.memberIds.length}`],
          ] as const
        ).map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)} className={cn("rounded-lg px-3 py-1.5 text-sm font-medium", tab === k ? "bg-slate-100 text-slate-900" : "text-slate-500 hover:text-slate-700")}>
            {label}
          </button>
        ))}
        <button onClick={onClose} className="ml-auto rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" aria-label="닫기">
          <X size={18} />
        </button>
      </header>
      {tab === "summary" && (
        <div className="scroll-thin flex-1 overflow-y-auto p-4">
          <SummaryTab room={room} messages={messages} onJump={onJump} />
        </div>
      )}
      {tab === "ai" && <RoomAiTab room={room} onJump={onJump} />}
      {tab === "members" && (
        <div className="scroll-thin flex-1 overflow-y-auto p-4">
          <MembersTab room={room} />
        </div>
      )}
    </aside>
  );
}

// ─────────────────────────────────────────────
// AI 요약 탭
// ─────────────────────────────────────────────

const KEY_ICON: Record<KeyInfo["type"], typeof Tag> = { 일정: CalendarClock, 마감: CalendarClock, 장소: MapPin, 금액: Coins, 기타: Tag };

function SourceLink({ ids, onJump }: { ids: string[]; onJump: (ids: string[]) => void }) {
  if (!ids.length) return null;
  return (
    <button onClick={() => onJump(ids)} className="text-[11px] font-medium text-brand-600 hover:underline">
      근거 {ids.length}건
    </button>
  );
}

function Items({ icon: Icon, title, items, tone, onJump }: { icon: typeof Sparkles; title: string; items: SummaryItem[]; tone: string; onJump: (ids: string[]) => void }) {
  if (!items.length) return null;
  return (
    <section className="mb-4">
      <h3 className={cn("mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold", tone)}>
        <Icon size={15} /> {title}
      </h3>
      <ul className="space-y-1">
        {items.map((t, i) => (
          <li key={i} className="flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2 text-[12.5px] leading-relaxed text-slate-700">
            <span className="flex-1">
              {t.owner && <b className="mr-1">{t.owner}:</b>}
              {t.text}
            </span>
            <SourceLink ids={t.sourceIds} onJump={onJump} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function KeyInfoRow({ k, roomId, onJump }: { k: KeyInfo; roomId: string; onJump: (ids: string[]) => void }) {
  const { pins, pinInfo } = useApp();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(k.value);
  const Icon = KEY_ICON[k.type];
  const pinned = pins.some((p) => p.roomId === roomId && p.label === k.label && p.value === value);
  return (
    <li className="py-2">
      <div className="flex items-start gap-2">
        <Icon size={15} className="mt-0.5 shrink-0 text-slate-400" />
        <div className="min-w-0 flex-1">
          <div className="text-[13px]">
            <span className="text-slate-500">{k.label}</span>{" "}
            {editing ? (
              <input value={value} onChange={(e) => setValue(e.target.value)} onBlur={() => setEditing(false)} autoFocus className="w-36 rounded border border-brand-300 px-1 text-[13px] outline-none" />
            ) : (
              <b>{value}</b>
            )}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-1">
            {k.changedFrom && k.changedFrom !== value && <Badge tone="amber">변경됨 {k.changedFrom} → {value}</Badge>}
            <Badge tone={k.status === "확정" ? "green" : "slate"}>{k.status}</Badge>
            {k.verified === "확인됨" ? (
              <Badge tone="green">
                <CheckCircle2 size={10} /> 원문 확인됨
              </Badge>
            ) : (
              <Badge tone="rose">
                <AlertTriangle size={10} /> 확인 필요 · 원문에서 못 찾음
              </Badge>
            )}
            <SourceLink ids={k.sourceIds} onJump={onJump} />
          </div>
        </div>
        <div className="flex shrink-0 gap-0.5">
          <button onClick={() => setEditing(true)} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600" title="수정">
            <Pencil size={13} />
          </button>
          <button onClick={() => pinInfo(roomId, k.label, value)} disabled={pinned} className={cn("rounded p-1", pinned ? "text-brand-600" : "text-slate-400 hover:bg-slate-100 hover:text-slate-600")} title={pinned ? "방에 고정됨" : "확인하고 방에 고정"}>
            <Pin size={13} />
          </button>
        </div>
      </div>
    </li>
  );
}

function SummaryTab({ room, messages, onJump }: { room: Room; messages: Message[]; onJump: (ids: string[]) => void }) {
  const { summaries, saveSummary, addSchedules, logAiUsage } = useApp();
  const summary = summaries[room.id];
  const [loading, setLoading] = useState(false);
  const [added, setAdded] = useState(false);
  const newCount = summary ? messages.filter((m) => !m.isPrivate && !m.system && m.createdAt > summary.lastMessageAt).length : 0;

  // 요약은 귓속말을 뺀 공개 메시지만 대상 (보는 사람마다 결과가 달라지지 않도록)
  const [error, setError] = useState("");
  const run = async (fresh = false) => {
    setLoading(true);
    setAdded(false);
    setError("");
    try {
      const result = await summarizeRoom(messages, fresh ? undefined : summary);
      saveSummary(room.id, result);
      if (result.engine === "claude") logAiUsage("summary", result.tokens);
    } catch (e) {
      // 실패해도 "요약하는 중…"에 멈추지 않도록
      setError(e instanceof Error ? e.message : "요약하지 못했어요.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <div className="mb-4 rounded-2xl bg-brand-50/70 p-4">
        <div className="mb-1 flex items-center gap-1.5 text-sm font-semibold text-brand-700">
          <Sparkles size={16} /> 대화 요약
        </div>
        <p className="mb-3 text-xs leading-relaxed text-slate-500">일정·장소 같은 핵심 정보는 원문과 대조해 표시해요. 귓속말은 요약에 넣지 않아요.</p>
        {!summary ? (
          <Button onClick={() => run()} disabled={loading} className="w-full">
            {loading ? "요약하는 중…" : "요약하기"}
          </Button>
        ) : (
          <div className="flex gap-1.5">
            <Button onClick={() => run()} disabled={loading || !newCount} className="flex-1">
              {loading ? "반영하는 중…" : newCount ? `새 메시지 ${newCount}건 반영` : "최신 상태예요"}
            </Button>
            <Button variant="outline" onClick={() => run(true)} disabled={loading} title="처음부터 다시 요약">
              <RefreshCw size={14} />
            </Button>
          </div>
        )}
        {error && <p className="mt-2 text-xs text-rose-600">요약 실패: {error}</p>}
      </div>

      {loading && !summary && (
        <div className="space-y-2">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-12 animate-pulse rounded-lg bg-slate-100" />
          ))}
        </div>
      )}

      {summary && (
        <div className={cn("animate-fade-up", loading && "opacity-50")}>
          <div className="mb-3 flex flex-wrap gap-1.5">
            <Badge>공개 메시지 {summary.messageCount}건</Badge>
            {summary.newMessageCount < summary.messageCount && summary.newMessageCount > 0 && <Badge tone="brand">이번엔 새 메시지 {summary.newMessageCount}건만 분석</Badge>}
            {summary.excludedPrivate > 0 && (
              <Badge tone="amber">
                <Lock size={10} /> 귓속말 {summary.excludedPrivate}건 제외
              </Badge>
            )}
          </div>

          {summary.keyInfo.length > 0 && (
            <section className="mb-4 rounded-xl border border-slate-200 px-3 py-1">
              <h3 className="flex items-center justify-between pt-2 text-[13px] font-semibold">
                핵심 정보 <span className="text-[11px] font-normal text-slate-400">원문 대조는 프로그램이 해요</span>
              </h3>
              <ul className="divide-y divide-slate-100">
                {summary.keyInfo.map((k, i) => (
                  <KeyInfoRow key={`${k.label}-${i}`} k={k} roomId={room.id} onJump={onJump} />
                ))}
              </ul>
            </section>
          )}

          <Items icon={CheckCircle2} title="결정사항" items={summary.decisions} tone="text-emerald-700" onJump={onJump} />
          <Items icon={ListTodo} title="할 일" items={summary.todos} tone="text-amber-700" onJump={onJump} />
          <Items icon={MessagesSquare} title="논의 중" items={summary.discussions} tone="text-slate-700" onJump={onJump} />

          {summary.keyInfo.some((k) => (k.type === "일정" || k.type === "마감") && k.verified === "확인됨") && (
            <Button
              variant="outline"
              className="w-full"
              disabled={added}
              onClick={async () => {
                await addSchedules(schedulesFromSummary(summary, messages));
                setAdded(true);
              }}
            >
              <CalendarPlus size={15} /> {added ? "공용 일정표에 추가됨 (미확정)" : "확인된 일정을 공용 일정표에 추가"}
            </Button>
          )}
          <div className="mt-3 flex items-center justify-between text-[11px] text-slate-400">
            <AiEngineBadge engine={summary.engine} tokens={summary.tokens} />
            <span>{formatListTime(summary.createdAt)}</span>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-slate-400">AI 요약은 틀릴 수 있어요. 핵심 정보는 근거 메시지를 확인하고 고정하세요.</p>
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────
// AI 비서 탭 (단체방에서 메일 찾아 공유)
// ─────────────────────────────────────────────

function RoomAiTab({ room, onJump }: { room: Room; onJump: (ids: string[]) => void }) {
  const router = useRouter();
  const { sendMessage, messages, currentUserId } = useApp();
  // 이 방에 이미 공유된 메일 → 버튼을 "공유됨"으로 (같은 메일 중복 공유 방지)
  const sharedIds = new Set(messages.filter((m) => m.roomId === room.id && m.mailCard).map((m) => m.mailCard!.mailId));
  const share = async (m: Mail) => {
    if (sharedIds.has(m.id)) return;
    await sendMessage({
      roomId: room.id,
      content: "",
      mentionIds: [],
      isPrivate: false,
      mailCard: { mailId: m.id, subject: m.subject, fromName: mailFromName(m), date: m.date, summary: mailOneLiner(m) },
    });
  };
  // 메일은 메일함으로 이동하지 않고 이 방 위에 창으로 열기 → 닫으면 보던 대화 그대로
  const viewer = useMailViewer(currentUserId!, { onShare: share, isShared: (id) => sharedIds.has(id) });
  const openSource = (s: AiSource) => {
    if (s.messageId && s.roomId === room.id) onJump([s.messageId]);
    else if (s.mailId) viewer.show(s.mailId);
    else if (s.messageId && s.roomId) router.push(`/chats/${s.roomId}`);
  };
  return (
    <>
      <AiPanel
        mode="room"
        suggestions={["연차보고서 작성 일정 메일 찾아줘", "사업비 이월 마감 언제야?", "다음 주 출장이나 휴가 가는 사람 누구야?"]}
        onOpenMail={(id) => viewer.show(id)}
        onShareMail={share}
        sharedMailIds={sharedIds}
        onOpenSource={openSource}
      />
      {viewer.modal}
    </>
  );
}

// ─────────────────────────────────────────────
// 참여자 탭
// ─────────────────────────────────────────────

function MembersTab({ room }: { room: Room }) {
  const [inviteOpen, setInviteOpen] = useState(false);
  return (
    <>
      {room.type === "group" && (
        <>
          <Button variant="outline" className="mb-3 w-full" onClick={() => setInviteOpen(true)}>
            <UserPlus size={15} /> 대화상대 초대
          </Button>
          <InviteDialog room={room} open={inviteOpen} onClose={() => setInviteOpen(false)} />
        </>
      )}
      <MemberList room={room} />
    </>
  );
}

function MemberList({ room }: { room: Room }) {
  return (
    <ul className="space-y-1">
      {room.memberIds.map((id) => {
        const s = getStaff(id);
        if (!s) return null;
        return (
          <li key={id} className="flex items-center gap-3 rounded-xl px-2 py-1.5">
            <Avatar staff={s} size={34} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1 text-sm font-medium">
                {s.name}
                {room.ownerId === id && (
                  <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1 text-[10px] text-amber-700">
                    <Crown size={10} /> 방장
                  </span>
                )}
              </div>
              <div className="text-xs text-slate-500">
                {s.position} · {deptName(s.departmentId)}
              </div>
              <PresenceText staffId={id} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
