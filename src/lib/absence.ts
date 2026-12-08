import { getStaff } from "@/lib/directory";
import { ymd } from "@/lib/utils";
import { isWorkday } from "@/lib/holidays";
import type { Schedule } from "@/types";

/**
 * 오늘 부재 여부 — 공식 일정(휴가등록·출장신청)만 사용합니다.
 * 대화에서 추출한 일정은 미확정이라 "부재 안내"에는 쓰지 않습니다.
 * 결재중인 출장도 안내하되 화면에 "결재중"으로 구분합니다.
 */
export function findAbsence(official: Schedule[], staffId: string, date = new Date()): Schedule | undefined {
  const day = ymd(date);
  // 휴가는 근무일에만 부재로 봄 (휴가 기간 사이의 주말·공휴일은 휴가가 아님)
  const hits = official.filter((s) => s.staffId === staffId && s.start <= day && s.end >= day && (s.type !== "휴가" || isWorkday(day)));
  // 승인된 일정 우선
  return hits.find((s) => s.status === "승인") ?? hits[0];
}

const md = (v: string) => `${Number(v.slice(5, 7))}/${Number(v.slice(8, 10))}`;

export function periodLabel(s: Schedule) {
  return s.start === s.end ? md(s.start) : `${md(s.start)}~${md(s.end)}`;
}

/** 짧은 상태 문구: "연차 · 11/21" / "출장 · 11/21~22 · 부산 해운대구" */
export function absenceShort(s: Schedule) {
  const kind = s.source === "휴가등록" ? s.leaveKind ?? "휴가" : s.type;
  return [kind, periodLabel(s), s.source === "출장신청" ? s.location : null].filter(Boolean).join(" · ");
}

/** 업무대행자 — 휴가등록에만 있고, 본인이 "부재 안내에 표시"를 고른 경우에만 보여줌 */
export function proxyOf(s: Schedule) {
  return s.source === "휴가등록" && s.showProxy && s.proxyStaffId ? getStaff(s.proxyStaffId) : undefined;
}
