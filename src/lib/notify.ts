/**
 * 알림 규칙 — "기본값은 꼭 필요한 것만, 나머지는 사용자가 설정"
 *
 *  기본 켬 : 1:1 대화, 나를 멘션·귓속말, 중요 메시지
 *  기본 끔 : 단체방 일반 메시지(방별로 켜기), 오픈채팅
 *  방해금지 : 중요 메시지만, 그것도 받는 사람이 허용한 범위(모두/같은 부서/아무도)만
 *  휴가·출장 중 : 모든 알림을 모아 두었다가 복귀 후 한 번에 (중요 메시지 포함)
 */

import type { MyStatus, NotificationSettings, Room, Message } from "@/types";

export const DEFAULT_SETTINGS: NotificationSettings = {
  dm: true,
  mention: true,
  important: true,
  group: false,
  open: false,
  importantFrom: "dept",
  autoDndOnLeave: true,
  offHours: false,
  offHoursStart: "18:00",
  offHoursEnd: "09:00",
  browser: true,
  sound: true,
};

/**
 * 이 방의 일반 메시지 알림이 켜져 있는지
 * 방에서 종 아이콘으로 직접 바꾼 값이 있으면 그 값, 없으면 알림 설정의 기본값(1:1 / 단체방 / 오픈채팅)
 */
export function roomAlertsOn(room: Pick<Room, "id" | "type">, roomAlerts: Record<string, boolean>, settings: NotificationSettings) {
  return roomAlerts[room.id] ?? settings[room.type === "dm" ? "dm" : room.type === "open" ? "open" : "group"];
}

/** 같은 사람(같은 방)에게 하루에 보낼 수 있는 중요 메시지 수 */
export const IMPORTANT_DAILY_LIMIT = 2;

export function isStatusActive(s: MyStatus, now = new Date()) {
  if (s.mode === "auto") return false;
  return !s.until || new Date(s.until) > now;
}

function inOffHours(settings: NotificationSettings, now = new Date()) {
  if (!settings.offHours) return false;
  const hm = now.getHours() * 60 + now.getMinutes();
  const toMin = (v: string) => {
    const [h, m] = v.split(":").map(Number);
    return h * 60 + (m || 0);
  };
  const s = toMin(settings.offHoursStart);
  const e = toMin(settings.offHoursEnd);
  return s <= e ? hm >= s && hm < e : hm >= s || hm < e; // 자정을 넘는 구간 처리
}

export type NotifyKind = "dm" | "mention" | "important" | "group" | "open";

export interface NotifyDecision {
  show: boolean; // 지금 알림 표시
  held: boolean; // 휴가 중이라 모아 둠
  kind: NotifyKind;
  why: string;
}

export function decideNotification(input: {
  msg: Message;
  room: Room;
  me: string;
  myDeptId?: string;
  senderDeptId?: string;
  settings: NotificationSettings;
  status: MyStatus;
  muted: boolean;
  onLeave: boolean;
  now?: Date;
}): NotifyDecision {
  const { msg, room, me, settings, status, muted, onLeave } = input;
  const kind: NotifyKind = msg.important ? "important" : room.type === "dm" ? "dm" : msg.mentionIds.includes(me) || msg.recipientIds.includes(me) ? "mention" : room.type === "open" ? "open" : "group";
  const none = (why: string): NotifyDecision => ({ show: false, held: false, kind, why });

  if (msg.senderId === me || msg.system) return none("내 메시지");
  // 중요·멘션은 전체 설정만 보고, 일반 메시지는 그 방의 알림(종 아이콘) 상태를 따름
  const enabled = kind === "important" || kind === "mention" ? settings[kind] : !muted;
  if (!enabled) return none("알림 꺼짐");

  if (onLeave && settings.autoDndOnLeave) return { show: false, held: true, kind, why: "휴가·출장 중 — 복귀 후 모아서 알림" };

  const dnd = (status.mode === "dnd" && isStatusActive(status, input.now)) || inOffHours(settings, input.now);
  if (dnd) {
    if (kind !== "important") return none("방해금지 중");
    if (settings.importantFrom === "none") return none("방해금지 중 · 중요 알림도 받지 않음");
    if (settings.importantFrom === "dept" && input.senderDeptId !== input.myDeptId) return none("방해금지 중 · 다른 부서의 중요 알림");
  }
  return { show: true, held: false, kind, why: "알림" };
}
