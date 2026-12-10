"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Bot, Check, CalendarDays, FileText, Mail as MailIcon, MessageSquare, Paperclip, SendHorizontal, Share2, Sparkles } from "lucide-react";
import { askAboutMail, askAssistant, mailOneLiner } from "@/lib/ai";
import { useApp, mergeSchedules } from "@/lib/store";
import { getMail, mailFromName, mailToNames } from "@/lib/integrations/mail";
import { canSee } from "@/lib/visibility";
import { cn, uid } from "@/lib/utils";
import type { AiAnswer, AiSource, Mail } from "@/types";
import { AiEngineBadge } from "./AiEngineBadge";

const SOURCE_ICON: Record<AiSource["kind"], typeof MailIcon> = { 메일: MailIcon, 문서: FileText, 대화: MessageSquare, 일정: CalendarDays, 인수인계: FileText };

/**
 * AI 비서 패널 (메일함 오른쪽 / 단체방 오른쪽)
 *  - 메일 찾기: 결과를 누르면 메일 열기(메일함) 또는 채팅방에 공유(단체방)
 *  - 열려 있는 메일에 대해 질문하기
 */
export function AiPanel({
  mode,
  suggestions,
  selectedMail,
  onOpenMail,
  onResults,
  onShareMail,
  sharedMailIds,
  onOpenSource,
}: {
  mode: "mail" | "room" | "handover";
  suggestions: string[];
  selectedMail?: Mail;
  onOpenMail?: (id: string) => void;
  onResults?: (mailIds: string[]) => void;
  onShareMail?: (mail: Mail) => void;
  sharedMailIds?: Set<string>;
  onOpenSource?: (s: AiSource) => void;
}) {
  const { currentUserId, rooms, messages, officialSchedules, schedules, handoverNotes, logAiUsage } = useApp();
  const me = currentUserId!;
  const [chat, setChat] = useState<AiAnswer[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);

  const visibleMessages = useMemo(() => {
    const map = new Map(rooms.map((r) => [r.id, r]));
    return messages.filter((m) => {
      const r = map.get(m.roomId);
      return r ? canSee(m, r, me) : false;
    });
  }, [rooms, messages, me]);
  const received = useMemo(() => handoverNotes.filter((n) => n.toId === me && n.status === "shared"), [handoverNotes, me]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [chat.length, loading]);

  const ask = async (q: string) => {
    const question = q.trim();
    if (!question || loading) return;
    setInput("");
    setChat((c) => [...c, { id: uid("q"), role: "user", content: question, createdAt: new Date().toISOString() }]);
    setLoading(true);
    const aboutThis = selectedMail && /(이 메일|이메일 핵심|핵심만|요약해)/.test(question);
    const a = aboutThis ? await askAboutMail(question, selectedMail!) : await askAssistant(question, { userId: me, schedules: mergeSchedules(officialSchedules, schedules), visibleMessages, handoverNotes: received });
    setChat((c) => [...c, a]);
    if (a.mailIds) onResults?.(a.mailIds);
    if (a.engine === "claude" && a.tokens) logAiUsage(a.mailIds ? "mail_search" : "ask", a.tokens);
    setLoading(false);
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="scroll-thin flex-1 space-y-3 overflow-y-auto p-3">
        {!chat.length && (
          <div className="rounded-xl bg-brand-50/60 p-3 text-xs leading-relaxed text-slate-600">
            <div className="mb-1 flex items-center gap-1 font-semibold text-brand-700">
              <Sparkles size={13} /> {mode === "mail" ? "메일함 AI 비서" : mode === "room" ? "채팅방 AI 비서" : "인수인계 AI 비서"}
            </div>
            {mode === "mail"
              ? "보낸 사람·기간·내용으로 메일을 찾거나, 열어 둔 메일의 핵심을 물어보세요."
              : mode === "room"
                ? "대화 중 필요한 메일을 찾아 이 방에 공유할 수 있어요. 공유하면 제목과 요약만 보이고, 원문은 받은 사람만 열 수 있어요."
                : "받은 인수인계 노트와 내 메일함, 내가 참여한 업무방 대화를 근거로 답해요. 전임자의 1:1 대화 원문은 볼 수 없어요."}
            <div className="mt-2 flex flex-col gap-1">
              {suggestions.map((s) => (
                <button key={s} onClick={() => ask(s)} className="rounded-lg border border-brand-100 bg-white px-2.5 py-1.5 text-left text-[12px] text-slate-700 hover:border-brand-300">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {chat.map((a) =>
          a.role === "user" ? (
            <div key={a.id} className="flex justify-end">
              <div className="max-w-[90%] rounded-2xl rounded-tr-md bg-brand-600 px-3 py-2 text-[13px] text-white">{a.content}</div>
            </div>
          ) : (
            <div key={a.id} className="animate-fade-up">
              <div className="rounded-2xl rounded-tl-md border border-slate-200 bg-white px-3 py-2 text-[13px] leading-relaxed whitespace-pre-wrap text-slate-800">{a.content}</div>
              {!!a.mailIds?.length && (
                <ul className="mt-1.5 space-y-1">
                  {a.mailIds.map((id) => {
                    const m = getMail(me, id);
                    if (!m) return null;
                    const sent = m.fromId === me;
                    return (
                      <li key={id} className="rounded-xl border border-amber-200 bg-amber-50/60 px-2.5 py-2">
                        <button onClick={() => onOpenMail?.(id)} className="w-full text-left" disabled={!onOpenMail}>
                          <div className="flex items-center gap-1 text-[11px] text-slate-500">
                            {sent ? <ArrowUpRight size={11} className="text-emerald-600" /> : <ArrowDownLeft size={11} className="text-brand-600" />}
                            {sent ? `→ ${mailToNames(m)[0] ?? ""}` : mailFromName(m)} · {m.date.slice(5).replace("-", "/")}
                            {m.source === "gmail" && <span className="rounded bg-rose-50 px-1 text-[9.5px] font-medium text-rose-600">Gmail</span>}
                            {!!m.attachments?.length && <Paperclip size={10} />}
                          </div>
                          <div className="text-[12.5px] leading-snug font-semibold text-slate-800">{m.subject}</div>
                          <div className="mt-0.5 line-clamp-1 text-[11px] text-slate-500">{mailOneLiner(m)}</div>
                        </button>
                        {onShareMail &&
                          (sharedMailIds?.has(id) ? (
                            <span className="mt-1.5 flex w-fit items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-500">
                              <Check size={11} /> 이 방에 공유됨
                            </span>
                          ) : (
                            <button onClick={() => onShareMail(m)} className="mt-1.5 flex items-center gap-1 rounded-lg bg-white px-2 py-1 text-[11px] font-medium text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50">
                              <Share2 size={11} /> 채팅방에 공유
                            </button>
                          ))}
                      </li>
                    );
                  })}
                </ul>
              )}
              {!!a.sources?.length && (
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {a.sources.map((s, i) => {
                    const Icon = SOURCE_ICON[s.kind];
                    const clickable = !!(s.mailId || s.messageId) && !!onOpenSource;
                    return (
                      <button
                        key={i}
                        disabled={!clickable}
                        onClick={() => onOpenSource?.(s)}
                        className={cn("inline-flex items-center gap-1 rounded-lg border px-1.5 py-0.5 text-[10.5px]", s.stale ? "border-amber-300 bg-amber-50 text-amber-800" : "border-slate-200 bg-white text-slate-600", clickable && "hover:border-brand-300")}
                      >
                        <Icon size={10} /> {s.kind} · {s.title}
                        {s.date && <span className="text-slate-400">({s.date})</span>}
                        {s.stale && <span>· 오래된 정보</span>}
                      </button>
                    );
                  })}
                </div>
              )}
              <div className="mt-1">
                <AiEngineBadge engine={a.engine} tokens={a.tokens} />
              </div>
            </div>
          ),
        )}
        {loading && (
          <div className="flex items-center gap-1.5 px-1 text-xs text-slate-400">
            <Bot size={14} />
            {[0, 1, 2].map((i) => (
              <span key={i} className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400" style={{ animationDelay: `${i * 120}ms` }} />
            ))}
          </div>
        )}
        <div ref={bottom} />
      </div>

      {selectedMail && mode === "mail" && (
        <div className="flex gap-1 border-t border-slate-100 px-3 pt-2">
          <button onClick={() => ask("이 메일 핵심만 알려줘")} className="rounded-full border border-slate-200 px-2.5 py-1 text-[11px] text-slate-600 hover:border-brand-300">
            이 메일 핵심만 알려줘
          </button>
        </div>
      )}
      <form
        className="flex items-end gap-1.5 p-3"
        onSubmit={(e) => {
          e.preventDefault();
          ask(input);
        }}
      >
        <textarea
          rows={1}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              ask(input);
            }
          }}
          placeholder={mode === "mail" ? "예) 신동현 팀장님이 보낸 연차보고서 메일 찾아줘" : mode === "room" ? "예) 연차보고서 일정 메일 찾아줘" : "예) 장학금 증빙은 언제까지 내야 돼?"}
          className="max-h-24 min-h-[36px] flex-1 resize-none rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[13px] outline-none focus:border-brand-500 focus:bg-white"
          style={{ fieldSizing: "content" } as React.CSSProperties}
        />
        <button type="submit" disabled={!input.trim() || loading} className="rounded-xl bg-brand-600 p-2 text-white disabled:opacity-30" aria-label="보내기">
          <SendHorizontal size={16} />
        </button>
      </form>
    </div>
  );
}
