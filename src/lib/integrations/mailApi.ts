"use client";

import { supabase } from "@/lib/supabase/client";
import type { Mail, MailDetail } from "@/types";
import { fromSummary, upsertGmail } from "./mail";

/**
 * 메일 서버 API 호출 — 누가 요청하는지 서버가 확인할 수 있도록 로그인 정보를 함께 보냄
 *  - Supabase 모드: 로그인 토큰 (서버가 Supabase에 검증)
 *  - 프로토타입 모드: 시연용 교직원 id
 * Gmail 연결은 연결한 교직원에게만 묶여서, 같은 브라우저라도 다른 계정으로 로그인하면 보이지 않음.
 */
export async function mailFetch(path: string, staffId: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  if (supabase) {
    const { data } = await supabase.auth.getSession();
    if (data.session?.access_token) headers.set("Authorization", `Bearer ${data.session.access_token}`);
  } else headers.set("X-Demo-Staff", staffId);
  return fetch(path, { ...init, headers });
}

/** 로그인 정보를 붙인 서버 API 호출 (메일 외 기능에서도 같이 씀: 게시글 수정 등) */
export const authFetch = mailFetch;

/** Gmail 메일 원문 불러오기 (MCP read_mail) */
export async function loadGmailBody(userId: string, mail: Mail): Promise<Mail> {
  if (mail.source !== "gmail" || mail.bodyLoaded) return mail;
  const res = await mailFetch(`/api/mail/read?id=${encodeURIComponent(mail.id.slice(2))}`, userId);
  const json = (await res.json()) as { mail?: MailDetail; error?: string };
  if (!json.mail) throw new Error(json.error ?? "메일을 열 수 없어요.");
  const full = fromSummary(json.mail, userId);
  upsertGmail(userId, [full]);
  return full;
}

/** "Gmail 연결" — 서버에서 구글 동의 화면 주소를 받아 이동 */
export async function startGmailConnect(staffId: string) {
  const res = await mailFetch("/api/gmail/connect", staffId, { method: "POST" });
  const json = (await res.json()) as { url?: string; error?: string };
  if (json.url) window.location.href = json.url;
  else if (json.error === "not_configured") throw new Error("아직 Google 클라이언트 설정이 없어요. GMAIL_SETUP.md를 보고 .env.local에 GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET을 넣어 주세요.");
  else throw new Error(json.error ?? "연결을 시작하지 못했어요.");
}
