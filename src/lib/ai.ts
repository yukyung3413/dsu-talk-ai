/**
 * AI 기능 (브라우저 쪽)
 *
 * 화면은 이 파일의 함수만 호출합니다.
 *  - 서버 라우트(/api/ai/*)가 Claude API로 처리 → engine: "claude", 실제 토큰 사용량 반환
 *  - API 키가 없거나 호출에 실패하면 규칙 기반 미리보기로 처리 → engine: "rule"
 * 어느 쪽이든 반환 형태는 같아서 화면 코드는 바뀌지 않습니다.
 *
 * 토큰 절약 설계 (기획서: 1회 2,000~3,000 토큰 목표)
 *  - 요약: 공개 메시지만, 마지막 요약 이후 새 메시지만 + 이전 요약은 핵심 값만 (증분 요약)
 *  - 질의응답: 권한 안의 자료 중 관련도 상위 몇 건만 (RAG)
 *  - 메일 검색: 질문 → 검색 조건 변환에만 AI 사용, 메일 본문은 보내지 않음
 *  - 일정·연락처: DB 조회만으로 답 (AI 토큰 0)
 *  - 출장 신청서: PDF는 글자만 뽑아 보냄
 *  - 핵심 정보 검증: 프로그램이 원문과 대조 (AI 토큰 0)
 */

import { departments, staff } from "@/data/mock";
import { fromSummary, getMailbox, mailFromName, upsertGmail } from "@/lib/integrations/mail";
import { mailFetch } from "@/lib/integrations/mailApi";
import { MAIL_SEARCH_INTENT, describeQuery, parseMailQuery, searchMails, type MailQuery } from "@/lib/mailSearch";
import { countWorkdays, offDayReason } from "@/lib/holidays";
import { deptName, getStaff } from "@/lib/directory";
import { estimateTokens, uid, ymd } from "@/lib/utils";
import { publicOnly } from "@/lib/visibility";
import { verifyAll } from "@/lib/verify";
import type { TripFields } from "@/lib/tripParse";
import type { AiAnswer, AiSource, HandoverItem, HandoverNote, KeyInfo, Mail, MailSummary, Message, RoomSummary, Schedule, SummaryItem } from "@/types";

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));
const today = () => ymd(new Date());

// ─────────────────────────────────────────────
// 공통: 서버 라우트 호출 (키가 없으면 { engine: "rule" })
// ─────────────────────────────────────────────

type RouteResult<T> = { engine: "claude"; data: T; usage: { input: number; output: number } } | { engine: "rule" } | { engine: "error"; error: string };

async function callRoute<T>(path: string, body: unknown): Promise<RouteResult<T>> {
  try {
    const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const json = await res.json();
    if (json.engine === "rule") return { engine: "rule" };
    if (!res.ok || json.error) return { engine: "error", error: json.error ?? `서버 오류 (${res.status})` };
    return { engine: "claude", data: json.data as T, usage: json.usage };
  } catch {
    return { engine: "rule" }; // 서버에 닿지 않으면 미리보기로
  }
}

let statusCache: Promise<{ claude: boolean; fast?: string; smart?: string }> | null = null;
/** Claude API 연결 여부 (화면 표시용) */
export function aiStatus() {
  if (!statusCache) {
    statusCache = fetch("/api/ai/status")
      .then((r) => r.json())
      .catch(() => ({ claude: false }));
  }
  return statusCache;
}

const isStale = (date?: string) => {
  if (!date) return false;
  const d = new Date(date.slice(0, 10));
  return Date.now() - d.getTime() > 365 * 24 * 3600 * 1000;
};

// ─────────────────────────────────────────────
// 1) 단체방 요약 (증분 + 검증)
// ─────────────────────────────────────────────

const DECISION = /(확정|결정|하기로|정했|으로 하겠습니다|로 하겠습니다|로 변경|으로 변경)/;
const TODO = /(부탁|까지 .*(하겠|드리겠|정리|공유|제출)|요청해 둘게|해 주세요|드리겠습니다)/;
const PENDING = /(미정|다시 얘기|추후|논의 필요|다음 회의)/;
const DATE_RE = /(\d{1,2})월\s?(\d{1,2})일(?:\s?\([월화수목금토일]\))?(?:\s?(?:오전|오후)\s?\d{1,2}시)?|(\d{1,2})일\s?\([월화수목금토일]\)(?:\s?(?:오전|오후)\s?\d{1,2}시)?/;
const PLACE_RE = /([가-힣A-Za-z0-9]+(?:관|강당|세미나실|회의실|센터|홀)(?:\s?[가-힣0-9]+호)?)/;

const clean = (t: string) => t.replace(/@\S+\s?/g, "").trim();
const nameOf = (id: string) => getStaff(id)?.name ?? "";

/** 규칙 기반 요약 (키가 없을 때). 형태는 AI 요약과 같음 */
function ruleSummary(pub: Message[]): Omit<RoomSummary, "messageCount" | "newMessageCount" | "excludedPrivate" | "tokens" | "engine" | "lastMessageAt" | "createdAt"> {
  const keyInfo: KeyInfo[] = [];
  for (const m of pub) {
    const dm = m.content.match(DATE_RE);
    if (dm) {
      const label = /마감|까지/.test(m.content) ? "마감" : "언급된 일정";
      const changed = /변경|바꿔|바꾸/.test(m.content);
      const prevSame = [...keyInfo].reverse().find((k) => k.type !== "장소");
      if (changed && prevSame) {
        prevSame.changedFrom = prevSame.value;
        prevSame.value = dm[0];
        prevSame.quote = dm[0];
        prevSame.sourceIds = [...prevSame.sourceIds, m.id];
        prevSame.status = "확정";
      } else {
        keyInfo.push({ type: label === "마감" ? "마감" : "일정", label, value: dm[0], quote: dm[0], sourceIds: [m.id], status: DECISION.test(m.content) ? "확정" : "논의중" });
      }
    }
    const pm = m.content.match(PLACE_RE);
    if (pm && DECISION.test(m.content)) keyInfo.push({ type: "장소", label: "장소", value: pm[1], quote: pm[1], sourceIds: [m.id], status: "확정" });
  }
  const item = (m: Message, text = clean(m.content)): SummaryItem => ({ text, sourceIds: [m.id] });
  return {
    keyInfo: keyInfo.slice(0, 6),
    decisions: pub.filter((m) => DECISION.test(m.content)).map((m) => item(m, `${clean(m.content)} (${nameOf(m.senderId)})`)).slice(0, 5),
    todos: pub
      .filter((m) => TODO.test(m.content) && !DECISION.test(m.content))
      .map((m) => ({ ...item(m), owner: m.mentionIds.length ? m.mentionIds.map(nameOf).join(", ") : nameOf(m.senderId) }))
      .slice(0, 5),
    discussions: [...pub.filter((m) => /\?|어떠세요|후보|나을 것/.test(m.content)).map((m) => item(m)), ...pub.filter((m) => PENDING.test(m.content)).map((m) => item(m, `[미결] ${clean(m.content)}`))].slice(0, 5),
  };
}

const SUMMARY_MAX = 14; // 실측(12/10, 단체방 최근 대화): 14개 ≈ 2,890~2,920토큰 · 15개는 3,000 근처

interface SummaryDelta {
  key_info: { type: KeyInfo["type"]; label: string; value: string; quote: string; refs: number[]; status: KeyInfo["status"]; changed_from?: string }[];
  decisions: { text: string; refs: number[] }[];
  todos: { text: string; owner?: string; refs: number[] }[];
  discussions: { text: string; refs: number[] }[];
  resolved_discussions: number[];
}

/**
 * 단체방 요약
 * @param visible 내가 볼 수 있는 이 방의 메시지 (귓속말은 여기서 다시 제외)
 * @param previous 이전 요약 (있으면 그 뒤 새 메시지만 AI에 보냄)
 */
export async function summarizeRoom(visible: Message[], previous?: RoomSummary): Promise<RoomSummary> {
  const pub = publicOnly(visible);
  const excludedPrivate = visible.filter((m) => m.isPrivate).length;
  const last = pub.at(-1)?.createdAt ?? new Date().toISOString();
  // 토큰 상한: AI에는 최근 SUMMARY_MAX개까지만 보냄 (방이 길어도 1회 약 3,000토큰 이내)
  const fresh = (previous ? pub.filter((m) => m.createdAt > previous.lastMessageAt) : pub).slice(-SUMMARY_MAX);

  if (previous && !fresh.length) return { ...previous, newMessageCount: 0, tokens: { input: 0, output: 0 } };

  // 번호 ↔ 메시지 id (긴 id 대신 짧은 번호를 보내 토큰 절약)
  const numbered = fresh.map((m, i) => ({ n: i + 1, m }));
  const byN = new Map(numbered.map((x) => [x.n, x.m.id]));
  const ids = (refs: number[]) => refs.map((r) => byN.get(r)).filter((x): x is string => !!x);

  const r = await callRoute<SummaryDelta>("/api/ai/summary", {
    messages: numbered.map(({ n, m }) => ({ n, sender: nameOf(m.senderId), time: m.createdAt.slice(5, 16).replace("T", " "), text: clean(m.content) || "(파일)" })),
    previous: previous ? { keyInfo: previous.keyInfo.map((k) => ({ label: k.label, value: k.value })), discussions: previous.discussions.map((d) => d.text) } : undefined,
  });

  let body: ReturnType<typeof ruleSummary>;
  let engine: "claude" | "rule" = "rule";
  let tokens = { input: 0, output: 0 };

  if (r.engine === "claude") {
    engine = "claude";
    tokens = r.usage;
    const d = r.data;
    const prev = previous ?? { keyInfo: [], decisions: [], todos: [], discussions: [] };
    // 이전 요약과 합치기: 같은 라벨의 핵심 정보는 새 값으로 교체(이전 값은 changedFrom에)
    const keyInfo = [...prev.keyInfo];
    for (const k of d.key_info) {
      const next: KeyInfo = { type: k.type, label: k.label, value: k.value, quote: k.quote, sourceIds: ids(k.refs), status: k.status, changedFrom: k.changed_from };
      const i = keyInfo.findIndex((x) => x.label === k.label);
      if (i >= 0) {
        const old = keyInfo[i];
        keyInfo[i] = { ...next, changedFrom: next.changedFrom ?? (old.value !== next.value ? old.value : old.changedFrom), sourceIds: [...old.sourceIds, ...next.sourceIds] };
      } else keyInfo.push(next);
    }
    const resolved = new Set(d.resolved_discussions.map((n) => n - 1));
    body = {
      keyInfo,
      decisions: [...prev.decisions, ...d.decisions.map((x) => ({ text: x.text, sourceIds: ids(x.refs) }))],
      todos: [...prev.todos, ...d.todos.map((x) => ({ text: x.text, owner: x.owner, sourceIds: ids(x.refs) }))],
      discussions: [...prev.discussions.filter((_, i) => !resolved.has(i)), ...d.discussions.map((x) => ({ text: x.text, sourceIds: ids(x.refs) }))],
    };
  } else {
    // 규칙 기반은 비용이 없으므로 매번 전체를 다시 계산
    await delay(500);
    body = ruleSummary(pub);
    tokens = { input: 0, output: 0 };
  }

  return {
    ...body,
    keyInfo: verifyAll(body.keyInfo, visible),
    messageCount: pub.length,
    newMessageCount: fresh.length,
    excludedPrivate,
    tokens,
    engine,
    lastMessageAt: last,
    createdAt: new Date().toISOString(),
  };
}

/** 확인된 핵심 정보 중 일정·마감을 공용 일정표용으로 (미확정 일정) */
export function schedulesFromSummary(summary: RoomSummary, messages: Message[]): Schedule[] {
  const byId = new Map(messages.map((m) => [m.id, m]));
  const year = new Date().getFullYear();
  const out: Schedule[] = [];
  for (const k of summary.keyInfo) {
    if (!(k.type === "일정" || k.type === "마감") || k.verified !== "확인됨") continue;
    const md = k.value.match(/(\d{1,2})\s*[\/월]\s*(\d{1,2})/);
    if (!md) continue;
    const src = byId.get(k.sourceIds.at(-1) ?? "");
    const date = `${year}-${md[1].padStart(2, "0")}-${md[2].padStart(2, "0")}`;
    out.push({ id: uid("sc"), staffId: src?.senderId ?? "", type: "외근", title: `${k.label}: ${k.value}`, start: date, end: date, source: "대화추출" });
  }
  return out.filter((s) => s.staffId);
}

// ─────────────────────────────────────────────
// 2) AI 업무 비서 (질의응답)
// ─────────────────────────────────────────────

const SCHEDULE_INTENT = /(휴가|연차|반차|출장|외근|부재|자리|일정|없는 사람|비우|비운|비웠|쉬는 사람|안 나온)/;
const CONTACT_INTENT = /(내선|연락처|전화번호|이메일 주소|메일 주소)/;

function stripParticle(w: string) {
  return w.replace(/(은|는|이|가|을|를|에서|에게|한테|의|로|으로|도|만|이랑|랑|하고|와|과|요|나요|가요|까요|해줘|알려줘|있어|있나요|돼|되나요)$/u, "");
}

function keywords(q: string) {
  return q
    .replace(/[?.!,]/g, " ")
    .split(/\s+/)
    .map(stripParticle)
    .filter((w) => w.length >= 2 && !/^(어떻게|무엇|뭐야|알려|해야|하나요|있는|관련|방법|절차|언제|언제까지|누구|누구한테|내야|어디)$/.test(w));
}

function dateRange(q: string): { from: Date; to: Date; label: string } {
  const now = new Date();
  const d0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const add = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const thisMon = add(d0, -((d0.getDay() + 6) % 7));
  if (/오늘/.test(q)) return { from: d0, to: d0, label: "오늘" };
  if (/내일/.test(q)) return { from: add(d0, 1), to: add(d0, 1), label: "내일" };
  if (/다음\s?주/.test(q)) return { from: add(thisMon, 7), to: add(thisMon, 13), label: "다음 주" };
  if (/이번\s?주/.test(q)) return { from: thisMon, to: add(thisMon, 6), label: "이번 주" };
  if (/다음\s?달/.test(q)) return { from: new Date(now.getFullYear(), now.getMonth() + 1, 1), to: new Date(now.getFullYear(), now.getMonth() + 2, 0), label: "다음 달" };
  if (/이번\s?달/.test(q)) return { from: new Date(now.getFullYear(), now.getMonth(), 1), to: new Date(now.getFullYear(), now.getMonth() + 1, 0), label: "이번 달" };
  const month = q.match(/(\d{1,2})월/);
  if (month) {
    const mm = Number(month[1]) - 1;
    return { from: new Date(now.getFullYear(), mm, 1), to: new Date(now.getFullYear(), mm + 1, 0), label: `${mm + 1}월` };
  }
  return { from: d0, to: add(d0, 30), label: "앞으로 30일" };
}

const toDate = (v: string) => {
  const [y, m, d] = v.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const md = (v: string) => {
  const d = toDate(v);
  return `${d.getMonth() + 1}/${d.getDate()}(${"일월화수목금토"[d.getDay()]})`;
};

/** 일정 질문은 DB 조회 결과만으로 답함 (AI 토큰 0) */
/** "우리 부서", "우리 팀", "내 부서", "같은 부서" → 질문한 사람의 부서 */
const MY_DEPT = /(우리|저희|내|제|같은)\s*(부서|팀|사업단|과|처)|부서원|팀원|사업단원|우리\s*쪽|동료/;

/**
 * 질문 속 부서 찾기 — 정식 이름이 아니어도 알아들음
 * "지역혁신클러스터사업단" / "지역혁신클러스터" / "클러스터사업단" / "클러스터" / "기획처" / "기획"
 * (사업단·학과·처 등 꼬리를 뗀 핵심 이름, 또는 그 안의 4글자 이상 덩어리가 들어 있으면 해당 부서)
 */
function deptInQuestion(q: string): string | undefined {
  const text = q.replace(/\s+/g, "");
  let best: { id: string; len: number } | undefined;
  for (const d of departments) {
    const core = d.name.replace(/(사업단|학과|처|과|단)$/, "");
    let len = text.includes(d.name) ? d.name.length + 10 : text.includes(core) ? core.length : 0;
    if (!len && core.length >= 6) {
      for (let i = 0; i + 4 <= core.length; i++) if (text.includes(core.slice(i, i + 4))) len = Math.max(len, 4);
    }
    if (len && (!best || len > best.len)) best = { id: d.id, len };
  }
  return best?.id;
}

function answerSchedule(q: string, schedules: Schedule[], userId?: string) {
  const range = dateRange(q);
  const person = staff.find((s) => q.includes(s.name));
  const myDept = userId && MY_DEPT.test(q) ? getStaff(userId)?.departmentId : undefined;
  const dept = person ? undefined : (myDept ?? deptInQuestion(q));
  const ymdOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const asked = [/(휴가|연차|반차)/.test(q) && "휴가", /출장/.test(q) && "출장", /외근/.test(q) && "외근"].filter(Boolean) as string[];
  const typeFilter = asked.length === 1 ? asked[0] : null;

  const hits = schedules
    .filter((s) => toDate(s.end) >= range.from && toDate(s.start) <= range.to)
    // 휴가는 묻는 기간에 근무일이 하루라도 겹칠 때만 (주말·공휴일엔 휴가가 아님)
    .filter((s) => s.type !== "휴가" || countWorkdays(s.start > ymdOf(range.from) ? s.start : ymdOf(range.from), s.end < ymdOf(range.to) ? s.end : ymdOf(range.to)) > 0)
    .filter((s) => (person ? s.staffId === person.id : true))
    .filter((s) => (dept ? getStaff(s.staffId)?.departmentId === dept : true))
    .filter((s) => (typeFilter ? s.type === typeFilter : true))
    .sort((a, b) => a.start.localeCompare(b.start));

  const scope = [range.label, person?.name, dept && deptName(dept), typeFilter].filter(Boolean).join(" · ");
  const off = ymdOf(range.from) === ymdOf(range.to) ? offDayReason(ymdOf(range.from)) : undefined;
  if (!hits.length) return { content: off ? `${range.label}은 ${off}이라 근무일이 아니에요. ${scope} 기준으로 등록된 출장 일정도 없어요.` : `${scope} 기준으로 등록된 출장·휴가 일정이 없어요.`, sources: [] as AiSource[] };

  // 휴가 사유는 답변에 넣지 않음. 업무대행자는 본인이 공개한 경우만.
  const lines = hits.map((s) => {
    const p = getStaff(s.staffId)!;
    const when = s.start === s.end ? md(s.start) : `${md(s.start)}~${md(s.end)}`;
    if (s.source === "휴가등록") {
      const proxy = s.showProxy && s.proxyStaffId ? getStaff(s.proxyStaffId)?.name : null;
      return `• ${when} ${p.name}(${deptName(p.departmentId)}) — ${s.leaveKind ?? "휴가"}${proxy ? ` / 업무대행: ${proxy}` : ""}`;
    }
    if (s.source === "출장신청") return `• ${when} ${p.name}(${deptName(p.departmentId)}) — ${s.type}: ${s.location ?? ""}${s.status === "결재중" ? " (결재중)" : ""}`;
    return `• ${when} ${p.name}(${deptName(p.departmentId)}) — ${s.title} (대화에서 언급, 미확정)`;
  });
  return {
    content: `${scope} 일정은 총 ${hits.length}건이에요.\n\n${lines.join("\n")}`,
    sources: hits.slice(0, 3).map((s) => ({ kind: "일정" as const, title: `${s.source}${s.docNo ? ` ${s.docNo}` : ""} · ${getStaff(s.staffId)?.name}`, date: s.start })),
  };
}

function answerContact(q: string) {
  const people = staff.filter((s) => q.includes(s.name) || q.includes(deptName(s.departmentId)));
  if (!people.length) return { content: '찾는 분의 이름이나 부서를 함께 알려 주세요. 예) "기획처 내선번호 알려줘"', sources: [] as AiSource[] };
  return {
    content: people
      .slice(0, 6)
      .map((p) => `• ${p.name} ${p.position} (${deptName(p.departmentId)}) — ☎ ${p.extension} / ✉ ${p.email}`)
      .join("\n"),
    sources: [{ kind: "문서" as const, title: "교직원 주소록" }],
  };
}

/** 근거 후보: 본인 메일함 + 내가 볼 수 있는 공개 대화 + 내가 받은 인수인계 노트 */
interface Candidate {
  kind: AiSource["kind"];
  title: string;
  date?: string;
  text: string;
  source: AiSource;
  score: number;
}

function retrieve(q: string, ctx: AskContext, limit = 5): Candidate[] {
  const kws = keywords(q);
  if (!kws.length) return [];
  const score = (text: string) => kws.reduce((n, k) => n + (text.includes(k) ? 2 : k.length >= 3 && text.includes(k.slice(0, 2)) ? 1 : 0), 0);
  const out: Candidate[] = [];

  for (const m of getMailbox(ctx.userId)) {
    const s = score(m.subject) * 2 + score(m.body);
    if (s > 0) out.push({ kind: "메일", title: `${m.subject} (${mailFromName(m)})`, date: m.date, text: m.body, score: s, source: { kind: "메일", title: m.subject, date: m.date, mailId: m.id, stale: isStale(m.date) } });
  }
  for (const m of publicOnly(ctx.visibleMessages)) {
    const s = score(m.content);
    if (s >= 4) out.push({ kind: "대화", title: `${nameOf(m.senderId)}님 메시지`, date: m.createdAt.slice(0, 10), text: m.content, score: s, source: { kind: "대화", title: `${nameOf(m.senderId)}님 메시지`, date: m.createdAt.slice(0, 10), messageId: m.id, roomId: m.roomId, stale: isStale(m.createdAt) } });
  }
  for (const note of ctx.handoverNotes ?? []) {
    for (const it of note.items) {
      const s = score(it.text) + 1; // 인수인계 노트는 사람이 검토한 자료라 가산점
      if (s > 1) out.push({ kind: "인수인계", title: `${nameOf(note.fromId)}님 인수인계 노트`, date: it.sourceDate, text: it.text, score: s, source: { kind: "인수인계", title: `${nameOf(note.fromId)}님 인수인계 노트 · ${it.category}`, date: it.sourceDate, stale: isStale(it.sourceDate) } });
    }
  }
  out.sort((a, b) => b.score - a.score || (b.date ?? "").localeCompare(a.date ?? ""));
  if (!out.length) return [];
  const top = out[0].score;
  return out.filter((c) => c.score >= top * 0.5).slice(0, limit);
}

function ruleAnswerFromCandidates(cands: Candidate[]) {
  if (!cands.length) return { content: "관련된 메일이나 대화, 인수인계 자료를 찾지 못했어요. 다른 표현으로 질문하시거나 담당 부서명을 함께 알려 주세요.", sources: [] as AiSource[] };
  const best = [...cands].sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || b.score - a.score).slice(0, 2);
  const parts = best.map((c) => `${c.text}${c.source.stale ? " (1년 이상 지난 자료라 현재와 다를 수 있어요)" : ""}`);
  return { content: parts.join("\n\n"), sources: cands.slice(0, 3).map((c) => c.source) };
}

export interface AskContext {
  userId: string;
  schedules: Schedule[];
  visibleMessages: Message[];
  handoverNotes?: HandoverNote[];
}

const answer = (content: string, extra: Partial<AiAnswer> = {}): AiAnswer => ({ id: uid("ai"), role: "assistant", content, createdAt: new Date().toISOString(), ...extra });

type GmailSearchResponse =
  | { source: "mock" }
  | { source: "gmail"; error: string }
  | { source: "gmail"; engine: "claude" | "rule"; query: string; label?: string; answer?: string; mails: MailSummary[]; usage: { input: number; output: number }; warning?: string };

/** Gmail 연결 시: 서버의 메일 MCP 서버로 검색 (Claude가 MCP 도구를 직접 호출) */
async function answerGmailSearch(q: string, userId: string): Promise<AiAnswer | null> {
  let r: GmailSearchResponse;
  try {
    const res = await mailFetch("/api/mail/search", userId, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: q, today: today() }) });
    r = await res.json();
  } catch {
    return null;
  }
  if (r.source === "mock") return null;
  if ("error" in r) return answer(`Gmail 검색에 실패했어요. (${r.error})`, { engine: "rule", tokens: { input: 0, output: 0 } });
  const found = r.mails.map((s) => fromSummary(s, userId));
  upsertGmail(userId, found);
  // 업무 메일함도 함께 검색 (규칙 기반 → 추가 토큰 0). Gmail 결과를 먼저 보여 줌
  const work = searchMails(userId, parseMailQuery(q)).filter((m) => m.source !== "gmail");
  const ids = [...found.map((m) => m.id), ...work.map((m) => m.id)];
  const cond = r.label || `검색어 "${r.query}"`;
  const total = `Gmail ${found.length}건 · 업무 메일함 ${work.length}건`;
  const head =
    r.engine === "claude" && r.answer
      ? `${r.answer}\n\n(${total})`
      : ids.length
        ? `${cond} 메일을 찾았어요 (${total}). 제목을 누르면 내용을 볼 수 있어요.`
        : `${cond} 조건에 맞는 메일을 찾지 못했어요. 보낸 사람이나 기간을 바꿔서 다시 물어봐 주세요.`;
  const note = r.warning ? `\n\n(AI 호출 실패로 규칙 기반 검색: ${r.warning})` : "";
  return answer(`${head}${note}\n\n🔌 메일 MCP · search_mail("${r.query}")`, { mailIds: ids, tokens: r.usage, engine: r.engine });
}

/** 메일 검색: AI는 질문을 검색 조건으로만 바꾸고, 검색은 메일함에서 */
async function answerMailSearch(q: string, userId: string): Promise<AiAnswer> {
  const g = await answerGmailSearch(q, userId);
  if (g) return g;
  let query: MailQuery = parseMailQuery(q);
  let engine: "claude" | "rule" = "rule";
  let tokens = { input: 0, output: 0 };
  const r = await callRoute<{ sender_name?: string; sent_by_me?: boolean; from?: string; to?: string; period_label?: string; has_attachment?: boolean; keywords: string[] }>("/api/ai/mail-query", { question: q, today: today() });
  if (r.engine === "claude") {
    engine = "claude";
    tokens = r.usage;
    const d = r.data;
    const sender = d.sender_name ? staff.find((s) => d.sender_name!.includes(s.name) || s.name.includes(d.sender_name!)) : undefined;
    query = { senderId: sender?.id, sentByMe: d.sent_by_me, from: d.from, to: d.to, periodLabel: d.period_label, hasAttachment: d.has_attachment || undefined, keywords: d.keywords ?? [] };
  } else await delay(400);

  const found = searchMails(userId, query);
  const senderName = query.senderId ? getStaff(query.senderId)?.name : undefined;
  const cond = describeQuery(query, senderName) || "전체";
  return answer(found.length ? `${cond} 메일 ${found.length}건을 찾았어요. 제목을 누르면 내용을 볼 수 있어요.` : `${cond} 조건에 맞는 메일을 찾지 못했어요. 보낸 사람이나 기간을 바꿔서 다시 물어봐 주세요.`, {
    mailIds: found.map((m) => m.id),
    tokens,
    engine,
  });
}

/** 자료 기반 질문 (RAG) */
async function answerFromSources(q: string, cands: Candidate[]): Promise<AiAnswer> {
  if (!cands.length) {
    await delay(300);
    return answer(ruleAnswerFromCandidates(cands).content, { engine: "rule", tokens: { input: 0, output: 0 } });
  }
  const r = await callRoute<{ answer: string; refs: number[]; insufficient: boolean }>("/api/ai/ask", {
    question: q,
    today: today(),
    sources: cands.map((c, i) => ({ ref: i + 1, kind: c.kind, title: c.title, date: c.date, text: c.text })),
  });
  if (r.engine === "claude") {
    const used = r.data.refs.map((n) => cands[n - 1]?.source).filter((s): s is AiSource => !!s);
    return answer(r.data.answer, { sources: used.length ? used : cands.slice(0, 2).map((c) => c.source), tokens: r.usage, engine: "claude" });
  }
  if (r.engine === "error") return answer(`AI 호출에 실패해 자료만 보여 드려요. (${r.error})\n\n${ruleAnswerFromCandidates(cands).content}`, { sources: cands.slice(0, 3).map((c) => c.source), engine: "rule" });
  await delay(500);
  const rule = ruleAnswerFromCandidates(cands);
  return answer(rule.content, { sources: rule.sources, engine: "rule", tokens: { input: 0, output: 0 } });
}

export async function askAssistant(question: string, ctx: AskContext): Promise<AiAnswer> {
  if (MAIL_SEARCH_INTENT.test(question)) return answerMailSearch(question, ctx.userId);
  if (SCHEDULE_INTENT.test(question) && !/(증빙|제출|마감|보고서|절차)/.test(question)) {
    await delay(300);
    const r = answerSchedule(question, ctx.schedules, ctx.userId);
    return answer(r.content, { sources: r.sources, engine: "rule", tokens: { input: 0, output: 0 } });
  }
  if (CONTACT_INTENT.test(question)) {
    await delay(300);
    const r = answerContact(question);
    return answer(r.content, { sources: r.sources, engine: "rule", tokens: { input: 0, output: 0 } });
  }
  return answerFromSources(question, retrieve(question, ctx));
}

/** 메일 한 통에 대한 질문 ("이 메일 핵심만 알려줘") */
export async function askAboutMail(question: string, mail: Mail): Promise<AiAnswer> {
  const c: Candidate = { kind: "메일", title: `${mail.subject} (${mailFromName(mail)})`, date: mail.date, text: mail.body, score: 1, source: { kind: "메일", title: mail.subject, date: mail.date, mailId: mail.id } };
  const r = await callRoute<{ answer: string; refs: number[] }>("/api/ai/ask", { question, today: today(), sources: [{ ref: 1, kind: c.kind, title: c.title, date: c.date, text: c.text }] });
  if (r.engine === "claude") return answer(r.data.answer, { sources: [c.source], tokens: r.usage, engine: "claude" });
  await delay(300);
  const first = mail.body.split(/(?<=[.다요])\s/).slice(0, 2).join(" ");
  return answer(`핵심: ${first}`, { sources: [c.source], engine: "rule", tokens: { input: 0, output: 0 } });
}

/** 메일 카드용 한 줄 요약 (AI 없이, 토큰 0) */
export function mailOneLiner(mail: Mail) {
  return mail.body.split(/(?<=[.다요])\s/)[0].slice(0, 70);
}

// ─────────────────────────────────────────────
// 3) 출장 신청서 → 출장 정보 추출
// ─────────────────────────────────────────────

export async function extractTrip(file: File): Promise<{ fields: TripFields; engine: "claude" | "rule"; tokens?: { input: number; output: number }; chars?: number }> {
  const fd = new FormData();
  fd.append("file", file);
  const res = await fetch("/api/ai/extract-trip", { method: "POST", body: fd });
  const json = await res.json();
  if (!res.ok || json.error) throw new Error(json.error ?? "파일을 읽지 못했습니다.");
  return { fields: json.fields, engine: json.engine, tokens: json.usage, chars: json.chars };
}

// ─────────────────────────────────────────────
// 4) 인수인계 노트 초안
// ─────────────────────────────────────────────

/** 민감정보 자동 가림: 연락처, 계정·비밀번호, 건강·병원 */
const SENSITIVE: { re: RegExp; label: string }[] = [
  { re: /01[016789]-?\d{3,4}-?\d{4}/g, label: "[연락처 가림]" },
  { re: /(비밀번호|비번|패스워드)\s*[:：]?\s*\S+/g, label: "[비밀번호 가림]" },
  { re: /(계정|아이디|ID)\s*(은|는|:)?\s*[A-Za-z0-9_.-]+\s*\/?/g, label: "[계정 가림] " },
  { re: /[^\s.,]*(병원|진료|병가|입원|수술|건강검진)[^\s.,]*/g, label: "[개인 일정 가림]" },
];

export function maskSensitive(text: string) {
  let masked = false;
  let out = text;
  for (const { re, label } of SENSITIVE) {
    if (re.test(out)) {
      masked = true;
      out = out.replace(re, label);
    }
    re.lastIndex = 0;
  }
  return { text: out.replace(/\s{2,}/g, " ").trim(), masked };
}

const RULE_PATTERNS: { re: RegExp; category: HandoverItem["category"] }[] = [
  { re: /(매월|매 학기|매주|매년|정기)/, category: "정기 업무" },
  { re: /(까지|마감|기한)/, category: "마감·일정" },
  { re: /(양식|공유폴더|절차|방법|시스템|PDF|엑셀)/, category: "절차·양식" },
  { re: /(담당|회계|문의)/, category: "담당자" },
];

function ruleHandover(msgs: Message[]): HandoverItem[] {
  const items: HandoverItem[] = [];
  const sorted = [...msgs].sort((a, b) => b.createdAt.localeCompare(a.createdAt)); // 최신 우선
  const seen = new Set<string>();
  for (const m of sorted) {
    const hit = RULE_PATTERNS.find((p) => p.re.test(m.content));
    if (!hit || m.content.length < 12) continue;
    const key = m.content.replace(/\d+/g, "#").slice(0, 18);
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({ id: uid("hi"), category: hit.category, text: clean(m.content), sourceIds: [m.id], sourceDate: m.createdAt.slice(0, 10) });
  }
  return items.slice(0, 12);
}

const HANDOVER_MAX = 22; // 실측: 22개 ≈ 2,900토큰 (대표 기능 1회 3,000토큰 이내)

/**
 * 토큰 상한 때문에 AI에 보낼 메시지를 고름 — 인수인계에 쓸모 있는 것 우선
 * 업무 단서(매월·마감·양식·담당 등)가 있거나, 전임자 본인이 쓴 글이거나, 날짜·숫자가 든 글을 먼저 뽑고
 * "네 알겠습니다" 같은 짧은 맞장구는 뺌. 같은 점수면 최신 글 우선, 보낼 때는 다시 시간순.
 */
export function pickForHandover(pub: Message[], fromId: string): Message[] {
  if (pub.length <= HANDOVER_MAX) return pub;
  const score = (m: Message) => {
    const t = clean(m.content);
    if (t.length < 12) return -1;
    return (RULE_PATTERNS.some((p) => p.re.test(t)) ? 3 : 0) + (m.senderId === fromId ? 2 : 0) + (/\d/.test(t) ? 1 : 0);
  };
  return pub
    .map((m, i) => ({ m, i, s: score(m) }))
    .filter((x) => x.s >= 0)
    .sort((a, b) => b.s - a.s || b.i - a.i)
    .slice(0, HANDOVER_MAX)
    .sort((a, b) => a.i - b.i)
    .map((x) => x.m);
}

/**
 * 인수인계 노트 초안 (전임자 본인에게만 보임)
 * @param msgs 전임자가 고른 방의 공개 메시지
 */
export async function draftHandover(fromId: string, msgs: Message[], roomName: (roomId: string) => string): Promise<{ items: HandoverItem[]; engine: "claude" | "rule"; tokens: { input: number; output: number } }> {
  const pub = publicOnly(msgs).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const numbered = pickForHandover(pub, fromId).map((m, i) => ({ n: i + 1, m }));
  const r = await callRoute<{ items: { category: HandoverItem["category"]; text: string; refs: number[]; sensitive: boolean }[] }>("/api/ai/handover", {
    fromName: nameOf(fromId),
    today: today(),
    // 연락처·계정·건강 정보는 AI에 보내기 전에 브라우저에서 먼저 가림 (민감정보가 외부로 나가지 않게)
    messages: numbered.map(({ n, m }) => ({ n, room: roomName(m.roomId), sender: nameOf(m.senderId), date: m.createdAt.slice(0, 10), text: maskSensitive(clean(m.content)).text })),
  });

  let items: HandoverItem[];
  let engine: "claude" | "rule" = "rule";
  let tokens = { input: 0, output: 0 };
  if (r.engine === "claude") {
    engine = "claude";
    tokens = r.usage;
    items = r.data.items.map((x) => {
      const srcs = x.refs.map((n) => numbered[n - 1]?.m).filter((m): m is Message => !!m);
      return { id: uid("hi"), category: x.category, text: x.text, sourceIds: srcs.map((m) => m.id), masked: x.sensitive, sourceDate: srcs.map((m) => m.createdAt.slice(0, 10)).sort().at(-1) };
    });
  } else {
    await delay(700);
    items = ruleHandover(pub);
  }
  // AI 결과든 규칙 결과든 민감정보는 프로그램이 한 번 더 가림
  items = items.map((it) => {
    const m = maskSensitive(it.text);
    return { ...it, text: m.text, masked: it.masked || m.masked || /가림\]/.test(m.text) };
  });
  return { items, engine, tokens: tokens.input ? tokens : { input: 0, output: 0 } };
}

export { estimateTokens };
