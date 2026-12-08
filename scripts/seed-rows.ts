/**
 * 가상 데이터(src/data/mock.ts) → DB 행(snake_case) 변환
 * seed 스크립트와 테스트에서 함께 사용합니다.
 */
import { conversationSchedules, departments, mails, messages, posts, rooms, staff } from "../src/data/mock";

export function buildSeedRows(authUserIds: Record<string, string | null> = {}) {
  return {
    departments: departments.map((d) => ({ id: d.id, name: d.name })),
    staff: staff.map((s) => ({
      id: s.id,
      auth_user_id: authUserIds[s.id] ?? null,
      employee_no: s.employeeNo,
      name: s.name,
      department_id: s.departmentId,
      position: s.position,
      extension: s.extension,
      email: s.email,
      color: s.color,
    })),
    rooms: rooms.map((r) => ({
      id: r.id,
      type: r.type,
      name: r.name ?? null,
      description: r.description ?? null,
      topic: r.topic ?? null,
      owner_id: r.ownerId ?? null,
      created_at: r.createdAt,
    })),
    room_members: rooms.flatMap((r) =>
      r.memberIds.map((staffId) => ({
        room_id: r.id,
        staff_id: staffId,
        joined_at: r.createdAt,
        // 시연 시작 시 최근 메시지가 '안 읽음'으로 보이도록
        last_read_at: "2026-11-19T15:00:00+09:00",
      })),
    ),
    messages: messages.map((m) => ({
      id: m.id,
      room_id: m.roomId,
      sender_id: m.senderId,
      content: m.content,
      mention_ids: m.mentionIds,
      is_private: m.isPrivate,
      recipient_ids: m.recipientIds,
      file_name: m.file?.name ?? null,
      file_size: m.file?.size ?? null,
      system: !!m.system,
      important: !!m.important,
      important_reason: m.importantReason ?? null,
      created_at: m.createdAt,
    })),
    mails: mails.map((m) => ({
      id: m.id,
      from_id: m.fromId,
      to_ids: m.toIds,
      subject: m.subject,
      body: m.body,
      sent_on: m.date,
      attachments: m.attachments ?? [],
    })),
    schedules: conversationSchedules.map((s) => ({
      id: s.id,
      staff_id: s.staffId,
      type: s.type,
      title: s.title,
      start_date: s.start,
      end_date: s.end,
      source: s.source,
      created_by: s.staffId,
    })),
    posts: posts.map((p) => ({
      id: p.id,
      category: p.category,
      title: p.title,
      body: p.body,
      author_id: p.authorId,
      capacity: p.recruit?.capacity ?? null,
      deadline: p.recruit?.deadline ?? null,
      linked_room_id: p.recruit?.linkedRoomId ?? null,
      created_at: p.createdAt,
    })),
    post_applicants: posts.flatMap((p) => (p.recruit?.applicantIds ?? []).map((staffId) => ({ post_id: p.id, staff_id: staffId }))),
  };
}

/** 외래키 순서대로 적재할 테이블 목록 */
export const SEED_ORDER = ["departments", "staff", "rooms", "room_members", "messages", "mails", "schedules", "posts", "post_applicants"] as const;
