"use client";

import { useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Paperclip } from "lucide-react";
import { getStaff } from "@/lib/directory";
import { getMail, mailFromEmail, mailFromName, mailToNames } from "@/lib/integrations/mail";
import { loadGmailBody } from "@/lib/integrations/mailApi";
import { formatBytes } from "@/lib/utils";
import type { Mail } from "@/types";
import { Avatar, Modal } from "./ui";

/** AI 비서 메일 검색 결과 카드 + 상세 보기 */
export function MailResults({ mailIds, userId }: { mailIds: string[]; userId: string }) {
  const [open, setOpen] = useState<Mail | null>(null);
  const [error, setError] = useState("");
  // 상세 조회도 본인 메일함 기준으로 다시 확인
  const list = mailIds.map((id) => getMail(userId, id)).filter((m): m is Mail => !!m);
  if (!list.length) return null;

  const show = async (m: Mail) => {
    setError("");
    setOpen(m);
    try {
      setOpen(await loadGmailBody(userId, m));
    } catch (e) {
      setError(e instanceof Error ? e.message : "메일을 열 수 없어요.");
    }
  };

  return (
    <>
      <ul className="mt-2 divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {list.map((m) => {
          const sent = m.fromId === userId;
          const to = mailToNames(m);
          return (
            <li key={m.id}>
              <button onClick={() => show(m)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-slate-50">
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

      <Modal open={!!open} onClose={() => setOpen(null)} title="메일 보기">
        {open && <MailDetail mail={open} error={error} />}
      </Modal>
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
      {!!mail.attachments?.length && mail.bodyLoaded !== false && (
        <ul className="mt-4 space-y-1.5">
          {mail.attachments.map((a) => (
            <li key={a.name} className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-[13px]">
              <Paperclip size={13} className="text-slate-400" />
              <span className="flex-1 truncate">{a.name}</span>
              <span className="text-xs text-slate-400">{formatBytes(a.size)}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-5 text-[11px] text-slate-400">{gmail ? "※ 연결된 Gmail 원문 (메일 MCP 서버 · 읽기 전용)" : "※ 가상 메일입니다. 서비스화 시 그룹웨어 메일 원문으로 연결됩니다."}</p>
    </div>
  );
}
