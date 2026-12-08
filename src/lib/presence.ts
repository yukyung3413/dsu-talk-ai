"use client";

/**
 * 접속 상태
 *  - Supabase 모드: Realtime Presence로 실제 접속자를 주고받음 (DB에 저장하지 않음)
 *  - 프로토타입 모드: 다른 교직원 상태를 시연용으로 정해 둠
 *
 * 표시 우선순위: 휴가·출장 > 직접 설정한 상태(회의중·방해금지) > 자동(온라인·자리비움)
 * "접속 상태 숨기기"를 고르면 다른 사람에게는 오프라인으로 보입니다.
 * 정확한 마지막 접속 시각은 보여주지 않습니다 (감시 논란 방지).
 */

import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase/client";
import type { MyStatus, Presence } from "@/types";
import { isStatusActive } from "@/lib/notify";

export interface PresenceInfo {
  presence: Presence;
  message?: string;
}

export const IDLE_MS = 10 * 60 * 1000; // 10분 동안 활동이 없으면 자리비움

/** 내 상태 + 활동 여부 → 다른 사람에게 보일 상태 */
export function toPresence(status: MyStatus, active: boolean): PresenceInfo {
  const on = isStatusActive(status);
  if (on && status.mode === "hidden") return { presence: "offline" };
  if (on && status.mode === "dnd") return { presence: "dnd", message: status.message };
  if (on && status.mode === "meeting") return { presence: "meeting", message: status.message };
  return { presence: active ? "online" : "away", message: status.message };
}

/** 프로토타입 모드: 시연용 다른 교직원 상태 (s1 김민준 … s21 오지훈) */
export const DEMO_PRESENCE: Record<string, PresenceInfo> = {
  s1: { presence: "online" },
  s2: { presence: "online" },
  s4: { presence: "away" },
  s7: { presence: "online" },
  s9: { presence: "meeting", message: "오후 3시까지 회의" },
  s12: { presence: "online" },
  s14: { presence: "online" },
  s16: { presence: "away" },
  s17: { presence: "dnd", message: "논문 마감 작업 중" },
  s18: { presence: "online" },
  s20: { presence: "online" },
  s21: { presence: "online" },
};

type Payload = { staffId: string; presence: Presence; message?: string };

/** Supabase Realtime Presence 시작 — 반환값의 update로 내 상태를 알리고, stop으로 종료 */
export function startPresence(me: string, onSync: (map: Record<string, PresenceInfo>) => void) {
  if (!supabase) return { update: () => {}, stop: () => {} };
  const channel: RealtimeChannel = supabase.channel("presence:dsu-talk", { config: { presence: { key: me } } });
  let current: Payload | null = null;

  channel
    .on("presence", { event: "sync" }, () => {
      const state = channel.presenceState<Payload>();
      const map: Record<string, PresenceInfo> = {};
      for (const [key, metas] of Object.entries(state)) {
        const p = metas.at(-1);
        if (p) map[key] = { presence: p.presence, message: p.message };
      }
      onSync(map);
    })
    .subscribe((status) => {
      if (status === "SUBSCRIBED" && current) void channel.track(current);
    });

  return {
    update(info: PresenceInfo) {
      current = { staffId: me, ...info };
      // 숨기기: 아예 알리지 않음 → 다른 사람에게 오프라인으로 보임
      if (info.presence === "offline") void channel.untrack();
      else void channel.track(current);
    },
    stop() {
      void channel.untrack();
      supabase?.removeChannel(channel);
    },
  };
}

export const PRESENCE_LABEL: Record<Presence, string> = {
  online: "온라인",
  away: "자리비움",
  meeting: "회의중",
  dnd: "방해금지",
  offline: "오프라인",
};

export const PRESENCE_DOT: Record<Presence, string> = {
  online: "bg-emerald-500",
  away: "bg-amber-400",
  meeting: "bg-orange-500",
  dnd: "bg-rose-500",
  offline: "bg-slate-300",
};
