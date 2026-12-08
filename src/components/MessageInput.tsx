"use client";

import { useMemo, useRef, useState } from "react";
import { AlertCircle, AtSign, Lock, LockOpen, Paperclip, SendHorizontal } from "lucide-react";
import { getStaff, deptName } from "@/lib/directory";
import { useApp } from "@/lib/store";
import { cn, ymd } from "@/lib/utils";
import { IMPORTANT_DAILY_LIMIT } from "@/lib/notify";
import type { Room } from "@/types";
import { Avatar } from "./ui";
import { AbsenceBanner } from "./AbsenceBanner";

/**
 * 메시지 입력창
 *  - "@" 입력 시 방 참여자 자동완성 → 일반 멘션 (모두가 보고, 태그된 사람에게 알림)
 *  - 🔒 귓속말 모드 + @태그 → 태그된 사람에게만 보이는 메시지
 *  - ❗ 중요 메시지: 급한 이유를 꼭 적어야 보낼 수 있고, 한 방에 하루 2번까지 (남발 방지)
 *  - 한글 IME 조합 중 Enter는 무시 (조합 중 전송 버그 방지)
 */
export function MessageInput({ room }: { room: Room }) {
  const { currentUserId, sendMessage, messages } = useApp();
  const me = currentUserId!;
  const [text, setText] = useState("");
  const [whisper, setWhisper] = useState(false);
  const [important, setImportant] = useState(false);
  const [reason, setReason] = useState("");

  // 오늘 이 방에 내가 보낸 중요 메시지 수
  const todayStr = ymd(new Date());
  const importantUsed = messages.filter((m) => m.roomId === room.id && m.senderId === me && m.important && ymd(new Date(m.createdAt)) === todayStr).length;
  const importantLeft = Math.max(0, IMPORTANT_DAILY_LIMIT - importantUsed);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [activeIdx, setActiveIdx] = useState(0);
  const ref = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const isDm = room.type === "dm";
  const members = useMemo(() => room.memberIds.filter((id) => id !== me).map((id) => getStaff(id)!).filter(Boolean), [room.memberIds, me]);

  // 본문에 실제로 남아있는 @이름만 멘션으로 인정 (지웠으면 자동 해제)
  const mentionIds = useMemo(() => members.filter((s) => text.includes(`@${s.name}`)).map((s) => s.id), [members, text]);

  const candidates = mentionQuery === null ? [] : members.filter((s) => s.name.includes(mentionQuery) || deptName(s.departmentId).includes(mentionQuery)).slice(0, 6);

  const updateMentionQuery = (value: string, caret: number) => {
    const before = value.slice(0, caret);
    const hit = before.match(/(?:^|\s)@([^\s@]*)$/);
    setMentionQuery(!isDm && hit ? hit[1] : null);
    setActiveIdx(0);
  };

  const pickMention = (name: string) => {
    const el = ref.current!;
    const caret = el.selectionStart;
    const before = text.slice(0, caret).replace(/@([^\s@]*)$/, `@${name} `);
    const next = before + text.slice(caret);
    setText(next);
    setMentionQuery(null);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(before.length, before.length);
    });
  };

  const canSend = text.trim().length > 0 && (!whisper || mentionIds.length > 0) && (!important || (reason.trim().length > 0 && importantLeft > 0));

  const submit = () => {
    if (!canSend) return;
    sendMessage({ roomId: room.id, content: text.trim(), mentionIds, isPrivate: whisper, important: important || undefined, importantReason: important ? reason.trim() : undefined });
    setText("");
    setMentionQuery(null);
    setWhisper(false);
    setImportant(false);
    setReason("");
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (candidates.length) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIdx((i) => (i + 1) % candidates.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIdx((i) => (i - 1 + candidates.length) % candidates.length);
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        pickMention(candidates[activeIdx].name);
        return;
      }
      if (e.key === "Escape") {
        setMentionQuery(null);
        return;
      }
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  const recipientNames = mentionIds.map((id) => getStaff(id)?.name).join(", ");

  return (
    <div className="relative border-t border-slate-200 bg-white px-4 pt-2 pb-4">
      {/* 부재 안내: 1:1은 상대방, 단체방은 @태그한 사람 기준 */}
      <AbsenceBanner staffIds={isDm ? members.map((s) => s.id) : mentionIds} />

      {/* 귓속말 안내 배너 */}
      {whisper && (
        <div className="animate-fade-up mb-2 flex items-center gap-2 rounded-xl border border-whisper-300 bg-whisper-50 px-3 py-2 text-xs text-whisper-600">
          <Lock size={13} />
          {mentionIds.length ? (
            <span>
              <b>{recipientNames}</b>님에게만 전송됩니다. 다른 참여자와 AI 요약에는 보이지 않아요.
            </span>
          ) : (
            <span>귓속말 모드입니다. 받을 사람을 @로 태그하세요.</span>
          )}
        </div>
      )}

      {/* 중요 메시지: 사유 필수 + 남은 횟수 */}
      {important && (
        <div className="animate-fade-up mb-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="flex items-center gap-1 font-semibold">
              <AlertCircle size={13} /> 중요 메시지로 보내기
            </span>
            <span>
              오늘 이 방에 남은 중요 알림 <b>{importantLeft}회</b> / {IMPORTANT_DAILY_LIMIT}회
            </span>
          </div>
          {importantLeft > 0 ? (
            <>
              <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={40} placeholder="급한 이유 (필수) 예) 오늘 17시 제출 마감" className="w-full rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-[13px] text-slate-800 outline-none focus:border-rose-400" />
              <div className="mt-1 text-[11px] text-rose-600/80">받는 사람이 방해금지 중이어도, 그 사람이 허용한 범위(같은 부서 등)면 알림이 가요. 보낸 사람과 사유가 함께 표시돼요.</div>
            </>
          ) : (
            <div>오늘은 이 방에 중요 메시지를 더 보낼 수 없어요. 급하면 내선 전화를 이용해 주세요.</div>
          )}
        </div>
      )}

      {/* 멘션 자동완성 */}
      {candidates.length > 0 && (
        <ul className="animate-fade-up absolute bottom-full left-4 mb-1 w-72 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
          <li className="px-3 py-1 text-[11px] font-medium text-slate-400">{whisper ? "귓속말 받을 사람" : "멘션할 사람"}</li>
          {candidates.map((s, i) => (
            <li key={s.id}>
              <button
                onMouseDown={(e) => {
                  e.preventDefault();
                  pickMention(s.name);
                }}
                onMouseEnter={() => setActiveIdx(i)}
                className={cn("flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-sm", i === activeIdx && "bg-brand-50")}
              >
                <Avatar staff={s} size={26} />
                <span className="font-medium">{s.name}</span>
                <span className="text-xs text-slate-400">
                  {s.position} · {deptName(s.departmentId)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className={cn("flex items-end gap-2 rounded-2xl border px-2 py-1.5 transition", whisper ? "border-whisper-300 bg-whisper-50/60" : "border-slate-200 bg-slate-50 focus-within:border-brand-500 focus-within:bg-white")}>
        <button onClick={() => fileRef.current?.click()} className="rounded-lg p-2 text-slate-400 hover:bg-slate-200/60 hover:text-slate-600" title="파일 첨부">
          <Paperclip size={18} />
        </button>
        {!isDm && (
          <>
            <button
              onClick={() => {
                const el = ref.current!;
                const next = text + (text && !text.endsWith(" ") ? " @" : "@");
                setText(next);
                updateMentionQuery(next, next.length);
                requestAnimationFrame(() => el.focus());
              }}
              className="rounded-lg p-2 text-slate-400 hover:bg-slate-200/60 hover:text-slate-600"
              title="멘션"
            >
              <AtSign size={18} />
            </button>
            <button
              onClick={() => setWhisper((w) => !w)}
              className={cn("rounded-lg p-2 transition", whisper ? "bg-whisper-100 text-whisper-600" : "text-slate-400 hover:bg-slate-200/60 hover:text-slate-600")}
              title="귓속말 (태그한 사람에게만 보이기)"
              aria-pressed={whisper}
            >
              {whisper ? <Lock size={18} /> : <LockOpen size={18} />}
            </button>
          </>
        )}
        <button
          onClick={() => setImportant((v) => !v)}
          className={cn("rounded-lg p-2 transition", important ? "bg-rose-100 text-rose-600" : "text-slate-400 hover:bg-slate-200/60 hover:text-slate-600")}
          title="중요 메시지 (사유 필수, 하루 2회)"
          aria-pressed={important}
        >
          <AlertCircle size={18} />
        </button>
        <textarea
          ref={ref}
          rows={1}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            updateMentionQuery(e.target.value, e.target.selectionStart);
          }}
          onKeyDown={onKeyDown}
          onClick={(e) => updateMentionQuery(text, e.currentTarget.selectionStart)}
          placeholder={whisper ? "@이름 으로 받을 사람을 지정하세요" : isDm ? "메시지 입력" : "메시지 입력 (@로 멘션, 🔒로 귓속말)"}
          className="scroll-thin max-h-32 min-h-[36px] flex-1 resize-none bg-transparent py-2 text-sm outline-none"
          style={{ fieldSizing: "content" } as React.CSSProperties}
        />
        <button onClick={submit} disabled={!canSend} className={cn("rounded-xl p-2 text-white transition disabled:opacity-30", important ? "bg-rose-600" : whisper ? "bg-whisper-600" : "bg-brand-600 hover:bg-brand-700")} title="전송">
          <SendHorizontal size={18} />
        </button>
      </div>

      <input
        ref={fileRef}
        type="file"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          // TODO(Supabase): Storage에 업로드 후 URL 저장
          sendMessage({ roomId: room.id, content: text.trim(), mentionIds, isPrivate: whisper && mentionIds.length > 0, file: { name: f.name, size: f.size } });
          setText("");
          setWhisper(false);
          e.target.value = "";
        }}
      />
    </div>
  );
}
