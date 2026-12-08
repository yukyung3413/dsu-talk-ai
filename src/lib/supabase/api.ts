"use client";

/**
 * Supabase 데이터 접근 모음
 * 권한 검사는 모두 DB의 RLS가 담당합니다 (supabase/schema.sql).
 * 여기서는 DB 행(snake_case) ↔ 앱 타입(camelCase) 변환과 호출만 합니다.
 */

import type { RealtimeChannel } from "@supabase/supabase-js";
import { staff } from "@/data/mock";
import type { AppNotification, HandoverNote, Mail, Message, Post, Room, RoomPin, Schedule, ScheduleType, SharedMailCard } from "@/types";
import { supabase } from "./client";

const db = () => {
  if (!supabase) throw new Error("Supabase가 설정되지 않았습니다.");
  return supabase;
};

// ── 변환 ────────────────────────────────────────────────────────────────
type MessageRow = {
  id: string;
  room_id: string;
  sender_id: string;
  content: string;
  mention_ids: string[];
  is_private: boolean;
  recipient_ids: string[];
  file_name: string | null;
  file_size: number | null;
  system: boolean;
  important: boolean | null;
  important_reason: string | null;
  mail_card: SharedMailCard | null;
  deleted_at?: string | null;
  created_at: string;
};

export const toMessage = (r: MessageRow): Message => ({
  id: r.id,
  roomId: r.room_id,
  senderId: r.sender_id,
  content: r.content,
  createdAt: r.created_at,
  mentionIds: r.mention_ids ?? [],
  isPrivate: r.is_private,
  recipientIds: r.recipient_ids ?? [],
  file: r.file_name ? { name: r.file_name, size: r.file_size ?? 0 } : undefined,
  system: r.system || undefined,
  important: r.important || undefined,
  importantReason: r.important_reason ?? undefined,
  mailCard: r.mail_card ?? undefined,
  deletedAt: r.deleted_at ?? undefined,
});

type RoomRow = { id: string; type: Room["type"]; name: string | null; description: string | null; topic: string | null; owner_id: string | null; created_at: string };
type MemberRow = { room_id: string; staff_id: string; last_read_at: string; hidden_at?: string | null };

// ── 로그인 ──────────────────────────────────────────────────────────────
/** 교직원번호 → 로그인 이메일 → Supabase Auth 로그인 → 교직원 id 반환 */
export async function signIn(employeeNo: string, password: string): Promise<string> {
  const s = staff.find((x) => x.employeeNo === employeeNo.trim());
  if (!s) throw new Error("교직원번호 또는 비밀번호가 올바르지 않습니다.");
  const { error } = await db().auth.signInWithPassword({ email: s.email, password });
  if (error) throw new Error("교직원번호 또는 비밀번호가 올바르지 않습니다.");
  const me = await currentStaffId();
  if (!me) throw new Error("교직원 정보가 연결되지 않은 계정입니다. seed 스크립트를 다시 실행해 주세요.");
  return me;
}

/** 이 탭만 로그아웃 (기본값 global은 같은 계정의 다른 창·기기까지 모두 로그아웃시킴) */
export async function signOut() {
  await db().auth.signOut({ scope: "local" });
}

/** 저장된 로그인 세션의 교직원 id (없으면 null) */
export async function currentStaffId(): Promise<string | null> {
  const { data: sess } = await db().auth.getSession();
  if (!sess.session) return null;
  const { data, error } = await db().rpc("current_staff_id");
  if (error) throw error;
  return (data as string | null) ?? null;
}

// ── 불러오기 ────────────────────────────────────────────────────────────
export async function loadRooms(me: string) {
  const [roomsRes, membersRes] = await Promise.all([db().from("rooms").select("*"), db().from("room_members").select("*")]);
  if (roomsRes.error) throw roomsRes.error;
  if (membersRes.error) throw membersRes.error;
  const members = membersRes.data as MemberRow[];
  const rooms: Room[] = (roomsRes.data as RoomRow[]).map((r) => ({
    id: r.id,
    type: r.type,
    name: r.name ?? undefined,
    description: r.description ?? undefined,
    topic: r.topic ?? undefined,
    ownerId: r.owner_id ?? undefined,
    createdAt: r.created_at,
    memberIds: members.filter((m) => m.room_id === r.id).map((m) => m.staff_id),
  }));
  const lastRead: Record<string, string> = {};
  const hiddenRooms: Record<string, string> = {};
  members
    .filter((m) => m.staff_id === me)
    .forEach((m) => {
      lastRead[m.room_id] = m.last_read_at;
      if (m.hidden_at) hiddenRooms[m.room_id] = m.hidden_at;
    });
  return { rooms, lastRead, hiddenRooms };
}

/** 내가 볼 수 있는 메시지 전체 (RLS가 귓속말·비참여 방을 걸러 줌) */
export async function loadMessages(roomIds?: string[]): Promise<Message[]> {
  let q = db().from("messages").select("*").order("created_at", { ascending: true }).limit(5000);
  if (roomIds) q = q.in("room_id", roomIds);
  const { data, error } = await q;
  if (error) throw error;
  return (data as MessageRow[]).map(toMessage);
}

/** 본인 메일함 (RLS: 보낸·받은 메일만) */
export async function loadMailbox(): Promise<Mail[]> {
  const { data, error } = await db().from("mails").select("*").order("sent_on", { ascending: false });
  if (error) throw error;
  return (data as { id: string; from_id: string; to_ids: string[]; subject: string; body: string; sent_on: string; attachments: Mail["attachments"] }[]).map((m) => ({
    id: m.id,
    fromId: m.from_id,
    toIds: m.to_ids,
    subject: m.subject,
    body: m.body,
    date: m.sent_on,
    attachments: m.attachments?.length ? m.attachments : undefined,
  }));
}

export async function loadConversationSchedules(): Promise<Schedule[]> {
  const { data, error } = await db().from("schedules").select("*").eq("source", "대화추출");
  if (error) throw error;
  return (data as { id: string; staff_id: string; type: ScheduleType; title: string; start_date: string; end_date: string }[]).map((s) => ({
    id: s.id,
    staffId: s.staff_id,
    type: s.type,
    title: s.title,
    start: s.start_date,
    end: s.end_date,
    source: "대화추출",
  }));
}

// ── 쓰기 ────────────────────────────────────────────────────────────────
export async function insertMessage(input: {
  roomId: string;
  senderId: string;
  content: string;
  mentionIds: string[];
  isPrivate: boolean;
  recipientIds: string[];
  file?: { name: string; size: number };
  system?: boolean;
  important?: boolean;
  importantReason?: string;
  mailCard?: SharedMailCard;
}): Promise<Message> {
  const { data, error } = await db()
    .from("messages")
    .insert({
      room_id: input.roomId,
      sender_id: input.senderId,
      content: input.content,
      mention_ids: input.mentionIds,
      is_private: input.isPrivate,
      recipient_ids: input.recipientIds,
      file_name: input.file?.name ?? null,
      file_size: input.file?.size ?? null,
      system: !!input.system,
      important: !!input.important,
      important_reason: input.importantReason ?? null,
      mail_card: input.mailCard ?? null,
    })
    .select()
    .single();
  if (error) throw error;
  return toMessage(data as MessageRow);
}

export async function getOrCreateDm(otherId: string): Promise<string> {
  const { data, error } = await db().rpc("get_or_create_dm", { p_other_id: otherId });
  if (error) throw error;
  return data as string;
}

export async function createGroupRoom(name: string, memberIds: string[]): Promise<string> {
  const { data, error } = await db().rpc("create_group_room", { p_name: name, p_member_ids: memberIds });
  if (error) throw error;
  return data as string;
}

export async function createOpenRoom(name: string, topic: string, description: string): Promise<string> {
  const { data, error } = await db().rpc("create_open_room", { p_name: name, p_topic: topic, p_description: description });
  if (error) throw error;
  return data as string;
}

export async function joinOpenRoom(roomId: string, me: string) {
  const { error } = await db().from("room_members").insert({ room_id: roomId, staff_id: me });
  if (error && error.code !== "23505") throw error; // 이미 참여 중이면 무시
}

/** 나가기 안내 메시지 + 참여 해제를 DB 함수 하나로 처리 (반쪽 성공 없음) */
/** 오픈채팅 방장은 newOwnerId(그 방 참여자)에게 방장을 넘기고 나감. 혼자 남은 방장이 나가면 방이 닫힘 */
export async function leaveRoom(roomId: string, newOwnerId?: string) {
  const { error } = await db().rpc("leave_room", { p_room_id: roomId, p_new_owner: newOwnerId ?? null });
  if (error) throw error;
}

/** 1:1 방 숨기기 (내 참여 행의 hidden_at만 바꿈 — RLS: 본인 행만) */
export async function setRoomHidden(roomId: string, me: string, at: string | null) {
  const { error } = await db().from("room_members").update({ hidden_at: at }).eq("room_id", roomId).eq("staff_id", me);
  if (error) throw error;
}

export async function renameRoom(roomId: string, name: string) {
  const { error } = await db().rpc("rename_room", { p_room_id: roomId, p_name: name });
  if (error) throw error;
}

/** 나에게서 삭제 (내 화면에서만 숨김) */
export async function hideMessage(messageId: string, me: string) {
  const { error } = await db().from("message_hides").insert({ message_id: messageId, staff_id: me });
  if (error && error.code !== "23505") throw error;
}

export async function loadHiddenMessageIds(): Promise<string[]> {
  const { data, error } = await db().from("message_hides").select("message_id");
  if (error) throw error;
  return (data as { message_id: string }[]).map((r) => r.message_id);
}

/** 모두에게서 삭제 (본인 메시지, 24시간 이내 — DB 함수가 검사) */
export async function deleteMessageForAll(messageId: string) {
  const { error } = await db().rpc("delete_message_for_all", { p_message_id: messageId });
  if (error) throw error;
}

/** 결재중인 출장 → 결재완료 신청서 내용으로 갱신 (본인·앱 등록 출장만 — DB 함수가 검사) */
export async function approveTrip(id: string, p: Pick<Schedule, "start" | "end" | "location" | "purpose" | "docNo" | "fileName" | "title">) {
  const { error } = await db().rpc("approve_trip", {
    p_id: id,
    p_start: p.start,
    p_end: p.end,
    p_location: p.location ?? null,
    p_purpose: p.purpose ?? null,
    p_doc_no: p.docNo ?? null,
    p_file_name: p.fileName ?? null,
    p_title: p.title,
  });
  if (error) throw error;
}

/** 단체방 초대: 참여 추가 + 초대 안내 메시지를 DB 함수 하나로 처리 */
export async function inviteToRoom(roomId: string, memberIds: string[]) {
  const { error } = await db().rpc("invite_to_room", { p_room_id: roomId, p_member_ids: memberIds });
  if (error) throw error;
}

export async function markRead(roomId: string, me: string, at: string) {
  const { error } = await db().from("room_members").update({ last_read_at: at }).eq("room_id", roomId).eq("staff_id", me);
  if (error) throw error;
}

export async function insertSchedules(items: Schedule[]) {
  if (!items.length) return;
  const { error } = await db()
    .from("schedules")
    .insert(items.map((s) => ({ staff_id: s.staffId, type: s.type, title: s.title, start_date: s.start, end_date: s.end, source: "대화추출" })));
  if (error) throw error;
}

/** AI 호출 토큰 기록 (자원 효율성 실측용) */
export async function logAi(me: string, feature: string, tokens: { input: number; output: number }, model = "preview-rule-based") {
  await db().from("ai_logs").insert({ staff_id: me, feature, model, input_tokens: tokens.input, output_tokens: tokens.output });
}

// ── 실시간 ──────────────────────────────────────────────────────────────
/**
 * 새 메시지 / 방·참여자 변경 구독
 * RLS가 적용되므로 귓속말은 대상자에게만 전달됩니다.
 */
export function subscribe(handlers: {
  onMessage: (m: Message) => void;
  onMessageUpdated?: (m: Message) => void;
  onRoomsChanged: () => void;
  onNotification?: (n: AppNotification) => void;
  onBoardChanged?: () => void;
  onPinsChanged?: () => void;
  onHandoverChanged?: () => void;
  onSchedulesChanged?: () => void;
}): () => void {
  // 구독마다 채널 이름을 다르게: 같은 이름이면 supabase-js가 이미 구독된 채널을 돌려줘서
  // 화면이 빠르게 다시 그려질 때(로그인 직후 등) "cannot add postgres_changes callbacks after subscribe()" 오류가 남
  const topic = `dsu-talk:${typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2)}`;
  const channel: RealtimeChannel = db()
    .channel(topic)
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, (p) => handlers.onMessage(toMessage(p.new as MessageRow)))
    .on("postgres_changes", { event: "*", schema: "public", table: "room_members" }, () => handlers.onRoomsChanged())
    .on("postgres_changes", { event: "UPDATE", schema: "public", table: "messages" }, (p) => handlers.onMessageUpdated?.(toMessage(p.new as MessageRow)))
    .on("postgres_changes", { event: "*", schema: "public", table: "rooms" }, () => handlers.onRoomsChanged())
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications" }, (p) => handlers.onNotification?.(toNotification(p.new as NotificationRow)))
    .on("postgres_changes", { event: "*", schema: "public", table: "posts" }, () => handlers.onBoardChanged?.())
    .on("postgres_changes", { event: "*", schema: "public", table: "post_applicants" }, () => handlers.onBoardChanged?.())
    .on("postgres_changes", { event: "*", schema: "public", table: "room_pins" }, () => handlers.onPinsChanged?.())
    .on("postgres_changes", { event: "*", schema: "public", table: "handover_notes" }, () => handlers.onHandoverChanged?.())
    .on("postgres_changes", { event: "*", schema: "public", table: "schedules" }, () => handlers.onSchedulesChanged?.())
    .subscribe();
  return () => {
    db().removeChannel(channel);
  };
}


// ── 앱에서 등록한 휴가·출장 (공식 일정) ─────────────────────────────────
type ScheduleRow = {
  id: string; staff_id: string; type: ScheduleType; title: string; start_date: string; end_date: string; source: Schedule["source"];
  status: Schedule["status"] | null; leave_kind: string | null; days: number | null; proxy_staff_id: string | null; show_proxy: boolean | null;
  location: string | null; purpose: string | null; doc_no: string | null; file_name: string | null;
};

/** 휴가·출장 일정 (사유는 schedule_private 테이블 — RLS로 본인 것만 조회됨) */
export async function loadUserSchedules(): Promise<Schedule[]> {
  const [res, priv] = await Promise.all([
    db().from("schedules").select("*").in("source", ["휴가등록", "출장신청"]),
    db().from("schedule_private").select("schedule_id, reason"),
  ]);
  if (res.error) throw res.error;
  const reasons = new Map(((priv.data ?? []) as { schedule_id: string; reason: string }[]).map((r) => [r.schedule_id, r.reason]));
  return (res.data as ScheduleRow[]).map((r) => ({
    id: r.id, staffId: r.staff_id, type: r.type, title: r.title, start: r.start_date, end: r.end_date, source: r.source,
    status: r.status ?? "승인", leaveKind: r.leave_kind ?? undefined, days: r.days ?? undefined, proxyStaffId: r.proxy_staff_id ?? undefined,
    showProxy: !!r.show_proxy, location: r.location ?? undefined, purpose: r.purpose ?? undefined, docNo: r.doc_no ?? undefined,
    fileName: r.file_name ?? undefined, reason: reasons.get(r.id), registeredInApp: true,
  }));
}

export async function insertUserSchedule(s: Schedule): Promise<string> {
  const { data, error } = await db()
    .from("schedules")
    .insert({
      staff_id: s.staffId, type: s.type, title: s.title, start_date: s.start, end_date: s.end, source: s.source, status: s.status ?? "승인",
      leave_kind: s.leaveKind ?? null, days: s.days ?? null, proxy_staff_id: s.proxyStaffId ?? null, show_proxy: !!s.showProxy,
      location: s.location ?? null, purpose: s.purpose ?? null, doc_no: s.docNo ?? null, file_name: s.fileName ?? null,
    })
    .select("id")
    .single();
  if (error) throw error;
  const id = (data as { id: string }).id;
  if (s.reason) {
    const r = await db().from("schedule_private").insert({ schedule_id: id, reason: s.reason });
    if (r.error) throw r.error;
  }
  return id;
}

export async function deleteUserSchedule(id: string) {
  const { error } = await db().from("schedules").delete().eq("id", id);
  if (error) throw error;
}

// ── 알림 ────────────────────────────────────────────────────────────────
type NotificationRow = { id: string; to_id: string; kind: AppNotification["kind"]; title: string; body: string; link: string | null; created_at: string; read: boolean; held: boolean | null };
const toNotification = (r: NotificationRow): AppNotification => ({ id: r.id, toId: r.to_id, kind: r.kind, title: r.title, body: r.body, link: r.link ?? undefined, createdAt: r.created_at, read: r.read, held: r.held ?? undefined });

export async function loadNotifications(): Promise<AppNotification[]> {
  const { data, error } = await db().from("notifications").select("*").order("created_at", { ascending: false }).limit(100);
  if (error) throw error;
  return (data as NotificationRow[]).map(toNotification);
}

export async function insertNotification(n: Omit<AppNotification, "id" | "createdAt" | "read">) {
  const { error } = await db().from("notifications").insert({ to_id: n.toId, kind: n.kind, title: n.title, body: n.body, link: n.link ?? null, held: !!n.held });
  if (error) throw error;
}

export async function markNotificationsRead(ids: string[]) {
  if (!ids.length) return;
  const { error } = await db().from("notifications").update({ read: true }).in("id", ids);
  if (error) throw error;
}

// ── 방에 고정한 확인된 정보 ─────────────────────────────────────────────
type PinRow = { id: string; room_id: string; label: string; value: string; pinned_by: string; pinned_at: string };
export async function loadPins(): Promise<RoomPin[]> {
  const { data, error } = await db().from("room_pins").select("*").order("pinned_at");
  if (error) throw error;
  return (data as PinRow[]).map((r) => ({ id: r.id, roomId: r.room_id, label: r.label, value: r.value, pinnedBy: r.pinned_by, pinnedAt: r.pinned_at }));
}
export async function insertPin(p: Omit<RoomPin, "id" | "pinnedAt">) {
  const { error } = await db().from("room_pins").insert({ room_id: p.roomId, label: p.label, value: p.value, pinned_by: p.pinnedBy });
  if (error) throw error;
}
export async function deletePin(id: string) {
  const { error } = await db().from("room_pins").delete().eq("id", id);
  if (error) throw error;
}

// ── 게시판 ──────────────────────────────────────────────────────────────
type PostRow = { id: string; category: Post["category"]; title: string; body: string; author_id: string; created_at: string; capacity: number | null; deadline: string | null; linked_room_id: string | null };
export async function loadPosts(): Promise<Post[]> {
  const [p, a] = await Promise.all([db().from("posts").select("*").order("created_at", { ascending: false }), db().from("post_applicants").select("post_id, staff_id")]);
  if (p.error) throw p.error;
  const apps = (a.data ?? []) as { post_id: string; staff_id: string }[];
  return (p.data as PostRow[]).map((r) => ({
    id: r.id, category: r.category, title: r.title, body: r.body, authorId: r.author_id, createdAt: r.created_at,
    recruit: r.capacity ? { capacity: r.capacity, deadline: r.deadline ?? "", linkedRoomId: r.linked_room_id ?? undefined, applicantIds: apps.filter((x) => x.post_id === r.id).map((x) => x.staff_id) } : undefined,
  }));
}
export async function insertPost(post: Omit<Post, "id" | "createdAt">): Promise<string> {
  const { data, error } = await db()
    .from("posts")
    .insert({ category: post.category, title: post.title, body: post.body, author_id: post.authorId, capacity: post.recruit?.capacity ?? null, deadline: post.recruit?.deadline ?? null, linked_room_id: post.recruit?.linkedRoomId ?? null })
    .select("id")
    .single();
  if (error) throw error;
  const id = (data as { id: string }).id;
  if (post.recruit) await db().from("post_applicants").insert({ post_id: id, staff_id: post.authorId });
  return id;
}
/** 삭제: DB 권한상 작성자 본인 글만 지워짐 (신청자 목록은 함께 삭제) */
export async function deletePost(postId: string) {
  const { data, error } = await db().from("posts").delete().eq("id", postId).select("id");
  if (error) throw error;
  if (!data?.length) throw new Error("작성자만 삭제할 수 있어요.");
}
export async function applyPost(postId: string, me: string) {
  const { error } = await db().from("post_applicants").insert({ post_id: postId, staff_id: me });
  if (error && error.code !== "23505") throw error;
}

// ── 인수인계 노트 ───────────────────────────────────────────────────────
type HandoverRow = { id: string; from_id: string; to_id: string; title: string; items: HandoverNote["items"]; status: HandoverNote["status"]; engine: HandoverNote["engine"]; created_at: string; shared_at: string | null };
const toNote = (r: HandoverRow): HandoverNote => ({ id: r.id, fromId: r.from_id, toId: r.to_id, title: r.title, items: r.items, status: r.status, engine: r.engine, createdAt: r.created_at, sharedAt: r.shared_at ?? undefined });

/** RLS: 전임자는 본인이 쓴 노트(초안 포함), 후임자는 공유된 노트만 */
export async function loadHandoverNotes(): Promise<HandoverNote[]> {
  const { data, error } = await db().from("handover_notes").select("*").order("created_at", { ascending: false });
  if (error) throw error;
  return (data as HandoverRow[]).map(toNote);
}
export async function upsertHandoverNote(n: HandoverNote): Promise<string> {
  const row = { from_id: n.fromId, to_id: n.toId, title: n.title, items: n.items, status: n.status, engine: n.engine, shared_at: n.sharedAt ?? null };
  const q = n.id.startsWith("ho_") ? db().from("handover_notes").insert(row) : db().from("handover_notes").update(row).eq("id", n.id);
  const { data, error } = await q.select("id").single();
  if (error) throw error;
  return (data as { id: string }).id;
}
export async function deleteHandoverNote(id: string) {
  const { error } = await db().from("handover_notes").delete().eq("id", id);
  if (error) throw error;
}
