/**
 * "OO 메일 찾아줘" 자연어 메일 검색
 *
 * 질문에서 조건을 뽑아 메일함을 검색합니다.
 *   보낸 사람: "권나연이 보낸", "신동현 팀장님 메일", "내가 보낸"
 *   기간:      "이번 주", "지난주", "이번 달", "지난달", "11월", "최근"
 *   첨부:      "첨부", "파일 있는"
 *   키워드:    나머지 단어 (제목 가중치 3, 본문 1, 첨부파일명 2)
 *
 * 토큰 절약: 검색 자체는 DB(지금은 배열) 조회라 AI 토큰을 쓰지 않습니다.
 * Claude API 연동 후에는 질문 → 검색 조건(JSON) 변환에만 AI를 쓰고(약 150~250 토큰),
 * 메일 본문은 AI에 보내지 않습니다.
 */

import { staff } from "@/data/mock";
import { getMailbox } from "@/lib/integrations/mail";
import { ymd } from "@/lib/utils";
import type { Mail } from "@/types";

export const MAIL_SEARCH_INTENT = /(메일|이메일|편지).{0,12}(찾|검색|보여|목록|어디|있었)|(찾아|검색해).{0,6}(메일|이메일)/;

export interface MailQuery {
  senderId?: string;
  sentByMe?: boolean;
  from?: string;
  to?: string;
  periodLabel?: string;
  hasAttachment?: boolean;
  keywords: string[];
}

const STOP = new Set(["메일", "이메일", "찾아줘", "찾아", "찾아주세요", "검색", "검색해줘", "보여줘", "알려줘", "관련", "관련된", "내용", "대한", "보낸", "받은", "있는", "있었던", "온", "왔던", "그", "좀", "거", "것", "전부", "모두", "목록", "첨부", "첨부된", "첨부파일", "파일", "있었지", "어디", "있어", "최근", "님", "팀장님"]);

function particle(w: string) {
  return w.replace(/(에서|에게서|한테서|에게|한테|께서|으로|로|이랑|랑|하고|은|는|이|가|을|를|의|도|만|과|와|요)$/u, "");
}

function period(q: string): Pick<MailQuery, "from" | "to" | "periodLabel"> {
  const now = new Date();
  const d0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const add = (n: number) => new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() + n);
  const mon = add(-((d0.getDay() + 6) % 7));
  const week = (offset: number) => [new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + offset), new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + offset + 6)];

  if (/오늘/.test(q)) return { from: ymd(d0), to: ymd(d0), periodLabel: "오늘" };
  if (/어제/.test(q)) return { from: ymd(add(-1)), to: ymd(add(-1)), periodLabel: "어제" };
  if (/지난\s?주/.test(q)) {
    const [a, b] = week(-7);
    return { from: ymd(a), to: ymd(b), periodLabel: "지난주" };
  }
  if (/이번\s?주/.test(q)) {
    const [a, b] = week(0);
    return { from: ymd(a), to: ymd(b), periodLabel: "이번 주" };
  }
  if (/지난\s?달/.test(q)) {
    const a = new Date(d0.getFullYear(), d0.getMonth() - 1, 1);
    return { from: ymd(a), to: ymd(new Date(d0.getFullYear(), d0.getMonth(), 0)), periodLabel: "지난달" };
  }
  if (/이번\s?달/.test(q)) return { from: ymd(new Date(d0.getFullYear(), d0.getMonth(), 1)), to: ymd(d0), periodLabel: "이번 달" };
  const m = q.match(/(\d{1,2})월/);
  if (m) {
    const mm = Number(m[1]) - 1;
    const y = mm > d0.getMonth() ? d0.getFullYear() - 1 : d0.getFullYear();
    return { from: ymd(new Date(y, mm, 1)), to: ymd(new Date(y, mm + 1, 0)), periodLabel: `${mm + 1}월` };
  }
  if (/최근/.test(q)) return { from: ymd(add(-30)), to: ymd(d0), periodLabel: "최근 30일" };
  return {};
}

export function parseMailQuery(q: string): MailQuery {
  const sentByMe = /(내가|제가)\s?(보낸|쓴)/.test(q);
  const sender = sentByMe ? undefined : staff.find((s) => q.includes(s.name));
  const p = period(q);
  const hasAttachment = /(첨부|파일)/.test(q) || undefined;

  const names = new Set(staff.map((s) => s.name));
  const keywords = q
    .replace(/[?.!,"'‘’“”]/g, " ")
    .replace(/(이번|지난)\s?(주|달)|오늘|어제|최근|\d{1,2}월/g, " ")
    .split(/\s+/)
    .map(particle)
    .filter((w) => w.length >= 2 && !STOP.has(w) && !names.has(w) && !/^(내가|제가|팀장|주무관|연구원|교수)/.test(w));

  return { senderId: sender?.id, sentByMe, ...p, hasAttachment, keywords };
}

export function searchMails(userId: string, query: MailQuery): Mail[] {
  const box = getMailbox(userId);
  const scored = box
    .filter((m) => (query.sentByMe ? m.fromId === userId : true))
    .filter((m) => (query.senderId ? m.fromId === query.senderId : true))
    .filter((m) => (query.from ? m.date >= query.from && m.date <= query.to! : true))
    .filter((m) => (query.hasAttachment ? !!m.attachments?.length : true))
    .map((m) => {
      if (!query.keywords.length) return { m, s: 1 };
      const files = (m.attachments ?? []).map((a) => a.name).join(" ");
      const s = query.keywords.reduce((n, k) => {
        const short = k.slice(0, 2);
        return n + (m.subject.includes(k) ? 3 : m.subject.includes(short) ? 1 : 0) + (m.body.includes(k) ? 1 : 0) + (files.includes(k) ? 2 : 0);
      }, 0);
      return { m, s };
    })
    .filter((x) => x.s > 0);

  if (!scored.length) return [];
  const top = Math.max(...scored.map((x) => x.s));
  // 키워드 검색이면 1등 점수의 절반 이상만 (관련 없는 메일 제외)
  return scored
    .filter((x) => !query.keywords.length || x.s >= top * 0.5)
    .sort((a, b) => b.s - a.s || b.m.date.localeCompare(a.m.date))
    .slice(0, 8)
    .map((x) => x.m);
}

export function describeQuery(q: MailQuery, senderName?: string) {
  return [q.periodLabel, q.sentByMe ? "내가 보낸" : senderName ? `${senderName}님이 보낸` : null, q.hasAttachment ? "첨부파일 있는" : null, q.keywords.length ? `'${q.keywords.join(" ")}' 관련` : null]
    .filter(Boolean)
    .join(" · ");
}
