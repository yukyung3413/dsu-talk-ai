"use client";

import { useState } from "react";
import { AlertCircle, Ban, FileText, Lock, Mail, Trash2 } from "lucide-react";
import { getMail } from "@/lib/integrations/mail";
import { getStaff } from "@/lib/directory";
import { useApp } from "@/lib/store";
import { cn, formatBytes, formatTime } from "@/lib/utils";
import type { Message, Room } from "@/types";
import { Avatar, Modal } from "./ui";
import { useMailViewer } from "./MailResults";
import { askConfirm } from "@/components/ConfirmHost";

/** 본문 속 @이름을 강조 표시 */
function renderContent(content: string, room: Room, me: string) {
  const names = room.memberIds.map((id) => getStaff(id)).filter(Boolean).map((s) => s!.name);
  if (!names.length || !content.includes("@")) return content;
  const re = new RegExp(`(@(?:${names.join("|")}))`, "g");
  return content.split(re).map((part, i) => {
    if (!part.startsWith("@") || !names.includes(part.slice(1))) return part;
    const isMe = getStaff(me)?.name === part.slice(1);
    return (
      <span key={i} className={cn("rounded px-0.5 font-semibold", isMe ? "bg-amber-200/70 text-amber-900" : "text-brand-600")}>
        {part}
      </span>
    );
  });
}

export function MessageBubble({ message, room, me, showSender, highlighted }: { message: Message; room: Room; me: string; showSender: boolean; highlighted?: boolean }) {
  if (message.system) {
    const who = getStaff(message.senderId)?.name;
    return (
      <div className="my-2 text-center text-xs text-slate-400">
        {message.content.startsWith("'") ? message.content : `${who}님이 ${message.content}`}
      </div>
    );
  }

  const mine = message.senderId === me;
  const sender = getStaff(message.senderId);

  if (message.deletedAt) {
    return (
      <div id={`msg-${message.id}`} className={cn("flex gap-2", mine ? "justify-end" : "justify-start", showSender ? "mt-3" : "mt-1")}>
        {!mine && <div className="w-9 shrink-0">{showSender && <Avatar staff={sender} size={36} />}</div>}
        <div className={cn("flex max-w-[70%] flex-col", mine ? "items-end" : "items-start")}>
          {!mine && showSender && <div className="mb-1 text-xs font-medium text-slate-600">{sender?.name}</div>}
          <div className={cn("flex items-end gap-1.5", mine && "flex-row-reverse")}>
            <div className="flex items-center gap-1.5 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-[13px] text-slate-400">
              <Ban size={13} /> 삭제된 메시지입니다.
            </div>
            <span className="shrink-0 text-[10px] text-slate-400">{formatTime(message.createdAt)}</span>
          </div>
        </div>
      </div>
    );
  }
  const mentionedMe = !message.isPrivate && message.mentionIds.includes(me);
  const whisperLabel = message.isPrivate
    ? mine
      ? `${message.recipientIds.map((id) => getStaff(id)?.name).join(", ")}님에게만`
      : message.recipientIds.length > 1
        ? `나 외 ${message.recipientIds.length - 1}명에게 보낸 귓속말`
        : "나에게만 보낸 귓속말"
    : null;

  return (
    <div id={`msg-${message.id}`} className={cn("group flex gap-2 rounded-xl transition-colors duration-700", mine ? "justify-end" : "justify-start", showSender ? "mt-3" : "mt-1", highlighted && "bg-amber-100/80 ring-2 ring-amber-300")}>
      {!mine && <div className="w-9 shrink-0">{showSender && <Avatar staff={sender} size={36} />}</div>}
      <div className={cn("flex max-w-[70%] flex-col", mine ? "items-end" : "items-start")}>
        {!mine && showSender && (
          <div className="mb-1 text-xs font-medium text-slate-600">
            {sender?.name} <span className="font-normal text-slate-400">{sender?.position}</span>
            {room.ownerId === sender?.id && <span className="ml-1 rounded bg-amber-100 px-1 text-[10px] text-amber-700">방장</span>}
          </div>
        )}
        {message.important && (
          <div className="mb-1 flex max-w-full items-center gap-1 text-[11px] font-medium text-rose-600">
            <AlertCircle size={11} className="shrink-0" />
            <span className="truncate">
              {mine ? "중요로 보냄" : `${sender?.name}님이 중요로 보냄`}
              {message.importantReason && ` · 사유: ${message.importantReason}`}
            </span>
          </div>
        )}
        {whisperLabel && (
          <div className="mb-1 flex items-center gap-1 text-[11px] font-medium text-whisper-600">
            <Lock size={11} /> {whisperLabel}
          </div>
        )}
        <div className={cn("flex items-end gap-1.5", mine && "flex-row-reverse")}>
          <div
            className={cn(
              "rounded-2xl px-3.5 py-2 text-[14px] leading-relaxed whitespace-pre-wrap shadow-sm",
              message.isPrivate
                ? "border border-dashed border-whisper-300 bg-whisper-50 text-slate-800"
                : mine
                  ? "bg-brand-600 text-white"
                  : "bg-white text-slate-800",
              mine ? "rounded-tr-md" : "rounded-tl-md",
              mentionedMe && "ring-2 ring-amber-300",
              message.important && !message.isPrivate && (mine ? "ring-2 ring-rose-300" : "border border-rose-200"),
            )}
          >
            {message.mailCard && <MailCardView card={message.mailCard} me={me} mine={mine && !message.isPrivate} />}
            {message.file && (
              <div className={cn("mb-1 flex items-center gap-2 rounded-xl px-2.5 py-2", mine && !message.isPrivate ? "bg-white/15" : "bg-slate-100")}>
                <FileText size={18} className="shrink-0" />
                <div className="min-w-0">
                  <div className="truncate text-[13px] font-medium">{message.file.name}</div>
                  <div className={cn("text-[11px]", mine && !message.isPrivate ? "text-white/70" : "text-slate-500")}>{formatBytes(message.file.size)}</div>
                </div>
              </div>
            )}
            {message.content && (mine && !message.isPrivate ? <span className="[&_span]:!bg-white/20 [&_span]:!text-white">{renderContent(message.content, room, me)}</span> : renderContent(message.content, room, me))}
          </div>
          <span className="shrink-0 text-[10px] text-slate-400">{formatTime(message.createdAt)}</span>
          <DeleteMenu message={message} mine={mine} />
        </div>
      </div>
    </div>
  );
}

const DELETE_FOR_ALL_MS = 24 * 60 * 60 * 1000;

/** 말풍선에 마우스를 올리면 나타나는 삭제 버튼 → 나에게서 / 모두에게서 */
function DeleteMenu({ message, mine }: { message: Message; mine: boolean }) {
  const deleteMessage = useApp((s) => s.deleteMessage);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  // 렌더 중 Date.now()를 쓰지 않도록 메뉴를 열 때 계산
  const [canAll, setCanAll] = useState(false);

  const run = async (scope: "me" | "all") => {
    if (scope === "all" && !(await askConfirm({ title: "모든 대화 상대에게서 삭제할까요?", body: "'삭제된 메시지입니다'로 바뀌고 되돌릴 수 없어요.", confirmLabel: "삭제", danger: true }))) return;
    setBusy(true);
    const ok = await deleteMessage(message.id, scope);
    setBusy(false);
    if (ok) setOpen(false);
  };

  return (
    <>
      <button
        onClick={() => {
          setCanAll(mine && Date.now() - new Date(message.createdAt).getTime() < DELETE_FOR_ALL_MS);
          setOpen(true);
        }}
        className="shrink-0 rounded p-1 text-slate-300 opacity-0 group-hover:opacity-100 hover:bg-slate-100 hover:text-slate-500 focus:opacity-100"
        title="메시지 삭제"
        aria-label="메시지 삭제"
      >
        <Trash2 size={13} />
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="메시지 삭제">
        <div className="space-y-2">
          <button disabled={busy} onClick={() => run("me")} className="w-full rounded-xl border border-slate-200 px-4 py-3 text-left hover:bg-slate-50 disabled:opacity-50">
            <div className="text-sm font-medium">나에게서 삭제</div>
            <div className="mt-0.5 text-xs text-slate-500">내 화면에서만 사라져요. 다른 사람에게는 그대로 보여요.</div>
          </button>
          {mine && (
            <button disabled={busy || !canAll} onClick={() => run("all")} className="w-full rounded-xl border border-slate-200 px-4 py-3 text-left hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent">
              <div className="text-sm font-medium text-rose-600">모두에게서 삭제</div>
              <div className="mt-0.5 text-xs text-slate-500">{canAll ? "모든 참여자 화면에서 '삭제된 메시지입니다'로 바뀌어요." : "보낸 지 24시간이 지나서 모두에게서 삭제할 수 없어요."}</div>
            </button>
          )}
        </div>
      </Modal>
    </>
  );
}

/** 채팅방에 공유된 메일 카드 — 원문은 받은 사람 본인 메일함에 있을 때만 열림 */
function MailCardView({ card, me, mine }: { card: NonNullable<Message["mailCard"]>; me: string; mine: boolean }) {
  const own = !!getMail(me, card.mailId);
  const viewer = useMailViewer(me); // 메일함으로 이동하지 않고 채팅방 위에 창으로 열기
  return (
    <div className={cn("mb-1.5 w-72 max-w-full rounded-xl border px-3 py-2.5 text-left", mine ? "border-white/25 bg-white/10" : "border-slate-200 bg-slate-50")}>
      <div className={cn("mb-1 flex items-center gap-1.5 text-[11px]", mine ? "text-white/80" : "text-slate-500")}>
        <Mail size={12} /> 메일 공유 · {card.fromName} · {card.date}
      </div>
      <div className="text-[13px] leading-snug font-semibold">{card.subject}</div>
      <div className={cn("mt-1 text-xs leading-relaxed", mine ? "text-white/85" : "text-slate-600")}>{card.summary}</div>
      {own ? (
        <button onClick={() => viewer.show(card.mailId)} className={cn("mt-2 inline-block text-xs font-medium underline", mine ? "text-white" : "text-brand-600")}>
          원문 열기
        </button>
      ) : (
        <div className={cn("mt-2 text-[11px]", mine ? "text-white/70" : "text-slate-400")}>원문은 메일을 받은 사람만 열 수 있어요</div>
      )}
      {viewer.modal}
    </div>
  );
}
