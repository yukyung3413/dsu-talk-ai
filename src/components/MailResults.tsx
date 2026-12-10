"use client";

import { useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Check, ExternalLink, Paperclip, Share2 } from "lucide-react";
import { getStaff } from "@/lib/directory";
import { getMail, mailFromEmail, mailFromName, mailToNames } from "@/lib/integrations/mail";
import { loadGmailBody } from "@/lib/integrations/mailApi";
import { cn, formatBytes } from "@/lib/utils";
import type { Mail } from "@/types";
import { Avatar, Modal } from "./ui";

/**
 * 메일 첨부 목록 — 앱에서는 첨부를 열지 않음 (메일은 읽기 전용 연동)
 *  - Gmail 메일: 원래 Gmail 화면에서 열도록 링크
 *  - 시연용 가상 메일: 이름만 있는 가상 첨부라고 표시
 */
export function MailAttachments({ mail, tone = "plain" }: { mail: Mail; tone?: "plain" | "boxed" }) {
  if (!mail.attachments?.length || mail.bodyLoaded === false) return null;
  const gmail = mail.source === "gmail";
  const gmailUrl = gmail ? `https://mail.google.com/mail/u/0/#all/${mail.id.replace(/^g_/, "")}` : "";
  return (
    <div className="mt-4">
      <ul className="space-y-1.5">
        {mail.attachments.map((a) => (
          <li key={a.name} className={cn("flex items-center gap-2 rounded-lg px-3 py-2 text-[13px]", tone === "boxed" ? "border border-slate-200" : "bg-slate-50")}>
            <Paperclip size={13} className="shrink-0 text-slate-400" />
            <span className="flex-1 truncate">{a.name}</span>
            <span className="shrink-0 text-xs text-slate-400">{formatBytes(a.size)}</span>
            {gmail ? (
              <a href={gmailUrl} target="_blank" rel="noopener noreferrer" className="flex shrink-0 items-center gap-0.5 text-xs font-medium text-brand-600 hover:underline">
                Gmail에서 열기 <ExternalLink size={11} />
              </a>
            ) : (
              <span className="shrink-0 rounded bg-slate-200/70 px-1.5 py-0.5 text-[10px] text-slate-500">시연용 가상 첨부</span>
            )}
          </li>
        ))}
      </ul>
      <p className="mt-1.5 text-[11px] text-slate-400">
        {gmail ? "첨부 원본은 Gmail에서 열어요 (연결한 Gmail 계정으로 로그인돼 있어야 해요)." : "첨부는 이름만 있는 가상 파일이에요. 서비스화 시 그룹웨어에서 원본을 열도록 연결됩니다."}
      </p>
    </div>
  );
}

/** AI 비서 메일 검색 결과 카드 + 상세 보기 */
/**
 * 메일 보기 창 — 어느 화면에서든 그 자리에서 메일을 열어 봄 (채팅방을 벗어나지 않음)
 *  - show(메일 또는 id): 본인 메일함에 있는 메일만 열림 (공유받은 메일이라도 원문은 받은 사람만)
 *  - onShare를 주면 창 안에 [채팅방에 공유] 버튼, isShared로 이미 공유한 메일은 "공유됨"
 */
export function useMailViewer(userId: string, opts: { onShare?: (m: Mail) => void; isShared?: (mailId: string) => boolean } = {}) {
  const [open, setOpen] = useState<Mail | null>(null);
  const [error, setError] = useState("");

  const show = async (target: Mail | string) => {
    const m = typeof target === "string" ? getMail(userId, target) : target;
    if (!m) return false;
    setError("");
    setOpen(m);
    try {
      const full = await loadGmailBody(userId, m);
      setOpen((cur) => (cur?.id === m.id ? full : cur));
    } catch (e) {
      setError(e instanceof Error ? e.message : "메일을 열 수 없어요.");
    }
    return true;
  };

  const shared = !!open && !!opts.isShared?.(open.id);
  const modal = (
    <Modal open={!!open} onClose={() => setOpen(null)} title="메일 보기">
      {open && (
        <>
          <MailDetail mail={open} error={error} />
          {opts.onShare && (
            <div className="mt-4 flex justify-end border-t border-slate-100 pt-3">
              <button
                disabled={shared}
                onClick={() => opts.onShare!(open)}
                className={cn(
                  "flex items-center gap-1.5 rounded-xl px-3 py-2 text-[13px] font-medium",
                  shared ? "bg-slate-100 text-slate-400" : "bg-brand-600 text-white hover:bg-brand-700",
                )}
              >
                {shared ? <Check size={14} /> : <Share2 size={14} />}
                {shared ? "이 방에 공유됨" : "채팅방에 공유"}
              </button>
            </div>
          )}
        </>
      )}
    </Modal>
  );
  return { show, modal };
}

export function MailResults({ mailIds, userId }: { mailIds: string[]; userId: string }) {
  const viewer = useMailViewer(userId);
  // 상세 조회도 본인 메일함 기준으로 다시 확인
  const list = mailIds.map((id) => getMail(userId, id)).filter((m): m is Mail => !!m);
  if (!list.length) return null;

  return (
    <>
      <ul className="mt-2 divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {list.map((m) => {
          const sent = m.fromId === userId;
          const to = mailToNames(m);
          return (
            <li key={m.id}>
              <button onClick={() => viewer.show(m)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-slate-50">
                {sent ? <ArrowUpRight size={14} className="shrink-0 text-emerald-500" /> : <ArrowDownLeft size={14} className="shrink-0 text-brand-500" />}
                <span className="w-16 shrink-0 truncate text-[13px] text-slate-600">
                  {sent ? `→ ${to[0] ?? ""}` : mailFromName(m)}
                  {sent && to.length > 1 ? ` 외${to.length - 1}` : ""}
                </span>
                <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-slate-800">{m.subject}</span>
                {!!m.attachments?.length && <Paperclip size={13} className="shrink-0 text-slate-400" />}
                <span className="shrink-0 text-[11px] text-slate-400">{m.date.slice(5).replace("-", "/")}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {viewer.modal}
    </>
  );
}

function MailDetail({ mail, error }: { mail: Mail; error: string }) {
  const staffFrom = getStaff(mail.fromId);
  const gmail = mail.source === "gmail";
  return (
    <div>
      <h3 className="text-[15px] leading-snug font-semibold">{mail.subject}</h3>
      <div className="mt-3 flex items-center gap-2.5">
        <Avatar staff={staffFrom} size={34} />
        <div className="text-[13px]">
          <div className="font-medium">
            {mailFromName(mail)} <span className="font-normal text-slate-400">&lt;{mailFromEmail(mail)}&gt;</span>
          </div>
          <div className="text-xs text-slate-500">
            받는 사람: {mailToNames(mail).join(", ")} · {mail.date}
          </div>
        </div>
      </div>
      <p className="mt-4 text-[14px] leading-relaxed whitespace-pre-wrap text-slate-700">{gmail && !mail.bodyLoaded && !error ? "원문을 불러오는 중…" : mail.body}</p>
      {error && <p className="mt-2 text-xs text-rose-600">{error}</p>}
      <MailAttachments mail={mail} />
      <p className="mt-5 text-[11px] text-slate-400">{gmail ? "※ 연결된 Gmail 원문 (메일 MCP 서버 · 읽기 전용)" : "※ 가상 메일입니다. 서비스화 시 그룹웨어 메일 원문으로 연결됩니다."}</p>
    </div>
  );
}
