import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { staff } from "@/data/mock";
import type { MailDetail, MailSummary } from "@/types";

/**
 * Gmail 연동 (서버 전용)
 *
 * .env.local
 *   GOOGLE_CLIENT_ID=...apps.googleusercontent.com
 *   GOOGLE_CLIENT_SECRET=...
 *   GMAIL_TOKEN_SECRET=아무 긴 문자열 (선택 — 없으면 CLIENT_SECRET으로 쿠키 암호화)
 *
 * 권한: gmail.readonly (읽기 전용). 메일을 보내거나 지울 수 없음.
 * 토큰 저장: 암호화한 httpOnly 쿠키 → 브라우저 JS에서 읽을 수 없고, 서버에도 따로 저장하지 않음.
 */

export const GMAIL_SCOPE = "https://www.googleapis.com/auth/gmail.readonly";
const COOKIE = "dsu_gmail";
const STATE_COOKIE = "dsu_gmail_state";
const API = "https://gmail.googleapis.com/gmail/v1/users/me";

/**
 * 시연용 공개 범위: 이 라벨이 붙은 메일만 메일함·AI에 보임 (개인 메일 보호)
 *   GMAIL_LABEL=DSU   ← Gmail에서 만든 라벨 이름. 비우면 전체 메일.
 */
export const gmailLabel = () => process.env.GMAIL_LABEL?.trim() || undefined;

/**
 * 교직원 ↔ Gmail 짝 (선택): 적어 두면 짝이 맞는 경우만 연결됨
 *   GMAIL_ACCOUNTS=90015:my.demo@gmail.com,90016:other@gmail.com   (교직원번호:Gmail주소)
 * 비우면 누구나 자기 구글 계정으로 연결 가능 (테스트 사용자 제한은 그대로)
 */
function accountMap(): Map<string, string> | null {
  const raw = process.env.GMAIL_ACCOUNTS?.trim();
  if (!raw) return null;
  const map = new Map<string, string>();
  for (const pair of raw.split(",")) {
    const [no, email] = pair.split(":").map((x) => x?.trim());
    if (!no || !email) continue;
    // 교직원번호(90015)로 적어도, 앱 내부 id(s15)로 적어도 됨
    const id = staff.find((s) => s.employeeNo === no || s.id === no)?.id ?? no;
    map.set(id, email.toLowerCase());
  }
  return map;
}

/** 이 교직원에게 허용된 Gmail 주소 (짝 설정이 없으면 undefined = 제한 없음, null = 이 교직원은 연결 불가) */
export function allowedEmail(sid: string): string | null | undefined {
  const map = accountMap();
  if (!map) return undefined;
  return map.get(sid) ?? null;
}

function emailAllowed(sid: string, email?: string) {
  const allowed = allowedEmail(sid);
  return allowed === undefined || (!!email && allowed === email.toLowerCase());
}

export const isGmailConfigured = () => Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

/**
 * 사용자가 실제로 보는 사이트 주소 (예: https://dsu-talk-ai.ax.dongseo.ac.kr)
 * 배포 서버는 프록시 뒤에서 돌아서 요청 주소가 http://localhost:8000 처럼 보일 수 있음
 *  → GOOGLE_REDIRECT_URI가 있으면 그 주소, 없으면 프록시가 알려주는 x-forwarded-* 헤더 사용
 */
export function publicOrigin(req: { headers: Headers; nextUrl: { origin: string } }) {
  const fixed = process.env.GOOGLE_REDIRECT_URI;
  if (fixed) {
    try {
      return new URL(fixed).origin;
    } catch {
      /* 잘못 적힌 값이면 아래 방법으로 */
    }
  }
  const host = req.headers.get("x-forwarded-host")?.split(",")[0].trim();
  if (host) return `${req.headers.get("x-forwarded-proto")?.split(",")[0].trim() || "https"}://${host}`;
  return req.nextUrl.origin;
}

export function redirectUri(origin: string) {
  return process.env.GOOGLE_REDIRECT_URI || `${origin}/api/gmail/callback`;
}

// ── 쿠키 암호화 (AES-256-GCM) ────────────────────────────────────────
function key() {
  return createHash("sha256")
    .update(process.env.GMAIL_TOKEN_SECRET || process.env.GOOGLE_CLIENT_SECRET || "")
    .digest();
}
function seal(obj: unknown) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([c.update(JSON.stringify(obj), "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), enc]).toString("base64url");
}
function open<T>(s: string): T | null {
  try {
    const b = Buffer.from(s, "base64url");
    const d = createDecipheriv("aes-256-gcm", key(), b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8")) as T;
  } catch {
    return null;
  }
}

interface Session {
  sid: string; // 이 Gmail을 연결한 교직원 id — 다른 계정으로 로그인하면 쓰지 않음
  rt: string; // refresh token
  at?: string; // access token
  exp?: number; // access token 만료 (ms)
  email?: string;
}

const cookieOpts = { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/" };

/** 교직원마다 쿠키를 따로 둠: 같은 브라우저에서 계정을 바꿔도 서로의 Gmail이 섞이지 않음 */
const cookieName = (sid: string) => `${COOKIE}_${sid}`;

async function readSession(sid: string) {
  const v = (await cookies()).get(cookieName(sid))?.value;
  const s = v ? open<Session>(v) : null;
  // 쿠키 이름을 바꿔치기해도 안에 적힌 교직원 id가 다르면 무시, 짝 설정과 다른 Gmail이어도 무시
  return s && s.sid === sid && emailAllowed(sid, s.email) ? s : null;
}
async function writeSession(s: Session) {
  (await cookies()).set(cookieName(s.sid), seal(s), { ...cookieOpts, maxAge: 60 * 60 * 24 * 30 });
}
export async function clearSession(sid: string) {
  const store = await cookies();
  const s = await readSession(sid);
  store.delete(cookieName(sid));
  store.delete(COOKIE); // 예전 방식(브라우저 공용) 쿠키도 정리
  // 구글 쪽 권한도 회수 (실패해도 쿠키는 이미 지움)
  if (s?.rt) await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(s.rt)}`, { method: "POST" }).catch(() => {});
}

// ── OAuth ────────────────────────────────────────────────────────────
/** 연결을 시작한 교직원 id를 state 쿠키에 함께 저장 (구글에서 돌아올 때 누구 것인지 알기 위해) */
export async function buildAuthUrl(origin: string, sid: string) {
  const allowed = allowedEmail(sid);
  if (allowed === null) throw new Error("이 교직원 계정에는 연결할 수 있는 Gmail이 지정되어 있지 않아요. (관리자 설정 GMAIL_ACCOUNTS)");
  const state = randomBytes(16).toString("hex");
  (await cookies()).set(STATE_COOKIE, seal({ state, sid }), { ...cookieOpts, maxAge: 600 });
  const p = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: redirectUri(origin),
    response_type: "code",
    scope: GMAIL_SCOPE,
    access_type: "offline", // refresh token 받기
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  if (allowed) p.set("login_hint", allowed); // 구글 계정 선택 화면에서 허용된 계정을 미리 고름
  return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
}

async function tokenRequest(body: Record<string, string>) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, ...body }),
  });
  const json = (await res.json()) as { access_token?: string; refresh_token?: string; expires_in?: number; scope?: string; error?: string; error_description?: string };
  if (!res.ok || !json.access_token) throw new Error(json.error_description || json.error || `토큰 요청 실패 (${res.status})`);
  return json;
}

/** 콜백: state 확인 → code를 토큰으로 교환 → 연결한 교직원 이름표를 붙여 쿠키 저장 */
export async function finishAuth(code: string, state: string | null, origin: string) {
  const store = await cookies();
  const raw = store.get(STATE_COOKIE)?.value;
  store.delete(STATE_COOKIE);
  const expected = raw ? open<{ state: string; sid: string }>(raw) : null;
  if (!expected || expected.state !== state) throw new Error("로그인 요청이 만료되었거나 올바르지 않습니다. 다시 연결해 주세요.");
  const t = await tokenRequest({ code, grant_type: "authorization_code", redirect_uri: redirectUri(origin) });
  if (!t.refresh_token) throw new Error("갱신 토큰을 받지 못했습니다. 구글 계정 > 보안 > 타사 앱 액세스에서 이 앱을 삭제한 뒤 다시 연결해 주세요.");
  if (t.scope && !t.scope.includes(GMAIL_SCOPE)) throw new Error("Gmail 읽기 권한에 동의해야 연동할 수 있어요.");
  const session: Session = { sid: expected.sid, rt: t.refresh_token, at: t.access_token, exp: Date.now() + (t.expires_in ?? 3600) * 1000 };
  session.email = (await gmailFetch<{ emailAddress: string }>(session.at!, "/profile")).emailAddress;
  if (!emailAllowed(session.sid, session.email)) {
    // 다른 Gmail로 로그인한 경우: 받은 권한을 바로 회수하고 저장하지 않음
    await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(session.rt)}`, { method: "POST" }).catch(() => {});
    throw new Error(`이 교직원 계정에 지정된 Gmail(${maskEmail(allowedEmail(session.sid))})이 아니라서 연결하지 않았어요.`);
  }
  await writeSession(session);
  store.delete(COOKIE); // 예전 방식 쿠키 정리
}

/** 이 교직원의 유효한 access token (만료 1분 전이면 갱신해서 쿠키도 갱신) */
export async function getAccessToken(sid: string | null): Promise<{ token: string; email?: string } | null> {
  if (!sid) return null;
  const s = await readSession(sid);
  if (!s) return null;
  if (s.at && s.exp && s.exp - 60_000 > Date.now()) return { token: s.at, email: s.email };
  try {
    const t = await tokenRequest({ refresh_token: s.rt, grant_type: "refresh_token" });
    const next = { ...s, at: t.access_token, exp: Date.now() + (t.expires_in ?? 3600) * 1000 };
    await writeSession(next);
    return { token: next.at!, email: s.email };
  } catch {
    // 사용자가 구글에서 권한을 회수한 경우 등
    (await cookies()).delete(cookieName(sid));
    return null;
  }
}

export async function getStatus(sid: string | null) {
  const s = sid ? await readSession(sid) : null;
  const allowed = sid ? allowedEmail(sid) : undefined;
  return { configured: isGmailConfigured(), signedIn: !!sid, connected: !!s, email: s?.email, label: gmailLabel(), restricted: allowed !== undefined, allowed: allowed ? maskEmail(allowed) : allowed };
}

/** 화면 표시용: my.demo@gmail.com → my****@gmail.com */
function maskEmail(e: string | null | undefined) {
  if (!e) return "";
  const [u, d] = e.split("@");
  return `${u.slice(0, 2)}${"*".repeat(Math.max(u.length - 2, 2))}@${d}`;
}
// ── Gmail REST ───────────────────────────────────────────────────────
async function gmailFetch<T>(token: string, path: string): Promise<T> {
  const res = await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
  if (!res.ok) {
    const j = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new Error(`Gmail API 오류 (${res.status})${j.error?.message ? `: ${j.error.message}` : ""}`);
  }
  return (await res.json()) as T;
}

interface GPart {
  mimeType?: string;
  filename?: string;
  headers?: { name: string; value: string }[];
  body?: { data?: string; size?: number; attachmentId?: string };
  parts?: GPart[];
}
interface GMessage {
  id: string;
  labelIds?: string[];
  snippet?: string;
  internalDate?: string;
  payload?: GPart;
}

const header = (m: GMessage, name: string) => m.payload?.headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? "";

/** "홍길동 <a@b.com>, c@d.com" → [{name, email}] */
function parseAddresses(v: string) {
  return v
    .split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const m = s.match(/^"?(.*?)"?\s*<([^>]+)>$/);
      return m ? { name: m[1].trim() || m[2], email: m[2] } : { name: s, email: s };
    });
}

function decodeEntities(s: string) {
  return s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, " ");
}

function kstDate(ms: number) {
  return new Date(ms + 9 * 3600_000).toISOString().slice(0, 10);
}

function toSummary(m: GMessage): MailSummary {
  const from = parseAddresses(header(m, "From"))[0] ?? { name: "(알 수 없음)", email: "" };
  const hasAttachment = m.payload?.mimeType === "multipart/mixed" || !!collectAttachments(m.payload).length;
  return {
    id: m.id,
    from: from.name,
    fromEmail: from.email,
    to: parseAddresses(header(m, "To")).map((a) => a.name),
    subject: header(m, "Subject") || "(제목 없음)",
    date: kstDate(Number(m.internalDate ?? Date.now())),
    snippet: decodeEntities(m.snippet ?? ""),
    hasAttachment,
    sent: !!m.labelIds?.includes("SENT"),
  };
}

function collectAttachments(p?: GPart, out: { name: string; size: number }[] = []) {
  if (!p) return out;
  if (p.filename && p.body?.attachmentId) out.push({ name: p.filename, size: p.body.size ?? 0 });
  p.parts?.forEach((c) => collectAttachments(c, out));
  return out;
}

function findBody(p: GPart | undefined, mime: string): string | null {
  if (!p) return null;
  if (p.mimeType === mime && p.body?.data && !p.filename) return Buffer.from(p.body.data, "base64url").toString("utf8");
  for (const c of p.parts ?? []) {
    const r = findBody(c, mime);
    if (r) return r;
  }
  return null;
}

function htmlToText(html: string) {
  return decodeEntities(
    html
      .replace(/<(style|script)[\s\S]*?<\/\1>/gi, "")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|tr|li|h\d)>/gi, "\n")
      .replace(/<[^>]+>/g, ""),
  )
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n\s*\n+/g, "\n\n")
    .trim();
}

const META = ["From", "To", "Subject", "Date"].map((h) => `metadataHeaders=${h}`).join("&");

/** Gmail 검색 (Gmail 검색어 문법 그대로) — 본문 없이 요약만 */
export async function gmailSearch(token: string, q: string, max = 10): Promise<MailSummary[]> {
  const list = await gmailFetch<{ messages?: { id: string }[] }>(token, `/messages?maxResults=${Math.min(Math.max(max, 1), 25)}&q=${encodeURIComponent(q)}`);
  const ids = (list.messages ?? []).map((m) => m.id);
  const msgs = await Promise.all(ids.map((id) => gmailFetch<GMessage>(token, `/messages/${id}?format=metadata&${META}`)));
  return msgs.map(toSummary);
}

/** 라벨 이름 → 라벨 ID (없으면 null) */
export async function gmailLabelId(token: string, name: string): Promise<string | null> {
  const r = await gmailFetch<{ labels?: { id: string; name: string }[] }>(token, "/labels");
  return r.labels?.find((l) => l.name.toLowerCase() === name.toLowerCase())?.id ?? null;
}

/** 메일 한 통 원문 (본문은 maxChars까지만). requiredLabelId가 있으면 그 라벨이 붙은 메일만 */
export async function gmailRead(token: string, id: string, maxChars = 6000, requiredLabelId?: string): Promise<MailDetail> {
  if (!/^[A-Za-z0-9_-]+$/.test(id)) throw new Error("메일 ID가 올바르지 않습니다.");
  const m = await gmailFetch<GMessage>(token, `/messages/${id}?format=full`);
  if (requiredLabelId && !m.labelIds?.includes(requiredLabelId)) throw new Error("공개 범위(라벨) 밖의 메일이라 열 수 없어요.");
  const plain = findBody(m.payload, "text/plain");
  const html = plain ? null : findBody(m.payload, "text/html");
  let body = (plain ?? (html ? htmlToText(html) : m.snippet ?? "")).replace(/\r\n/g, "\n").trim();
  if (body.length > maxChars) body = `${body.slice(0, maxChars)}\n…(이하 생략)`;
  return { ...toSummary(m), body, attachments: collectAttachments(m.payload) };
}
