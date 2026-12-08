"use client";

import { useMemo, useSyncExternalStore } from "react";
import { mergeSchedules, useApp } from "@/lib/store";
import { getStaff } from "@/lib/directory";
import { findAbsence } from "@/lib/absence";

const subscribe = () => () => {};

/** localStorage에 저장된 상태가 복원된 뒤에만 화면을 그리기 위한 훅 (SSR 불일치 방지) */
export function useHydrated() {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}

export function useMe() {
  const id = useApp((s) => s.currentUserId);
  return id ? getStaff(id) : undefined;
}

/** 화면에서 쓰는 전체 일정 (공식 우선, 겹치는 대화추출 일정은 숨김) */
export function useSchedules() {
  const official = useApp((s) => s.officialSchedules);
  const conversation = useApp((s) => s.schedules);
  return useMemo(() => mergeSchedules(official, conversation), [official, conversation]);
}

/** 해당 교직원의 오늘 부재 정보 (공식 일정 기준) */
export function useAbsence(staffId?: string) {
  const official = useApp((s) => s.officialSchedules);
  return useMemo(() => (staffId ? findAbsence(official, staffId) : undefined), [official, staffId]);
}
