"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Bot, CalendarDays, FileText, Mail, MessageSquare, Search, SendHorizontal, Sparkles, Trash2 } from "lucide-react";
import { askAssistant } from "@/lib/ai";
import { useApp } from "@/lib/store";
import { useMe, useSchedules } from "@/lib/hooks";
import { canSee } from "@/lib/visibility";
import { cn, uid } from "@/lib/utils";
import type { AiSource } from "@/types";
import { MailResults } from "@/components/MailResults";
import { AiEngineBadge } from "@/components/AiEngineBadge";
import { aiStatus } from "@/lib/ai";
import { useRouter } from "next/navigation";

const SUGGESTIONS = [
  { icon: Mail, text: "사업비 이월 신청 절차 알려줘" },
  { icon: FileText, text: "장학금 증빙은 언제까지 누구한테 내야 돼?" },
  { icon: CalendarDays, text: "다음 주 출장이나 휴가 가는 사람 누구야?" },
  { icon: CalendarDays, text: "오늘 자리 비운 사람 있어?" },
  { icon: Search, text: "권나연이 보낸 장학금 관련 메일 찾아줘" },
  { icon: Search, text: "이번 주 첨부파일 있는 메일 찾아줘" },
];

const SOURCE_ICON: Record<AiSource["kind"], typeof Mail> = { 메일: Mail, 문서: FileText, 대화: MessageSquare, 일정: CalendarDays, 인수인계: FileText };

export default function AssistantPage() {
  const me = useMe()!;
  const { aiHistory, addAiMessages, clearAiHistory, rooms, messages, handoverNotes, setHighlight } = useApp();
  const router = useRouter();
  const [claudeOn, setClaudeOn] = useState<boolean | null>(null);
  useEffect(() => {
    aiStatus().then((s) => setClaudeOn(s.claude));
  }, []);
  // 내가 받은(공유된) 인수인계 노트도 AI 근거로 사용
  const received = useMemo(() => handoverNotes.filter((n) => n.toId === me.id && n.status === "shared"), [handoverNotes, me.id]);
  const openSource = (s: AiSource) => {
    if (s.mailId) router.push(`/mail?open=${s.mailId}`);
    else if (s.messageId && s.roomId) {
      setHighlight(s.roomId, [s.messageId]);
      router.push(`/chats/${s.roomId}`);
    } else if (s.kind === "인수인계") router.push("/handover");
  };
  const schedules = useSchedules();
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  // AI가 참고할 수 있는 대화 = 내가 볼 수 있는 대화만 (권한 밖 정보 유출 방지)
  const visibleMessages = useMemo(() => {
    const roomMap = new Map(rooms.map((r) => [r.id, r]));
    return messages.filter((m) => {
      const r = roomMap.get(m.roomId);
      return r ? canSee(m, r, me.id) : false;
    });
  }, [rooms, messages, me.id]);

  const totalTokens = aiHistory.reduce((n, a) => n + (a.tokens ? a.tokens.input + a.tokens.output : 0), 0);
  const answers = aiHistory.filter((a) => a.role === "assistant").length;

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [aiHistory.length, loading]);

  const ask = async (q: string) => {
    const question = q.trim();
    if (!question || loading) return;
    setInput("");
    addAiMessages([{ id: uid("q"), role: "user", content: question, createdAt: new Date().toISOString() }]);
    setLoading(true);
    const answer = await askAssistant(question, { userId: me.id, schedules, visibleMessages, handoverNotes: received });
    addAiMessages([answer]);
    setLoading(false);
  };

  return (
    <div className="flex min-w-0 flex-1 flex-col bg-slate-50">
      <header className="flex items-center gap-3 border-b border-slate-200 bg-white px-6 py-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-violet-500 text-white">
          <Bot size={20} />
        </div>
        <div className="flex-1">
          <h1 className="font-semibold">AI 업무 비서</h1>
          <p className="text-xs text-slate-500">과거 메일·대화·업무자료·출장/휴가 일정을 바탕으로 답해 드려요.</p>
        </div>
        {answers > 0 && (
          <div className="hidden text-right text-[11px] text-slate-500 sm:block">
            누적 {totalTokens.toLocaleString()} 토큰
            <br />
            답변당 평균 {Math.round(totalTokens / answers).toLocaleString()} 토큰
          </div>
        )}
        {aiHistory.length > 0 && (
          <button onClick={clearAiHistory} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100" title="대화 지우기">
            <Trash2 size={17} />
          </button>
        )}
      </header>

      <div className="scroll-thin flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl px-6 py-6">
          {aiHistory.length === 0 && (
            <div className="py-10 text-center">
              <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500 to-violet-500 text-white">
                <Sparkles size={26} />
              </div>
              <h2 className="text-lg font-semibold">{me.name}님, 무엇을 도와드릴까요?</h2>
              <p className="mt-1 text-sm text-slate-500">인수인계 자료나 지난 메일을 뒤지지 않아도 바로 물어보세요. &quot;OO 메일 찾아줘&quot;처럼 메일 검색도 돼요.</p>
              <div className="mt-8 grid gap-2 text-left sm:grid-cols-2">
                {SUGGESTIONS.map(({ icon: Icon, text }) => (
                  <button key={text} onClick={() => ask(text)} className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700 transition hover:border-brand-200 hover:bg-brand-50">
                    <Icon size={16} className="shrink-0 text-brand-500" /> {text}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-5">
            {aiHistory.map((a) =>
              a.role === "user" ? (
                <div key={a.id} className="flex justify-end">
                  <div className="max-w-[80%] rounded-2xl rounded-tr-md bg-brand-600 px-4 py-2.5 text-[14px] text-white">{a.content}</div>
                </div>
              ) : (
                <div key={a.id} className="animate-fade-up flex gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-violet-500 text-white">
                    <Bot size={17} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="rounded-2xl rounded-tl-md bg-white px-4 py-3 text-[14px] leading-relaxed whitespace-pre-wrap text-slate-800 shadow-sm">{a.content}</div>
                    {!!a.mailIds?.length && <MailResults mailIds={a.mailIds} userId={me.id} />}
                    {!!a.sources?.length && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {a.sources.map((s, i) => {
                          const Icon = SOURCE_ICON[s.kind];
                          return (
                            <button key={i} onClick={() => openSource(s)} className={cn("inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] hover:border-brand-300", s.stale ? "border-amber-300 bg-amber-50 text-amber-800" : "border-slate-200 bg-white text-slate-600")}>
                              <Icon size={11} className="text-brand-500" />
                              {s.kind} · {s.title}
                              {s.date && <span className="text-slate-400">({s.date})</span>}
                              {s.stale && <span>· 오래된 정보, 현재와 다를 수 있어요</span>}
                            </button>
                          );
                        })}
                      </div>
                    )}
                    <div className="mt-1.5">
                      <AiEngineBadge engine={a.engine} tokens={a.tokens} />
                    </div>
                  </div>
                </div>
              ),
            )}
            {loading && (
              <div className="flex gap-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-violet-500 text-white">
                  <Bot size={17} />
                </div>
                <div className="flex items-center gap-1 rounded-2xl bg-white px-4 py-3 shadow-sm">
                  {[0, 1, 2].map((i) => (
                    <span key={i} className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400" style={{ animationDelay: `${i * 120}ms` }} />
                  ))}
                </div>
              </div>
            )}
          </div>
          <div ref={bottomRef} />
        </div>
      </div>

      <div className="border-t border-slate-200 bg-white px-6 py-4">
        <form
          className="mx-auto flex max-w-3xl items-end gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 focus-within:border-brand-500 focus-within:bg-white"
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
            placeholder="예) 신동현 팀장님이 보낸 연차보고서 메일 찾아줘"
            className="max-h-32 min-h-[36px] flex-1 resize-none bg-transparent py-2 text-sm outline-none"
            style={{ fieldSizing: "content" } as React.CSSProperties}
          />
          <button type="submit" disabled={!input.trim() || loading} className={cn("rounded-xl bg-brand-600 p-2 text-white transition hover:bg-brand-700 disabled:opacity-30")}>
            <SendHorizontal size={18} />
          </button>
        </form>
        <p className="mx-auto mt-2 max-w-3xl text-center text-[11px] text-slate-400">{claudeOn === null ? "" : claudeOn ? "Claude API 연결됨 · 내가 볼 수 있는 메일·대화·인수인계 노트만 근거로 답해요" : "Claude API 키가 없어 규칙 기반 미리보기로 답해요 · .env.local에 키를 넣으면 실제 AI로 바뀌어요"}</p>
      </div>
    </div>
  );
}
