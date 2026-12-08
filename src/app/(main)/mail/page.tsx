"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowDownLeft, ArrowUpRight, Inbox, Loader2, Paperclip, PenLine, Plug, RefreshCw, Reply, Search, Send, Sparkles, Unplug, X } from "lucide-react";
import { useApp } from "@/lib/store";
import { fromSummary, getMailbox, isGmailMode, mailFromEmail, mailFromName, mailToNames, setGmailMode, upsertGmail } from "@/lib/integrations/mail";
import { loadGmailBody, mailFetch, startGmailConnect } from "@/lib/integrations/mailApi";
import { getStaff } from "@/lib/directory";
import { cn, formatBytes } from "@/lib/utils";
import type { AiSource, Mail, MailSummary } from "@/types";
import { Avatar, Badge } from "@/components/ui";
import { AiPanel } from "@/components/AiPanel";
import { askConfirm, showNotice } from "@/components/ConfirmHost";

type Folder = "inbox" | "sent" | "attach";
type GmailStatus = { configured: boolean; connected: boolean; email?: string; label?: string; restricted?: boolean; allowed?: string | null };

const NOTICE: Record<string, string> = {
  connected: "Gmail이 연결됐어요. 이제 AI 비서가 메일 MCP 서버를 통해 내 Gmail에서 찾아요.",
  denied: "Gmail 연결을 취소했어요.",
  not_configured: "아직 Google 클라이언트 설정이 없어요. GMAIL_SETUP.md를 보고 .env.local에 GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET을 넣어 주세요.",
};

/**
 * 메일함
 *  - 업무 메일함(시연용 가상 메일 · 서비스화 시 그룹웨어 메일)은 항상 보여 줌
 *  - Gmail 연결 시: 메일 MCP 서버(/api/mail/*)로 읽은 내 Gmail을 함께 보여 줌 ('Gmail' 배지)
 * 본인이 보내거나 받은 메일만 보여주며, AI 비서도 이 범위 안에서만 검색합니다.
 */
export default function MailPage() {
  return (
    <Suspense>
      <MailInner />
    </Suspense>
  );
}

function MailInner() {
  const router = useRouter();
  const params = useSearchParams();
  const { currentUserId, setHighlight } = useApp();
  const me = currentUserId!;
  const [status, setStatus] = useState<GmailStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [listError, setListError] = useState("");
  // Gmail 캐시는 모듈 변수라서, 바뀔 때마다 숫자를 올려 다시 그림
  const [version, setVersion] = useState(0);
  const bump = () => setVersion((v) => v + 1);
  const box = useMemo(
    () => getMailbox(me).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [me, version],
  );
  const gmail = isGmailMode(me);
  const [folder, setFolder] = useState<Folder>("inbox");
  const [q, setQ] = useState("");
  // undefined = 주소의 ?open= 값을 따름, null = 사용자가 닫음
  const [openState, setOpenId] = useState<string | null | undefined>(undefined);
  const openId = openState === undefined ? params.get("open") : openState;
  const [aiOpen, setAiOpen] = useState(true);
  const [found, setFound] = useState<string[]>([]);
  const [openError, setOpenError] = useState("");
  const notice = params.get("gmail");
  const [noticeHidden, setNoticeHidden] = useState(false);

  const loadGmail = useCallback(async () => {
    setLoading(true);
    setListError("");
    try {
      const [inbox, sent] = await Promise.all(
        (["inbox", "sent"] as const).map((f) => mailFetch(`/api/mail/list?folder=${f}`, me).then((r) => r.json() as Promise<{ connected: boolean; email?: string; mails: MailSummary[]; error?: string }>)),
      );
      if (!inbox.connected) {
        setGmailMode(me, false);
        setStatus((s) => (s ? { ...s, connected: false } : s));
      } else {
        upsertGmail(me, [...inbox.mails, ...sent.mails].map((s) => fromSummary(s, me)));
        if (inbox.error || sent.error) setListError(inbox.error ?? sent.error ?? "");
      }
    } catch {
      setListError("메일 목록을 불러오지 못했어요.");
    }
    setLoading(false);
    bump();
  }, [me]);

  useEffect(() => {
    let alive = true;
    mailFetch("/api/gmail/status", me)
      .then((r) => r.json() as Promise<GmailStatus>)
      .then((s) => {
        if (!alive) return;
        setStatus(s);
        if (s.connected) loadGmail();
        else {
          setGmailMode(me, false);
          bump();
        }
      })
      .catch(() => alive && setStatus({ configured: false, connected: false }));
    return () => {
      alive = false;
    };
  }, [loadGmail, me]);

  const disconnect = async () => {
    if (!(await askConfirm({ title: "Gmail 연결을 해제할까요?", body: "구글 계정의 이 앱 권한도 함께 회수돼요. 업무 메일함은 그대로 보여요.", confirmLabel: "해제", danger: true }))) return;
    await mailFetch("/api/gmail/status", me, { method: "DELETE" });
    setGmailMode(me, false);
    setStatus((s) => (s ? { ...s, connected: false, email: undefined } : s));
    setFound([]);
    setOpenId(null);
    bump();
  };

  const list = box
    .filter((m) => (folder === "inbox" ? m.toIds.includes(me) : folder === "sent" ? m.fromId === me : !!m.attachments?.length))
    .filter((m) => !q || m.subject.includes(q) || m.body.includes(q) || mailFromName(m).includes(q));
  const open = openId ? box.find((m) => m.id === openId) : undefined;

  // Gmail 메일을 열면 원문을 MCP read_mail로 불러옴
  useEffect(() => {
    if (!open || open.source !== "gmail" || open.bodyLoaded) return;
    let alive = true;
    loadGmailBody(me, open)
      .then(() => alive && bump())
      .catch((e) => alive && setOpenError(e instanceof Error ? e.message : "메일을 열 수 없어요."));
    return () => {
      alive = false;
    };
  }, [open, me]);

  const select = (id: string | null) => {
    setOpenError("");
    setOpenId(id);
  };

  const openMail = (id: string) => {
    bump(); // AI 검색으로 새로 들어온 Gmail 메일 반영
    const m = getMailbox(me).find((x) => x.id === id);
    if (m) setFolder(m.fromId === me && !m.toIds.includes(me) ? "sent" : "inbox");
    select(id);
    setTimeout(() => document.getElementById(`mail-${id}`)?.scrollIntoView({ block: "center", behavior: "smooth" }), 50);
  };

  const openSource = (s: AiSource) => {
    if (s.mailId) openMail(s.mailId);
    else if (s.messageId && s.roomId) {
      setHighlight(s.roomId, [s.messageId]);
      router.push(`/chats/${s.roomId}`);
    }
  };

  const counts = {
    inbox: box.filter((m) => m.toIds.includes(me)).length,
    sent: box.filter((m) => m.fromId === me).length,
    attach: box.filter((m) => m.attachments?.length).length,
  };

  return (
    <div className="flex min-w-0 flex-1 bg-white">
      {/* 폴더 */}
      <aside className="flex w-[170px] shrink-0 flex-col border-r border-slate-200 px-2.5 py-4">
        <h1 className="mb-3 px-2 text-lg font-bold">메일</h1>
        <button onClick={() => showNotice({ title: "메일 쓰기는 지원하지 않아요", body: "메일은 읽기 전용으로 연동돼요. AI가 메일을 대신 보내거나 지우지 못하게 한 보안 설계예요." })} className="mb-3 flex items-center justify-center gap-1.5 rounded-xl bg-brand-600 py-2 text-sm font-medium text-white hover:bg-brand-700">
          <PenLine size={14} /> 메일쓰기
        </button>
        {(
          [
            ["inbox", "받은메일함", Inbox],
            ["sent", "보낸메일함", Send],
            ["attach", "첨부 메일", Paperclip],
          ] as const
        ).map(([k, label, Icon]) => (
          <button key={k} onClick={() => setFolder(k)} className={cn("flex items-center gap-2 rounded-lg px-2 py-1.5 text-[13px]", folder === k ? "bg-brand-50 font-medium text-brand-700" : "text-slate-600 hover:bg-slate-50")}>
            <Icon size={14} />
            <span className="flex-1 text-left">{label}</span>
            <span className="text-[11px] text-slate-400">{counts[k]}</span>
          </button>
        ))}

        {/* 연동 상태 */}
        <div className="mt-auto rounded-lg bg-slate-50 p-2 text-[11px] leading-relaxed text-slate-500">
          {status?.connected ? (
            <>
              <div className="flex items-center gap-1 font-medium text-emerald-700">
                <Plug size={12} /> Gmail 연결됨
              </div>
              <div className="truncate" title={status.email}>
                {status.email}
              </div>
              {status.label ? (
                <div className="mt-0.5 rounded bg-emerald-50 px-1 text-emerald-700">🔒 &apos;{status.label}&apos; 라벨 메일만 공개</div>
              ) : (
                <div className="mt-0.5 rounded bg-amber-50 px-1 text-amber-700">⚠️ 전체 메일 공개 중</div>
              )}
              <div className="mt-0.5 text-slate-400">메일 MCP 서버 · 읽기 전용</div>
              <div className="mt-0.5 text-slate-400">업무 메일함과 함께 보여요</div>
              <div className="mt-1.5 flex gap-1">
                <button onClick={loadGmail} disabled={loading} className="flex items-center gap-0.5 rounded bg-white px-1.5 py-0.5 ring-1 ring-slate-200 hover:bg-slate-100 disabled:opacity-50" title="새로고침">
                  <RefreshCw size={10} className={cn(loading && "animate-spin")} /> 새로고침
                </button>
                <button onClick={disconnect} className="flex items-center gap-0.5 rounded bg-white px-1.5 py-0.5 text-rose-600 ring-1 ring-slate-200 hover:bg-rose-50">
                  <Unplug size={10} /> 해제
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="mb-1">
                <Plug size={12} className="mb-0.5 inline" /> 지금은 시연용 가상 메일
              </div>
              <button
                onClick={() => startGmailConnect(me).catch((e) => setListError(e instanceof Error ? e.message : "연결을 시작하지 못했어요."))}
                className="flex w-full items-center justify-center gap-1 rounded-md bg-white py-1 font-medium text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50"
              >
                Gmail 연결
              </button>
              <div className="mt-1 text-[10px] text-slate-400">연결한 계정({getStaff(me)?.name})에서만 보여요</div>
              {status?.restricted && (
                <div className="mt-0.5 text-[10px] text-slate-500">{status.allowed ? `🔒 지정된 Gmail만 연결 가능: ${status.allowed}` : "🔒 이 계정은 연결할 Gmail이 지정되지 않았어요"}</div>
              )}
              {status && !status.configured && <div className="mt-1 text-[10px] text-amber-700">Google 클라이언트 설정 필요 (GMAIL_SETUP.md)</div>}
            </>
          )}
        </div>
      </aside>

      {/* 목록 */}
      <section className={cn("flex min-w-0 flex-col border-r border-slate-200", open ? "w-[360px] shrink-0" : "flex-1")}>
        <div className="flex items-center gap-2 border-b border-slate-100 px-3 py-2.5">
          <label className="flex flex-1 items-center gap-2 rounded-lg bg-slate-100 px-2.5 py-1.5">
            <Search size={14} className="text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="제목·내용·보낸 사람" className="flex-1 bg-transparent text-[13px] outline-none" />
          </label>
          {!aiOpen && (
            <button onClick={() => setAiOpen(true)} className="flex items-center gap-1 rounded-lg bg-brand-600 px-2.5 py-1.5 text-xs font-medium text-white">
              <Sparkles size={13} /> AI 비서
            </button>
          )}
        </div>
        {notice && !noticeHidden && (
          <div className={cn("flex items-start justify-between gap-2 px-3 py-1.5 text-[11.5px]", notice === "connected" ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800")}>
            <span>{notice === "error" ? `Gmail 연결 실패: ${params.get("msg") ?? ""}` : (NOTICE[notice] ?? "")}</span>
            <button onClick={() => setNoticeHidden(true)} aria-label="닫기">
              <X size={12} />
            </button>
          </div>
        )}
        {listError && <div className="bg-rose-50 px-3 py-1.5 text-[11.5px] text-rose-700">{listError}</div>}
        {found.length > 0 && (
          <div className="flex items-center justify-between bg-amber-50 px-3 py-1.5 text-[11px] text-amber-800">
            AI가 찾은 메일 {found.length}건을 노란색으로 표시했어요
            <button onClick={() => setFound([])} className="text-amber-600 hover:underline">
              표시 지우기
            </button>
          </div>
        )}
        <ul className="scroll-thin flex-1 overflow-y-auto">
          {list.map((m) => (
            <MailRow key={m.id} m={m} me={me} active={m.id === openId} found={found.includes(m.id)} onClick={() => select(m.id)} />
          ))}
          {loading && !list.length && (
            <li className="flex items-center justify-center gap-1.5 py-16 text-sm text-slate-400">
              <Loader2 size={14} className="animate-spin" /> Gmail에서 불러오는 중…
            </li>
          )}
          {!loading && !list.length && <li className="py-16 text-center text-sm text-slate-400">{gmail ? (status?.label ? `최근 60일 '${status.label}' 라벨 메일이 없어요.` : "최근 60일 메일이 없어요.") : "메일이 없어요."}</li>}
        </ul>
      </section>

      {/* 본문 */}
      {open && (
        <section className="scroll-thin min-w-0 flex-1 overflow-y-auto px-6 py-5">
          <div className="mb-3 flex items-start justify-between gap-3">
            <h2 className="text-lg leading-snug font-semibold">{open.subject}</h2>
            <button onClick={() => select(null)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100" aria-label="닫기">
              <X size={18} />
            </button>
          </div>
          <div className="mb-4 flex items-center gap-3 border-b border-slate-100 pb-4">
            <Avatar staff={getStaff(open.fromId)} size={38} />
            <div className="text-[13px]">
              <div className="font-medium">
                {mailFromName(open)} <span className="font-normal text-slate-400">&lt;{mailFromEmail(open)}&gt;</span>
              </div>
              <div className="text-xs text-slate-500">
                받는 사람: {mailToNames(open).join(", ")} · {open.date}
              </div>
            </div>
          </div>
          {open.source === "gmail" && !open.bodyLoaded ? (
            openError ? (
              <p className="text-sm text-rose-600">{openError}</p>
            ) : (
              <p className="flex items-center gap-1.5 text-sm text-slate-400">
                <Loader2 size={14} className="animate-spin" /> 원문을 불러오는 중…
              </p>
            )
          ) : (
            <p className="text-[14.5px] leading-[1.85] whitespace-pre-wrap text-slate-800">{open.body}</p>
          )}
          {!!open.attachments?.length && open.bodyLoaded !== false && (
            <ul className="mt-5 space-y-1.5">
              {open.attachments.map((a) => (
                <li key={a.name} className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-[13px]">
                  <Paperclip size={13} className="text-slate-400" />
                  <span className="flex-1 truncate">{a.name}</span>
                  <span className="text-xs text-slate-400">{formatBytes(a.size)}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-6 flex gap-2">
            <button onClick={() => showNotice({ title: "답장은 지원하지 않아요", body: "메일은 읽기 전용으로 연동돼요. 답장은 사용하시는 메일 프로그램에서 보내 주세요." })} className="flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-500">
              <Reply size={13} /> 답장 (읽기 전용)
            </button>
          </div>
        </section>
      )}

      {/* AI 패널 */}
      {aiOpen && (
        <aside className="flex w-[340px] shrink-0 flex-col border-l border-slate-200 bg-slate-50/50">
          <div className="flex items-center justify-between border-b border-slate-200 bg-white px-3 py-2.5">
            <span className="flex items-center gap-1.5 text-sm font-semibold">
              <Sparkles size={15} className="text-brand-600" /> AI 비서
              {gmail && <span className="rounded bg-rose-50 px-1.5 text-[10px] font-medium text-rose-600">Gmail · MCP</span>}
            </span>
            <button onClick={() => setAiOpen(false)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100" aria-label="AI 비서 닫기">
              <X size={16} />
            </button>
          </div>
          <AiPanel
            mode="mail"
            suggestions={["신동현 팀장님이 보낸 연차보고서 메일 찾아줘", "이번 주 첨부파일 있는 메일 찾아줘", "사업비 이월 마감 언제야?", "내가 보낸 장학금 증빙 메일 찾아줘"]}
            selectedMail={open}
            onOpenMail={openMail}
            onResults={(ids) => {
              setFound(ids);
              bump();
            }}
            onOpenSource={openSource}
          />
        </aside>
      )}
    </div>
  );
}

function MailRow({ m, me, active, found, onClick }: { m: Mail; me: string; active: boolean; found: boolean; onClick: () => void }) {
  const sent = m.fromId === me;
  const to = mailToNames(m);
  const who = sent ? `→ ${to[0] ?? ""}${to.length > 1 ? ` 외 ${to.length - 1}` : ""}` : mailFromName(m);
  return (
    <li id={`mail-${m.id}`}>
      <button onClick={onClick} className={cn("flex w-full flex-col gap-0.5 border-b border-slate-100 px-3 py-2.5 text-left", active ? "bg-brand-50" : found ? "bg-amber-50 ring-1 ring-amber-300 ring-inset" : "hover:bg-slate-50")}>
        <div className="flex items-center gap-1.5 text-[12px]">
          {sent ? <ArrowUpRight size={12} className="text-emerald-600" /> : <ArrowDownLeft size={12} className="text-brand-600" />}
          <span className="truncate font-medium text-slate-700">{who}</span>
          {m.source === "gmail" && <span className="shrink-0 rounded bg-rose-50 px-1 text-[10px] font-medium text-rose-600">Gmail</span>}
          {m.subject.startsWith("[그룹메일]") && <Badge>그룹</Badge>}
          <span className="ml-auto shrink-0 text-[11px] text-slate-400">{m.date.slice(5).replace("-", "/")}</span>
        </div>
        <div className="flex items-center gap-1 text-[13px] font-semibold text-slate-800">
          <span className="truncate">{m.subject}</span>
          {!!m.attachments?.length && <Paperclip size={12} className="shrink-0 text-slate-400" />}
        </div>
        <div className="truncate text-[12px] text-slate-500">{m.body}</div>
      </button>
    </li>
  );
}
