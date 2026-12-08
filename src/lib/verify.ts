/**
 * AI 요약의 핵심 정보를 원문 메시지와 대조 (AI를 다시 부르지 않음 → 추가 토큰 0)
 *
 *  ✅ 확인됨   : 인용문(quote)이 근거 메시지에 실제로 있고, 값에 나온 날짜·숫자도 근거 메시지에 있음
 *  ⚠️ 확인 필요 : 근거 메시지가 없거나, 인용문·날짜·숫자를 원문에서 찾지 못함 (AI가 잘못 읽었거나 지어냈을 수 있음)
 */

import type { KeyInfo, Message } from "@/types";

const norm = (s: string) => s.replace(/\s+/g, "").replace(/[「」"'“”‘’.,·]/g, "");

/** "12/17(목)", "12월 17일", "17일(목)" → [{m?:12, d:17}] */
function datesIn(text: string) {
  const out: { m?: number; d: number }[] = [];
  for (const x of text.matchAll(/(\d{1,2})\s*[\/월.]\s*(\d{1,2})\s*일?/g)) out.push({ m: Number(x[1]), d: Number(x[2]) });
  if (!out.length) for (const x of text.matchAll(/(\d{1,2})\s*일/g)) out.push({ d: Number(x[1]) });
  return out;
}

function dateAppears(date: { m?: number; d: number }, sourceText: string) {
  const found = datesIn(sourceText);
  return found.some((f) => f.d === date.d && (date.m === undefined || f.m === undefined || f.m === date.m));
}

export function verifyKeyInfo(k: KeyInfo, byId: Map<string, Message>): KeyInfo {
  const sources = k.sourceIds.map((id) => byId.get(id)).filter((m): m is Message => !!m && !m.isPrivate);
  if (!sources.length) return { ...k, verified: "확인 필요" };
  const joined = sources.map((m) => m.content).join("\n");

  const quoteOk = !k.quote || norm(joined).includes(norm(k.quote));
  let valueOk = true;
  if (k.type === "일정" || k.type === "마감") {
    const ds = datesIn(k.value);
    valueOk = ds.every((d) => dateAppears(d, joined));
  } else if (k.type === "금액") {
    const nums = k.value.match(/\d[\d,]*/g) ?? [];
    valueOk = nums.every((n) => norm(joined).includes(n.replace(/,/g, "")) || joined.includes(n));
  } else if (k.type === "장소") {
    const words = k.value.split(/\s+/).filter((w) => w.length >= 2);
    valueOk = !words.length || words.some((w) => joined.includes(w));
  }
  return { ...k, verified: quoteOk && valueOk ? "확인됨" : "확인 필요" };
}

export function verifyAll(items: KeyInfo[], messages: Message[]) {
  const byId = new Map(messages.map((m) => [m.id, m]));
  return items.map((k) => verifyKeyInfo(k, byId));
}
