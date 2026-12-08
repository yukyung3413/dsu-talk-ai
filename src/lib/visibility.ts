import type { Message, Room } from "@/types";

/**
 * 이 메시지를 해당 사용자가 볼 수 있는가?
 *
 * ⚠️ 지금은 프론트엔드에서 거르고 있지만, Supabase 연동 시에는
 *    반드시 같은 규칙을 DB의 RLS 정책으로 옮겨야 합니다.
 *    (화면에서만 숨기면 개발자도구로 귓속말이 보입니다)
 *
 *  - 방 참여자여야 하고
 *  - 공개 메시지이거나, 내가 보냈거나, 내가 귓속말 대상이면 볼 수 있음
 */
export function canSee(message: Message, room: Room, userId: string): boolean {
  if (!room.memberIds.includes(userId)) return false;
  if (!message.isPrivate) return true;
  return message.senderId === userId || message.recipientIds.includes(userId);
}

/** 방 전체가 보는 결과물(AI 요약 등)에는 공개 메시지만 사용 */
export function publicOnly(messages: Message[]): Message[] {
  return messages.filter((m) => !m.isPrivate && !m.system);
}
