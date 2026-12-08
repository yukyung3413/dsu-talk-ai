/**
 * 메일 연동 어댑터
 *
 *  - Gmail 연결 시:   메일 MCP 서버(/api/mail/*)가 가져온 본인 Gmail 메일을 사용
 *  - 프로토타입 모드: 가상 메일(data/mock.ts)에서 "내가 보내거나 받은 메일"만 반환
 *  - Supabase 모드:   로그인 시 DB에서 불러온 본인 메일함(RLS로 본인 것만)을 캐시해서 사용
 *  - 서비스화 시:     학교 그룹웨어 메일(POP3S/IMAP)을 같은 MCP 서버의 저장소로 추가
 *
 * ⚠️ 권한 원칙: 메일 검색은 반드시 본인 메일함 안에서만 수행합니다.
 */

import { mails } from "@/data/mock";
import { getStaff } from "@/lib/directory";
import type { Mail, MailDetail, MailSummary } from "@/types";

let cache: Mail[] | null = null;
let gmail: Mail[] | null = null; // Gmail 연결 중이면 배열 (빈 배열이어도 Gmail 모드)
let gmailOwner: string | null = null; // 이 Gmail 캐시의 주인 (다른 계정으로 바뀌면 쓰지 않음)

/** Supabase에서 불러온 본인 메일함 저장 (null이면 가상 데이터 사용) */
export function setMailboxCache(list: Mail[] | null) {
  cache = list;
}

export const isGmailMode = (userId: string) => gmail !== null && gmailOwner === userId;

/** Gmail 모드 켜기/끄기 (끄면 캐시를 비우고 가상 메일로). 다른 사람의 캐시는 버림 */
export function setGmailMode(userId: string, on: boolean) {
  if (!on || gmailOwner !== userId) gmail = null;
  gmailOwner = on ? userId : null;
  if (on) gmail ??= [];
}

/** MCP 결과 → 화면에서 쓰는 Mail 형식. 보낸 메일이면 fromId=나, 받은 메일이면 toIds에 나 */
export function fromSummary(s: MailSummary | MailDetail, userId: string): Mail {
  const detail = "body" in s;
  return {
    id: `g_${s.id}`,
    source: "gmail",
    fromId: s.sent ? userId : `ext:${s.fromEmail}`,
    toIds: s.sent ? [] : [userId],
    fromName: s.from,
    fromEmail: s.fromEmail,
    toNames: s.to,
    subject: s.subject,
    body: detail ? (s as MailDetail).body : s.snippet,
    bodyLoaded: detail,
    date: s.date,
    attachments: detail ? (s as MailDetail).attachments : s.hasAttachment ? [{ name: "첨부파일", size: 0 }] : undefined,
  };
}

/** Gmail 메일을 캐시에 추가/갱신 (원문을 이미 받은 메일은 미리보기로 덮지 않음) */
export function upsertGmail(userId: string, list: Mail[]) {
  setGmailMode(userId, true);
  if (gmail === null) gmail = [];
  for (const m of list) {
    const i = gmail.findIndex((x) => x.id === m.id);
    if (i < 0) gmail.push(m);
    else if (m.bodyLoaded || !gmail[i].bodyLoaded) gmail[i] = m;
  }
}

/** 업무 메일함(가상 데이터 · 서비스화 시 그룹웨어 메일) — 본인이 보내거나 받은 메일만 */
export function getWorkMailbox(userId: string): Mail[] {
  const source = cache ?? mails;
  return source.filter((m) => m.fromId === userId || m.toIds.includes(userId));
}

/** 내 메일함 = 업무 메일함 + (연결했다면) 내 Gmail. Gmail 메일은 source: "gmail" 로 구분 */
export function getMailbox(userId: string): Mail[] {
  const work = getWorkMailbox(userId);
  if (gmail !== null && gmailOwner === userId) return [...gmail, ...work];
  return work;
}

export function getMail(userId: string, mailId: string): Mail | undefined {
  return getMailbox(userId).find((m) => m.id === mailId);
}

/** 보낸 사람 표시 이름 (교직원이면 디렉터리 이름, Gmail이면 헤더 이름) */
export function mailFromName(m: Mail) {
  return m.fromName ?? getStaff(m.fromId)?.name ?? "(알 수 없음)";
}

export function mailFromEmail(m: Mail) {
  return m.fromEmail ?? getStaff(m.fromId)?.email ?? "";
}

/** 받는 사람 이름 목록 */
export function mailToNames(m: Mail) {
  return m.toNames ?? m.toIds.map((id) => getStaff(id)?.name ?? "").filter(Boolean);
}
