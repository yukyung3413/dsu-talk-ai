/**
 * 출장 신청서 글자에서 출장 정보를 규칙(정규식)으로 뽑기
 * Claude API 키가 없을 때 쓰는 방법입니다. 키가 있으면 AI가 같은 형식으로 뽑습니다.
 */

export interface TripFields {
  applicant?: string;
  department?: string;
  start?: string; // YYYY-MM-DD
  end?: string;
  location?: string;
  purpose?: string;
  kind?: "출장" | "교육" | "외근";
  doc_no?: string;
  approved?: boolean;
}

const pad = (n: string | number) => String(n).padStart(2, "0");

/** "2026년 12월 9일", "2026-12-09", "2026.12.09" → YYYY-MM-DD */
function toYmd(y: string, m: string, d: string) {
  return `${y}-${pad(m)}-${pad(d)}`;
}

const DATE = /(\d{4})\s*[년.\-/]\s*(\d{1,2})\s*[월.\-/]\s*(\d{1,2})\s*일?/g;

/** "라벨 값" 형태의 한 줄에서 값만 (다음 라벨이 같은 줄에 있으면 거기서 자름) */
function lineValue(text: string, labels: string[], stopLabels: string[] = []) {
  for (const label of labels) {
    const re = new RegExp(`(?:^|\\n)\\s*${label}\\s*[:：]?\\s*([^\\n]+)`);
    const m = text.match(re);
    if (m) {
      let v = m[1].trim();
      for (const stop of stopLabels) {
        const idx = v.indexOf(` ${stop}`);
        if (idx > 0) v = v.slice(0, idx);
      }
      return v.trim();
    }
  }
  return undefined;
}

export function parseTripText(text: string): TripFields {
  const t = text.replace(/\r/g, "");
  const out: TripFields = {};

  // 기간: "출장 기간" 줄의 날짜 두 개 → 없으면 문서 전체에서 처음 두 날짜
  const periodLine = lineValue(t, ["출장\\s*기간", "출장일시", "기간"]) ?? "";
  const dates = [...periodLine.matchAll(DATE)];
  const all = dates.length ? dates : [...t.matchAll(DATE)];
  if (all[0]) out.start = toYmd(all[0][1], all[0][2], all[0][3]);
  if (all[1]) out.end = toYmd(all[1][1], all[1][2], all[1][3]);
  else if (out.start) out.end = out.start;

  out.location = lineValue(t, ["출장지", "장\\s*소", "출장장소"], ["경유지"]);
  out.purpose = lineValue(t, ["출장\\s*목적", "목\\s*적"]);
  out.applicant = lineValue(t, ["신청자", "신청인", "성\\s*명"], ["직위", "직급", "직 급", "관련문서"])?.replace(/\s*\(.*\)$/, "");
  out.department = lineValue(t, ["부서", "소\\s*속"], ["직위", "직급", "직 급"]);
  out.doc_no = t.match(/문서\s*번호\s*[:：]?\s*([A-Z가-힣]+-\d{4}-\d+)/)?.[1];
  out.approved = /(승인\s*완료|결재\s*완료|결재완료)/.test(t);

  if (out.purpose && /교육|연수|워크숍/.test(out.purpose) && !/인솔|운영/.test(out.purpose)) out.kind = "교육";
  else out.kind = "출장";

  return out;
}
