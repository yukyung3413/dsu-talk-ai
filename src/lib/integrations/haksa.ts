/**
 * 학사행정 연동 어댑터 (프로토타입)
 *
 * 앱은 이 모듈의 fetchOfficialSchedules()만 호출합니다.
 *  - 지금: 가상 원본 데이터(data/haksa-mock.ts)를 앱의 Schedule 형식으로 변환
 *  - 서비스화 시: 전산 부서에서 제공하는 연동 API(또는 DB 조회 뷰)를 호출하도록
 *    fetchRawLeaves / fetchRawTrips 두 함수만 교체하면 됩니다.
 *    (화면 스크래핑은 보안 정책상 사용하지 않음)
 *
 * 원본 → 앱 매핑
 *  휴가등록:   휴가시작일·종료일 → start/end, 휴가형태 → leaveKind, 업무대행자 → proxyStaffId, 사유 → reason(본인만 열람)
 *  출장신청서: 출장기간 → start/end, 장소 → location, 출장목적 → purpose, 결재상태 → status
 *              ※ 출장신청서에는 업무대행자 항목이 없으므로 proxyStaffId를 채우지 않음
 */

import { rawLeaves, rawTrips, type RawLeaveRecord, type RawTripRequest } from "@/data/haksa-mock";
import { staff } from "@/data/mock";
import { addWorkdays } from "@/lib/holidays";
import type { Schedule } from "@/types";

const byName = (name: string) => staff.find((s) => s.name === name)?.id;

async function fetchRawLeaves(): Promise<RawLeaveRecord[]> {
  // TODO(서비스화): return fetch("/api/haksa/leaves").then(r => r.json())
  return rawLeaves;
}

async function fetchRawTrips(): Promise<RawTripRequest[]> {
  // TODO(서비스화): return fetch("/api/haksa/trips").then(r => r.json())
  return rawTrips;
}

export function mapLeave(r: RawLeaveRecord, base: Date, i: number): Schedule | null {
  const staffId = byName(r.성명);
  if (!staffId) return null;
  // 가상 휴가 날짜는 "오늘부터 n번째 근무일"로 계산 → 주말·공휴일에 휴가가 잡히지 않음
  return {
    id: `lv-${r.교직원번호}-${i}`,
    staffId,
    type: "휴가",
    title: r.휴가형태,
    start: addWorkdays(base, r.휴가시작일),
    end: addWorkdays(base, r.휴가종료일),
    source: "휴가등록",
    status: "승인",
    leaveKind: r.휴가형태,
    days: r.휴일수,
    proxyStaffId: byName(r.업무대행자),
    showProxy: r.업무대행자공개,
    location: r.행선지,
    reason: r.사유,
  };
}

/** 숫자면 오늘부터 n번째 근무일, 문자열이면 그 날짜 그대로 */
const day = (base: Date, v: number | string) => (typeof v === "string" ? v : addWorkdays(base, v));

export function mapTrip(r: RawTripRequest, base: Date): Schedule | null {
  const staffId = byName(r.성명);
  if (!staffId) return null;
  return {
    id: `tr-${r.문서번호}`,
    staffId,
    type: r.구분,
    title: r.출장목적,
    // 출장도 근무일 기준 → 주말·성탄절 등에 출장이 잡히지 않음
    start: day(base, r.출장시작일),
    end: day(base, r.출장종료일),
    source: "출장신청",
    status: r.결재상태 === "결재완료" ? "승인" : "결재중",
    location: r.장소,
    purpose: r.출장목적,
    docNo: r.문서번호,
  };
}

/** 휴가등록 + 출장신청서 → 공식 일정 */
function build(leaves: RawLeaveRecord[], trips: RawTripRequest[], base: Date): Schedule[] {
  const all = [...leaves.map((r, i) => mapLeave(r, base, i)), ...trips.map((r) => mapTrip(r, base))].filter((x): x is Schedule => !!x);
  // 날짜를 고정한 출장(예: 창원 실습 12/22~23)과 겹치는 "오늘 기준" 일정은 같은 사람이면 뺌
  // → 언제 시연해도 한 사람이 같은 날 두 곳에 있지 않음
  const fixedIds = new Set(trips.filter((r) => typeof r.출장시작일 === "string").map((r) => `tr-${r.문서번호}`));
  const fixed = all.filter((s) => fixedIds.has(s.id));
  return all.filter((s) => fixedIds.has(s.id) || !fixed.some((f) => f.staffId === s.staffId && s.start <= f.end && f.start <= s.end));
}

export async function fetchOfficialSchedules(base = new Date()): Promise<Schedule[]> {
  const [leaves, trips] = await Promise.all([fetchRawLeaves(), fetchRawTrips()]);
  return build(leaves, trips, base);
}

/** 초기 렌더용 동기 버전 (가상 데이터이므로 즉시 계산 가능) */
export function officialSchedulesSync(base = new Date()): Schedule[] {
  return build(rawLeaves, rawTrips, base);
}
