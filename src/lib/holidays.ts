/**
 * 주말·공휴일 판정 (휴가는 근무일에만 쓰므로 일정표·휴가일수 계산에 사용)
 *
 * 지금은 2026~2027년 관공서 공휴일(대체공휴일·선거일 포함)을 직접 적어 둠.
 * 서비스화 시: 공공데이터포털 '한국천문연구원 특일 정보' API나 학교 학사력에서 받아 오도록 교체.
 */

export const HOLIDAYS: Record<string, string> = {
  // 2026
  "2026-01-01": "신정",
  "2026-02-16": "설날 연휴",
  "2026-02-17": "설날",
  "2026-02-18": "설날 연휴",
  "2026-03-01": "삼일절",
  "2026-03-02": "대체공휴일",
  "2026-05-05": "어린이날",
  "2026-05-24": "부처님오신날",
  "2026-05-25": "대체공휴일",
  "2026-06-03": "지방선거",
  "2026-06-06": "현충일",
  "2026-08-15": "광복절",
  "2026-08-17": "대체공휴일",
  "2026-09-24": "추석 연휴",
  "2026-09-25": "추석",
  "2026-09-26": "추석 연휴",
  "2026-09-28": "대체공휴일",
  "2026-10-03": "개천절",
  "2026-10-05": "대체공휴일",
  "2026-10-09": "한글날",
  "2026-12-25": "성탄절",
  // 2027
  "2027-01-01": "신정",
  "2027-02-06": "설날 연휴",
  "2027-02-07": "설날",
  "2027-02-08": "설날 연휴",
  "2027-02-09": "대체공휴일",
  "2027-03-01": "삼일절",
  "2027-05-05": "어린이날",
  "2027-05-13": "부처님오신날",
  "2027-06-06": "현충일",
  "2027-08-15": "광복절",
  "2027-08-16": "대체공휴일",
  "2027-09-14": "추석 연휴",
  "2027-09-15": "추석",
  "2027-09-16": "추석 연휴",
  "2027-10-03": "개천절",
  "2027-10-04": "대체공휴일",
  "2027-10-09": "한글날",
  "2027-10-11": "대체공휴일",
  "2027-12-25": "성탄절",
  "2027-12-27": "대체공휴일",
};

const pad = (n: number) => String(n).padStart(2, "0");
const ymdOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (v: string) => {
  const [y, m, d] = v.split("-").map(Number);
  return new Date(y, m - 1, d);
};

export const holidayName = (day: string) => HOLIDAYS[day];

/** 근무일 = 주말도 공휴일도 아닌 날 */
export function isWorkday(day: string) {
  const w = parse(day).getDay();
  return w !== 0 && w !== 6 && !HOLIDAYS[day];
}

/** 쉬는 날이면 왜 쉬는지 (토요일 / 일요일 / 공휴일 이름) */
export function offDayReason(day: string) {
  const w = parse(day).getDay();
  return HOLIDAYS[day] ?? (w === 6 ? "토요일" : w === 0 ? "일요일" : undefined);
}

/** 기간 안의 근무일 수 */
export function countWorkdays(start: string, end: string) {
  if (!start || !end || end < start) return 0;
  let n = 0;
  for (const d = parse(start); ymdOf(d) <= end; d.setDate(d.getDate() + 1)) if (isWorkday(ymdOf(d))) n++;
  return n;
}

/** base에서 n번째 근무일 (n=0이면 base가 근무일이면 그날, 아니면 다음 근무일) */
export function addWorkdays(base: Date, n: number) {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  while (!isWorkday(ymdOf(d))) d.setDate(d.getDate() + 1);
  for (let i = 0; i < n; ) {
    d.setDate(d.getDate() + 1);
    if (isWorkday(ymdOf(d))) i++;
  }
  return ymdOf(d);
}
