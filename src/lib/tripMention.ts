import type { ScheduleType } from "@/types";

/**
 * 채팅 메시지에서 "내 출장·외근·교육·휴가 일정" 언급을 규칙(정규식)으로 찾기 — AI 호출 없음(토큰 0)
 *
 * 예) "저는 12/27일 일산으로 출장을 갑니다" → { type: 출장, start: 2026-12-27, end: 2026-12-27, location: 일산 }
 *
 * 찾은 결과는 자동 등록하지 않고, 보낸 사람 본인에게만 "일정표에 추가할까요?"를 제안함.
 * 질문·제안("갈까요?", "가시나요?")이나 날짜가 없는 말은 제안하지 않음.
 */

export interface TripMention {
  type: ScheduleType;
  start: string; // YYYY-MM-DD
  end: string;
  location?: string;
}

const KIND: [RegExp, ScheduleType][] = [
  [/출장/, "출장"],
  [/외근/, "외근"],
  [/(교육|연수|워크숍|워크샵)/, "교육"],
  [/(휴가|연차)/, "휴가"],
];

// 질문·제안·남 이야기 → 제안하지 않음
const NOT_DEFINITE = /(\?|까요|나요|가요\?|어때|할까|갈까|가실|가세요|가시|하실|인가요|맞나요|될까|되나요|면 좋|하면 어떨)/;

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** 월·일만 있을 때 연도 정하기: 이미 두 달 넘게 지난 달이면 내년으로 봄 (12월에 "1/5" → 내년 1월) */
function withYear(m: number, d: number, now: Date) {
  let y = now.getFullYear();
  if (m < now.getMonth() + 1 - 1) y += 1;
  const date = new Date(y, m - 1, d);
  return date.getMonth() === m - 1 ? date : null; // 2/30 같은 잘못된 날짜 거르기
}

const WEEKDAY = "일월화수목금토";

function findDates(text: string, now: Date): Date[] {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const add = (n: number) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + n);
  const out: Date[] = [];
  let m: RegExpExecArray | null;

  // 2026-12-27 / 2026.12.27 / 2026년 12월 27일
  const full = /(\d{4})\s*[년.\-/]\s*(\d{1,2})\s*[월.\-/]\s*(\d{1,2})/g;
  while ((m = full.exec(text))) out.push(new Date(+m[1], +m[2] - 1, +m[3]));
  const rest = text.replace(full, " ");

  // 12/27, 12.27, 12월 27일 (+ 범위 "12/27~29", "12/27~12/29", "27일부터 29일까지")
  const md = /(\d{1,2})\s*(?:\/|\.|월\s*)\s*(\d{1,2})\s*일?(?:\s*(?:~|-|부터|에서)\s*(?:(\d{1,2})\s*(?:\/|\.|월\s*))?\s*(\d{1,2})\s*일?)?/g;
  while ((m = md.exec(rest))) {
    const s = withYear(+m[1], +m[2], now);
    if (!s) continue;
    out.push(s);
    if (m[4]) {
      const e = withYear(m[3] ? +m[3] : +m[1], +m[4], now);
      if (e && e >= s) out.push(e);
    }
  }

  if (!out.length) {
    if (/모레/.test(text)) out.push(add(2));
    else if (/내일/.test(text)) out.push(add(1));
    else if (/오늘/.test(text)) out.push(today);
    const wd = text.match(/(이번\s*주|다음\s*주)\s*([월화수목금토일])요일/);
    if (wd) {
      const mon = add(-((today.getDay() + 6) % 7)); // 이번 주 월요일
      const offset = (WEEKDAY.indexOf(wd[2]) + 6) % 7; // 월=0 … 일=6
      out.push(new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + offset + (/다음/.test(wd[1]) ? 7 : 0)));
    }
  }
  return out;
}

export function detectTripMention(text: string, now = new Date()): TripMention | null {
  if (!text || text.length > 300) return null;
  const kind = KIND.find(([re]) => re.test(text));
  if (!kind) return null;
  if (NOT_DEFINITE.test(text)) return null;

  const dates = findDates(text, now);
  if (!dates.length) return null;
  const start = dates[0];
  const end = dates[1] && dates[1] >= start ? dates[1] : start;

  // 장소: "일산으로 출장", "대구에 출장", "출장지: 대구"
  const loc =
    text.match(/([가-힣A-Za-z0-9]{2,15}?)(?:으로|로|에)\s*(?:\S+\s*)?(?:출장|외근|교육|연수|워크숍|워크샵)/)?.[1] ??
    text.match(/(?:출장지|장소)\s*[:：]?\s*([가-힣A-Za-z0-9 ]{2,20})/)?.[1]?.trim() ??
    text.match(/([가-힣]{2,8})\s+(?:출장|외근|교육|연수|워크숍|워크샵)/)?.[1]; // "부산 출장", "서울 워크숍"
  const location = loc && !/^(저는|제가|저|우리|오늘|내일|모레|다음|이번|까지|부터|오전|오후|하루|종일|\d+일?)$|(요일|까지|부터)$/.test(loc) ? loc : undefined;

  return { type: kind[1], start: ymd(start), end: ymd(end), location };
}
