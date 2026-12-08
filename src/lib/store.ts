"use client";

/**
 * 앱 전체 상태 저장소 (zustand)
 *
 * 두 가지 모드로 동작합니다.
 *  - 프로토타입 모드 (.env.local 없음): 가상 데이터를 브라우저(localStorage)에 저장
 *  - Supabase 모드  (.env.local 있음): DB에서 불러오고, 실시간으로 새 메시지·알림을 받음
 *
 * 화면 컴포넌트는 모드와 상관없이 같은 action을 호출합니다.
 */

import { create } from "zustand";
import { createJSONStorage, persist, type StateStorage } from "zustand/middleware";
import * as seed from "@/data/mock";
import type { AiAnswer, AppNotification, HandoverNote, Message, MyStatus, NotificationSettings, Post, Room, RoomPin, RoomSummary, Schedule, SharedMailCard } from "@/types";
import { uid } from "@/lib/utils";
import { officialSchedulesSync } from "@/lib/integrations/haksa";
import { setMailboxCache } from "@/lib/integrations/mail";
import { authFetch } from "@/lib/integrations/mailApi";
import { isSupabaseEnabled } from "@/lib/supabase/client";
import * as api from "@/lib/supabase/api";
import { DEFAULT_SETTINGS, decideNotification, roomAlertsOn } from "@/lib/notify";
import { DEMO_PRESENCE, type PresenceInfo } from "@/lib/presence";
import { findAbsence, periodLabel } from "@/lib/absence";
import { getStaff, roomTitle } from "@/lib/directory";
import { playNotificationSound } from "@/lib/sound";

const SEED_LAST_READ = "2026-11-19T15:00:00+09:00";

interface SendInput {
  roomId: string;
  content: string;
  mentionIds: string[];
  isPrivate: boolean;
  file?: { name: string; size: number };
  important?: boolean;
  importantReason?: string;
  mailCard?: SharedMailCard;
}

export interface Toast {
  id: string;
  title: string;
  body: string;
  link?: string;
  important?: boolean;
  reason?: string;
}

interface AppState {
  backend: "mock" | "supabase";
  currentUserId: string | null;
  loaded: boolean;
  error: string | null;
  rooms: Room[];
  messages: Message[];
  schedules: Schedule[]; // 대화추출(미확정) 일정
  haksaSchedules: Schedule[]; // 학사행정 연동 어댑터 (저장하지 않음)
  userSchedules: Schedule[]; // 이 앱에서 등록한 휴가·출장
  officialSchedules: Schedule[]; // = 학사행정 + 앱 등록 (공식 일정)
  lastSyncedAt: string | null;
  lastRead: Record<string, string>;
  aiHistory: AiAnswer[];
  summaries: Record<string, RoomSummary>; // 방별 마지막 요약 (증분 요약용)
  pins: RoomPin[];
  notifications: AppNotification[];
  toasts: Toast[];
  notifSettings: NotificationSettings;
  roomAlerts: Record<string, boolean>; // 방에서 종 아이콘으로 직접 켜고 끈 값 (없으면 알림 설정의 기본값)
  hiddenMessageIds: string[]; // '나에게서 삭제'한 메시지
  hiddenRooms: Record<string, string>; // 숨긴 1:1 방 → 숨긴 시각 (그 뒤 새 메시지가 오면 다시 보임)
  myStatus: MyStatus;
  presence: Record<string, PresenceInfo>;
  posts: Post[];
  handoverNotes: HandoverNote[];
  highlight: { roomId: string; messageIds: string[]; at: number } | null;

  login: (staffId: string) => void;
  logout: () => Promise<void>;
  bootstrap: () => Promise<() => void>;
  refreshRooms: () => Promise<void>;
  receiveMessage: (m: Message) => void;
  sendMessage: (input: SendInput) => Promise<void>;
  startDm: (otherId: string) => Promise<string>;
  createGroup: (name: string, memberIds: string[]) => Promise<string>;
  createOpenRoom: (input: { name: string; topic: string; description: string }) => Promise<string>;
  joinOpenRoom: (roomId: string) => Promise<void>;
  leaveRoom: (roomId: string, newOwnerId?: string) => Promise<boolean>;
  /** 단체방: 그 방에 초대 / 1:1 방: 새 단체방 생성. 이동할 방 id 반환 (실패 시 undefined) */
  inviteToRoom: (roomId: string, memberIds: string[]) => Promise<string | undefined>;
  markRead: (roomId: string) => void;
  addAiMessages: (msgs: AiAnswer[]) => void;
  clearAiHistory: () => void;
  logAiUsage: (feature: string, tokens: { input: number; output: number }) => void;
  addSchedules: (items: Schedule[]) => Promise<void>;
  registerSchedule: (s: Schedule) => Promise<boolean>;
  cancelSchedule: (id: string) => Promise<void>;
  syncOfficial: () => void;
  saveSummary: (roomId: string, s: RoomSummary) => void;
  pinInfo: (roomId: string, label: string, value: string) => Promise<void>;
  unpin: (id: string) => Promise<void>;
  notify: (n: Omit<AppNotification, "id" | "createdAt" | "read">) => Promise<void>;
  markNotificationsRead: () => void;
  pushToast: (t: Omit<Toast, "id">) => void;
  dismissToast: (id: string) => void;
  setNotifSettings: (patch: Partial<NotificationSettings>) => void;
  toggleRoomAlert: (roomId: string) => void;
  renameRoom: (roomId: string, name: string) => Promise<boolean>;
  /** 1:1 방 숨기기 (목록에서만 감춤) / 다시 보이기 */
  hideRoom: (roomId: string, hide: boolean) => Promise<void>;
  /** 메시지 수정·삭제가 실시간으로 들어왔을 때 */
  replaceMessage: (m: Message) => void;
  /** me: 내 화면에서만 숨김 / all: 모두에게서 삭제 (내가 보낸 메시지, 24시간 이내) */
  deleteMessage: (messageId: string, scope: "me" | "all") => Promise<boolean>;
  /** 결재중인 출장을 결재완료 신청서 내용으로 갱신 → 승인 */
  approveTrip: (id: string, patch: Pick<Schedule, "start" | "end" | "location" | "purpose" | "docNo" | "fileName" | "title">) => Promise<boolean>;
  setMyStatus: (s: MyStatus) => void;
  setPresence: (map: Record<string, PresenceInfo>) => void;
  createPost: (p: Omit<Post, "id" | "createdAt" | "authorId">) => Promise<string>;
  applyPost: (postId: string) => Promise<string | undefined>;
  updatePost: (postId: string, patch: { title: string; body: string; capacity?: number; deadline?: string }) => Promise<boolean>;
  deletePost: (postId: string) => Promise<boolean>;
  saveHandover: (n: HandoverNote) => Promise<string>;
  deleteHandover: (id: string) => Promise<void>;
  setHighlight: (roomId: string, messageIds: string[]) => void;
  resetDemo: () => void;
  setError: (msg: string | null) => void;
}

const SUPA = isSupabaseEnabled;

/** 탭 저장소(sessionStorage) 우선, 없으면 브라우저 저장소(localStorage)의 마지막 설정 — 쓰기는 둘 다 */
const tabFirstStorage: StateStorage = {
  getItem: (name) => {
    try {
      return sessionStorage.getItem(name) ?? localStorage.getItem(name);
    } catch {
      return null;
    }
  },
  setItem: (name, value) => {
    try {
      sessionStorage.setItem(name, value);
      localStorage.setItem(name, value);
    } catch {
      /* 저장 불가 환경(시크릿 등)은 무시 */
    }
  },
  removeItem: (name) => {
    try {
      sessionStorage.removeItem(name);
      localStorage.removeItem(name);
    } catch {
      /* 무시 */
    }
  },
};

const initialData = () => ({
  rooms: SUPA ? [] : seed.rooms,
  messages: SUPA ? [] : seed.messages,
  schedules: SUPA ? [] : seed.conversationSchedules,
  userSchedules: [] as Schedule[],
  lastRead: {} as Record<string, string>,
  aiHistory: [] as AiAnswer[],
  summaries: {} as Record<string, RoomSummary>,
  pins: [] as RoomPin[],
  notifications: [] as AppNotification[],
  hiddenMessageIds: [] as string[],
  hiddenRooms: {} as Record<string, string>,
  posts: SUPA ? [] : seed.posts,
  handoverNotes: [] as HandoverNote[],
});

const errMsg = (e: unknown) => (e instanceof Error ? e.message : typeof e === "object" && e && "message" in e ? String((e as { message: unknown }).message) : String(e));

const appendUnique = (list: Message[], m: Message) => (list.some((x) => x.id === m.id) ? list : [...list, m].sort((a, b) => a.createdAt.localeCompare(b.createdAt)));

const official = (haksa: Schedule[], user: Schedule[]) => [...haksa, ...user];

/** '모두에게서 삭제'된 메시지: 내용·첨부·메일카드를 비우고 삭제 시각만 남김 */
const deletedCopy = (m: Message, at: string): Message => ({ ...m, content: "", file: undefined, mailCard: undefined, mentionIds: [], important: undefined, importantReason: undefined, deletedAt: at });

/** 브라우저 알림 (탭이 열려 있을 때) */
function browserNotify(title: string, body: string, link?: string) {
  if (typeof window === "undefined" || !("Notification" in window) || Notification.permission !== "granted") return;
  try {
    const n = new Notification(title, { body, tag: link });
    n.onclick = () => {
      window.focus();
      if (link) window.location.href = link;
    };
  } catch {
    /* 일부 브라우저는 페이지에서 직접 생성 불가 → 화면 안 알림만 표시 */
  }
}

export const useApp = create<AppState>()(
  persist(
    (set, get) => ({
      backend: SUPA ? "supabase" : "mock",
      currentUserId: null,
      loaded: !SUPA,
      error: null,
      ...initialData(),
      haksaSchedules: officialSchedulesSync(),
      officialSchedules: officialSchedulesSync(),
      lastSyncedAt: new Date().toISOString(),
      toasts: [],
      notifSettings: DEFAULT_SETTINGS,
      roomAlerts: {},
      myStatus: { mode: "auto" },
      presence: SUPA ? {} : DEMO_PRESENCE,
      highlight: null,

      setError: (error) => set({ error }),

      // 다른 사람으로 로그인하면 이전 사람의 AI 대화·요약(귓속말이 섞였을 수 있음)을 지움
      login: (staffId) => set((s) => (s.currentUserId === staffId ? { currentUserId: staffId } : { currentUserId: staffId, aiHistory: [], summaries: {}, myStatus: { mode: "auto" } })),

      logout: async () => {
        if (SUPA) {
          await api.signOut().catch(() => {});
          setMailboxCache(null);
          set({ ...initialData(), loaded: false });
        }
        set({ currentUserId: null, aiHistory: [], myStatus: { mode: "auto" }, toasts: [] });
      },

      bootstrap: async () => {
        if (!SUPA) return () => {};
        try {
          const me = await api.currentStaffId();
          if (!me || me !== get().currentUserId) {
            set({ currentUserId: null });
            return () => {};
          }
          const [{ rooms, lastRead, hiddenRooms }, messages, mails, schedules, userSchedules, notifications, pins, posts, handoverNotes, hiddenMessageIds] = await Promise.all([
            api.loadRooms(me),
            api.loadMessages(),
            api.loadMailbox(),
            api.loadConversationSchedules(),
            api.loadUserSchedules(),
            api.loadNotifications().catch(() => []),
            api.loadPins().catch(() => []),
            api.loadPosts().catch(() => []),
            api.loadHandoverNotes().catch(() => []),
            api.loadHiddenMessageIds().catch(() => []),
          ]);
          setMailboxCache(mails);
          set((s) => ({ rooms, lastRead, hiddenRooms, hiddenMessageIds, messages, schedules, userSchedules, officialSchedules: official(s.haksaSchedules, userSchedules), notifications, pins, posts, handoverNotes, loaded: true, error: null }));
          return api.subscribe({
            onMessage: (m) => get().receiveMessage(m),
            onMessageUpdated: (m) => get().replaceMessage(m),
            onRoomsChanged: () => void get().refreshRooms(),
            onNotification: (n) => {
              set((s) => ({ notifications: [n, ...s.notifications.filter((x) => x.id !== n.id)] }));
              if (!n.held) {
                get().pushToast({ title: n.title, body: n.body, link: n.link });
                if (get().notifSettings.sound !== false) playNotificationSound();
              }
            },
            onBoardChanged: () => void api.loadPosts().then((posts) => set({ posts })),
            onPinsChanged: () => void api.loadPins().then((pins) => set({ pins })),
            onHandoverChanged: () => void api.loadHandoverNotes().then((handoverNotes) => set({ handoverNotes })),
            onSchedulesChanged: () =>
              void Promise.all([api.loadUserSchedules(), api.loadConversationSchedules()]).then(([userSchedules, schedules]) =>
                set((s) => ({ userSchedules, schedules, officialSchedules: official(s.haksaSchedules, userSchedules) })),
              ),
          });
        } catch (e) {
          set({ error: `데이터를 불러오지 못했습니다: ${errMsg(e)}`, loaded: true });
          return () => {};
        }
      },

      refreshRooms: async () => {
        const me = get().currentUserId;
        if (!SUPA || !me) return;
        const before = new Set(get().rooms.filter((r) => r.memberIds.includes(me)).map((r) => r.id));
        const { rooms, lastRead, hiddenRooms } = await api.loadRooms(me);
        const joined = rooms.filter((r) => r.memberIds.includes(me) && !before.has(r.id)).map((r) => r.id);
        const extra = joined.length ? await api.loadMessages(joined) : [];
        set((s) => ({
          rooms,
          hiddenRooms,
          lastRead: { ...lastRead, ...Object.fromEntries(Object.entries(s.lastRead).filter(([k, v]) => !lastRead[k] || v > lastRead[k])) },
          messages: extra.reduce(appendUnique, s.messages),
        }));
      },

      /** 실시간으로 받은 메시지 → 알림 규칙에 따라 표시 / 휴가 중이면 모아 두기 */
      receiveMessage: (m) => {
        const before = get().messages.some((x) => x.id === m.id);
        set((s) => ({ messages: appendUnique(s.messages, m) }));
        const me = get().currentUserId;
        const room = get().rooms.find((r) => r.id === m.roomId);
        if (before || !me || !room || m.senderId === me) return;
        const st = get();
        const sender = getStaff(m.senderId);
        const d = decideNotification({
          msg: m,
          room,
          me,
          myDeptId: getStaff(me)?.departmentId,
          senderDeptId: sender?.departmentId,
          settings: st.notifSettings,
          status: st.myStatus,
          muted: !roomAlertsOn(room, st.roomAlerts, st.notifSettings),
          onLeave: !!findAbsence(st.officialSchedules, me),
        });
        const title = `${sender?.name ?? ""}${room.type === "dm" ? "" : ` · ${roomTitle(room, me)}`}`;
        const body = m.mailCard ? `메일 공유: ${m.mailCard.subject}` : m.file ? `파일: ${m.file.name}` : m.content;
        const link = `/chats/${room.id}`;
        if (d.held) {
          set((s) => ({ notifications: [{ id: uid("n"), toId: me, kind: "message", title, body, link, createdAt: new Date().toISOString(), read: false, held: true }, ...s.notifications] }));
        } else if (d.show) {
          get().pushToast({ title, body, link, important: m.important, reason: m.importantReason });
          if (st.notifSettings.sound !== false) playNotificationSound(m.important ? "important" : "normal");
          if (st.notifSettings.browser) browserNotify(m.important ? `[중요] ${title}` : title, m.importantReason ? `사유: ${m.importantReason}\n${body}` : body, link);
        }
      },

      sendMessage: async ({ roomId, content, mentionIds, isPrivate, file, important, importantReason, mailCard }) => {
        const me = get().currentUserId;
        if (!me) return;
        const priv = isPrivate && mentionIds.length > 0;
        if (SUPA) {
          try {
            const m = await api.insertMessage({ roomId, senderId: me, content, mentionIds, isPrivate: priv, recipientIds: priv ? mentionIds : [], file, important, importantReason, mailCard });
            set((s) => ({ messages: appendUnique(s.messages, m), lastRead: { ...s.lastRead, [roomId]: m.createdAt } }));
            api.markRead(roomId, me, m.createdAt).catch(() => {});
          } catch (e) {
            set({ error: `메시지를 보내지 못했습니다: ${errMsg(e)}` });
          }
          return;
        }
        const msg: Message = { id: uid("m"), roomId, senderId: me, content, createdAt: new Date().toISOString(), mentionIds, isPrivate: priv, recipientIds: priv ? mentionIds : [], file, important, importantReason, mailCard };
        set((s) => ({ messages: [...s.messages, msg], lastRead: { ...s.lastRead, [roomId]: msg.createdAt } }));
      },

      startDm: async (otherId) => {
        const me = get().currentUserId!;
        const existing = get().rooms.find((r) => r.type === "dm" && r.memberIds.includes(me) && r.memberIds.includes(otherId) && r.memberIds.length === 2);
        if (existing) {
          // 숨겨 둔 1:1 방을 다시 열면 목록에 돌아옴
          if (get().hiddenRooms[existing.id]) await get().hideRoom(existing.id, false);
          return existing.id;
        }
        if (SUPA) {
          const id = await api.getOrCreateDm(otherId);
          await get().refreshRooms();
          return id;
        }
        const room: Room = { id: uid("r"), type: "dm", memberIds: [me, otherId], createdAt: new Date().toISOString() };
        set((s) => ({ rooms: [...s.rooms, room] }));
        return room.id;
      },

      createGroup: async (name, memberIds) => {
        const me = get().currentUserId!;
        if (SUPA) {
          const id = await api.createGroupRoom(name, memberIds);
          await get().refreshRooms();
          return id;
        }
        const room: Room = { id: uid("r"), type: "group", name, memberIds: Array.from(new Set([me, ...memberIds])), createdAt: new Date().toISOString() };
        set((s) => ({ rooms: [...s.rooms, room] }));
        return room.id;
      },

      createOpenRoom: async ({ name, topic, description }) => {
        const me = get().currentUserId!;
        if (SUPA) {
          const id = await api.createOpenRoom(name, topic, description);
          await get().refreshRooms();
          return id;
        }
        const now = new Date().toISOString();
        const room: Room = { id: uid("o"), type: "open", name, topic, description, memberIds: [me], ownerId: me, createdAt: now };
        const welcome: Message = { id: uid("m"), roomId: room.id, senderId: me, content: `'${name}' 오픈채팅방이 개설되었습니다.`, createdAt: now, mentionIds: [], isPrivate: false, recipientIds: [], system: true };
        set((s) => ({ rooms: [...s.rooms, room], messages: [...s.messages, welcome] }));
        return room.id;
      },

      joinOpenRoom: async (roomId) => {
        const me = get().currentUserId!;
        if (get().rooms.find((r) => r.id === roomId)?.memberIds.includes(me)) return;
        if (SUPA) {
          try {
            await api.joinOpenRoom(roomId, me);
            await api.insertMessage({ roomId, senderId: me, content: "입장했습니다.", mentionIds: [], isPrivate: false, recipientIds: [], system: true });
            await get().refreshRooms();
          } catch (e) {
            set({ error: `참여하지 못했습니다: ${errMsg(e)}` });
          }
          return;
        }
        const now = new Date().toISOString();
        set((s) => ({
          rooms: s.rooms.map((r) => (r.id === roomId && !r.memberIds.includes(me) ? { ...r, memberIds: [...r.memberIds, me] } : r)),
          messages: [...s.messages, { id: uid("m"), roomId, senderId: me, content: "입장했습니다.", createdAt: now, mentionIds: [], isPrivate: false, recipientIds: [], system: true }],
          lastRead: { ...s.lastRead, [roomId]: now },
        }));
      },

      leaveRoom: async (roomId, newOwnerId) => {
        const me = get().currentUserId!;
        const room = get().rooms.find((r) => r.id === roomId);
        if (!room) return false;
        const isOwner = room.type === "open" && room.ownerId === me;
        const closing = isOwner && room.memberIds.every((x) => x === me); // 방장 혼자 → 방 닫힘
        if (isOwner && !closing && (!newOwnerId || newOwnerId === me || !room.memberIds.includes(newOwnerId))) {
          set({ error: "방장을 넘겨받을 참여자를 골라 주세요." });
          return false;
        }
        if (SUPA) {
          try {
            await api.leaveRoom(roomId, isOwner ? newOwnerId : undefined);
          } catch (e) {
            set({ error: `나가지 못했습니다: ${errMsg(e)}` });
            return false;
          }
        }
        if (closing) {
          set((s) => ({
            rooms: s.rooms.filter((r) => r.id !== roomId),
            messages: s.messages.filter((m) => m.roomId !== roomId),
            posts: s.posts.map((p) => (p.recruit?.linkedRoomId === roomId ? { ...p, recruit: { ...p.recruit, linkedRoomId: undefined } } : p)),
          }));
          return true;
        }
        const now = Date.now();
        const sys = (content: string, i: number): Message => ({ id: uid("m"), roomId, senderId: me, content, createdAt: new Date(now + i).toISOString(), mentionIds: [], isPrivate: false, recipientIds: [], system: true });
        const notices = [...(isOwner ? [sys(`${getStaff(newOwnerId!)?.name}님에게 방장을 넘겼습니다.`, 0)] : []), sys("나갔습니다.", 1)];
        set((s) => ({
          rooms: s.rooms.map((r) => (r.id === roomId ? { ...r, memberIds: r.memberIds.filter((x) => x !== me), ownerId: isOwner ? newOwnerId : r.ownerId } : r)),
          // Supabase: 나간 방 메시지는 더 이상 볼 권한이 없으므로 지움 / 프로토타입: 남은 사람에게 보일 안내만 추가
          messages: SUPA ? s.messages.filter((m) => m.roomId !== roomId) : [...s.messages, ...notices],
        }));
        return true;
      },

      inviteToRoom: async (roomId, memberIds) => {
        const me = get().currentUserId!;
        const room = get().rooms.find((r) => r.id === roomId);
        if (!room || !memberIds.length) return undefined;
        // 1:1 방은 그대로 두고, 상대 + 초대한 사람으로 새 단체방을 만듦
        if (room.type === "dm") {
          const ids = Array.from(new Set([...room.memberIds.filter((x) => x !== me), ...memberIds]));
          const name = [me, ...ids].map((id) => getStaff(id)?.name).filter(Boolean).slice(0, 4).join(", ");
          try {
            return await get().createGroup(name, ids);
          } catch (e) {
            set({ error: `단체방을 만들지 못했습니다: ${errMsg(e)}` });
            return undefined;
          }
        }
        const fresh = memberIds.filter((id) => !room.memberIds.includes(id));
        if (!fresh.length) return roomId;
        if (SUPA) {
          try {
            await api.inviteToRoom(roomId, fresh);
            await get().refreshRooms();
          } catch (e) {
            set({ error: `초대하지 못했습니다: ${errMsg(e)}` });
            return undefined;
          }
          return roomId;
        }
        const names = fresh.map((id) => `${getStaff(id)?.name}님`).join(", ");
        const now = new Date().toISOString();
        set((s) => ({
          rooms: s.rooms.map((r) => (r.id === roomId ? { ...r, memberIds: [...r.memberIds, ...fresh] } : r)),
          messages: [...s.messages, { id: uid("m"), roomId, senderId: me, content: `${names}을 초대했습니다.`, createdAt: now, mentionIds: [], isPrivate: false, recipientIds: [], system: true }],
        }));
        return roomId;
      },

      markRead: (roomId) => {
        const me = get().currentUserId;
        const last = get()
          .messages.filter((m) => m.roomId === roomId)
          .at(-1);
        if (!last || !me) return;
        const cur = get().lastRead[roomId];
        if (cur && cur >= last.createdAt) return;
        set((s) => ({ lastRead: { ...s.lastRead, [roomId]: last.createdAt } }));
        if (SUPA) api.markRead(roomId, me, last.createdAt).catch(() => {});
      },

      addAiMessages: (msgs) => {
        set((s) => ({ aiHistory: [...s.aiHistory, ...msgs] }));
        const me = get().currentUserId;
        if (SUPA && me) msgs.filter((m) => m.role === "assistant" && m.tokens && m.tokens.input > 0).forEach((m) => api.logAi(me, m.mailIds ? "mail_search" : "ask", m.tokens!, m.engine).catch(() => {}));
      },
      clearAiHistory: () => set({ aiHistory: [] }),
      logAiUsage: (feature, tokens) => {
        const me = get().currentUserId;
        if (SUPA && me && tokens.input > 0) api.logAi(me, feature, tokens, "claude").catch(() => {});
      },

      addSchedules: async (items) => {
        const keys = new Set(get().schedules.map((x) => `${x.staffId}|${x.start}|${x.title}`));
        const fresh = items.filter((x) => !keys.has(`${x.staffId}|${x.start}|${x.title}`));
        if (SUPA) {
          try {
            await api.insertSchedules(fresh);
            set({ schedules: await api.loadConversationSchedules() });
          } catch (e) {
            set({ error: `일정을 추가하지 못했습니다: ${errMsg(e)}` });
          }
          return;
        }
        set((s) => ({ schedules: [...s.schedules, ...fresh] }));
      },

      /** 휴가 등록·출장 신청서 등록 → 즉시 공식 일정에 반영. 업무대행자를 공개하면 대행자에게 안내 알림 */
      registerSchedule: async (s) => {
        const me = get().currentUserId!;
        const item: Schedule = { ...s, staffId: me, registeredInApp: true };
        try {
          if (SUPA) {
            item.id = await api.insertUserSchedule(item);
            const userSchedules = await api.loadUserSchedules();
            set((st) => ({ userSchedules, officialSchedules: official(st.haksaSchedules, userSchedules) }));
          } else {
            set((st) => {
              const userSchedules = [...st.userSchedules, item];
              return { userSchedules, officialSchedules: official(st.haksaSchedules, userSchedules) };
            });
          }
          if (item.source === "휴가등록" && item.showProxy && item.proxyStaffId) {
            await get().notify({
              toId: item.proxyStaffId,
              kind: "proxy",
              title: "업무대행자 안내",
              body: `${getStaff(me)?.name}님 ${item.leaveKind ?? "휴가"}(${periodLabel(item)}) 기간에 업무대행자로 안내됩니다.`,
              link: "/schedule",
            });
          }
          return true;
        } catch (e) {
          set({ error: `일정을 등록하지 못했습니다: ${errMsg(e)}` });
          return false;
        }
      },

      cancelSchedule: async (id) => {
        try {
          if (SUPA) await api.deleteUserSchedule(id);
          set((st) => {
            const userSchedules = st.userSchedules.filter((x) => x.id !== id);
            return { userSchedules, officialSchedules: official(st.haksaSchedules, userSchedules) };
          });
        } catch (e) {
          set({ error: `일정을 취소하지 못했습니다: ${errMsg(e)}` });
        }
      },

      syncOfficial: () =>
        set((st) => {
          const haksaSchedules = officialSchedulesSync();
          return { haksaSchedules, officialSchedules: official(haksaSchedules, st.userSchedules), lastSyncedAt: new Date().toISOString() };
        }),

      saveSummary: (roomId, s) => set((st) => ({ summaries: { ...st.summaries, [roomId]: s } })),

      pinInfo: async (roomId, label, value) => {
        const me = get().currentUserId!;
        if (get().pins.some((p) => p.roomId === roomId && p.label === label && p.value === value)) return;
        if (SUPA) {
          try {
            await api.insertPin({ roomId, label, value, pinnedBy: me });
            set({ pins: await api.loadPins() });
          } catch (e) {
            set({ error: `고정하지 못했습니다: ${errMsg(e)}` });
          }
          return;
        }
        // 같은 라벨의 예전 고정은 새 값으로 교체
        set((st) => ({ pins: [...st.pins.filter((p) => !(p.roomId === roomId && p.label === label)), { id: uid("pin"), roomId, label, value, pinnedBy: me, pinnedAt: new Date().toISOString() }] }));
      },

      unpin: async (id) => {
        if (SUPA) await api.deletePin(id).catch((e) => set({ error: errMsg(e) }));
        set((st) => ({ pins: st.pins.filter((p) => p.id !== id) }));
      },

      notify: async (n) => {
        if (SUPA) {
          await api.insertNotification(n).catch((e) => set({ error: `알림을 보내지 못했습니다: ${errMsg(e)}` }));
          return;
        }
        set((st) => ({ notifications: [{ ...n, id: uid("n"), createdAt: new Date().toISOString(), read: false }, ...st.notifications] }));
      },

      markNotificationsRead: () => {
        const me = get().currentUserId;
        const ids = get()
          .notifications.filter((n) => n.toId === me && !n.read)
          .map((n) => n.id);
        set((st) => ({ notifications: st.notifications.map((n) => (ids.includes(n.id) ? { ...n, read: true } : n)) }));
        if (SUPA) api.markNotificationsRead(ids).catch(() => {});
      },

      pushToast: (t) => {
        const id = uid("t");
        set((st) => ({ toasts: [...st.toasts.slice(-3), { ...t, id }] }));
        setTimeout(() => get().dismissToast(id), t.important ? 12000 : 6000);
      },
      dismissToast: (id) => set((st) => ({ toasts: st.toasts.filter((t) => t.id !== id) })),

      setNotifSettings: (patch) => set((st) => ({ notifSettings: { ...st.notifSettings, ...patch } })),
      toggleRoomAlert: (roomId) =>
        set((st) => {
          const room = st.rooms.find((r) => r.id === roomId);
          if (!room) return {};
          return { roomAlerts: { ...st.roomAlerts, [roomId]: !roomAlertsOn(room, st.roomAlerts, st.notifSettings) } };
        }),

      hideRoom: async (roomId, hide) => {
        const at = new Date().toISOString();
        const prev = get().hiddenRooms;
        const next = { ...prev };
        if (hide) next[roomId] = at;
        else delete next[roomId];
        set({ hiddenRooms: next });
        if (SUPA) {
          const me = get().currentUserId!;
          await api.setRoomHidden(roomId, me, hide ? at : null).catch((e) => set({ hiddenRooms: prev, error: `숨기지 못했습니다: ${errMsg(e)}` }));
        }
      },

      replaceMessage: (m) => set((s) => ({ messages: s.messages.map((x) => (x.id === m.id ? m : x)) })),

      renameRoom: async (roomId, name) => {
        const me = get().currentUserId!;
        const clean = name.trim().slice(0, 40);
        if (!clean) return false;
        if (SUPA) {
          try {
            await api.renameRoom(roomId, clean);
            await get().refreshRooms();
          } catch (e) {
            set({ error: `이름을 바꾸지 못했습니다: ${errMsg(e)}` });
            return false;
          }
          return true;
        }
        set((s) => ({
          rooms: s.rooms.map((r) => (r.id === roomId ? { ...r, name: clean } : r)),
          messages: [...s.messages, { id: uid("m"), roomId, senderId: me, content: `방 이름을 '${clean}'(으)로 바꿨습니다.`, createdAt: new Date().toISOString(), mentionIds: [], isPrivate: false, recipientIds: [], system: true }],
        }));
        return true;
      },

      deleteMessage: async (messageId, scope) => {
        if (scope === "me") {
          if (SUPA) {
            try {
              await api.hideMessage(messageId, get().currentUserId!);
            } catch (e) {
              set({ error: `삭제하지 못했습니다: ${errMsg(e)}` });
              return false;
            }
          }
          set((s) => ({ hiddenMessageIds: s.hiddenMessageIds.includes(messageId) ? s.hiddenMessageIds : [...s.hiddenMessageIds, messageId] }));
          return true;
        }
        if (SUPA) {
          try {
            await api.deleteMessageForAll(messageId);
          } catch (e) {
            set({ error: `삭제하지 못했습니다: ${errMsg(e)}` });
            return false;
          }
        }
        set((s) => ({ messages: s.messages.map((m) => (m.id === messageId ? deletedCopy(m, new Date().toISOString()) : m)) }));
        return true;
      },

      approveTrip: async (id, patch) => {
        try {
          if (SUPA) {
            await api.approveTrip(id, patch);
            const userSchedules = await api.loadUserSchedules();
            set((st) => ({ userSchedules, officialSchedules: official(st.haksaSchedules, userSchedules) }));
          } else {
            set((st) => {
              const userSchedules = st.userSchedules.map((s) => (s.id === id ? { ...s, ...patch, status: "승인" as const } : s));
              return { userSchedules, officialSchedules: official(st.haksaSchedules, userSchedules) };
            });
          }
          return true;
        } catch (e) {
          set({ error: `갱신하지 못했습니다: ${errMsg(e)}` });
          return false;
        }
      },
      setMyStatus: (myStatus) => set({ myStatus }),
      setPresence: (map) => set({ presence: map }),

      createPost: async (p) => {
        const me = get().currentUserId!;
        const post: Post = { ...p, id: uid("p"), authorId: me, createdAt: new Date().toISOString(), recruit: p.recruit ? { ...p.recruit, applicantIds: [me] } : undefined };
        if (SUPA) {
          try {
            const id = await api.insertPost(post);
            set({ posts: await api.loadPosts() });
            return id;
          } catch (e) {
            set({ error: `글을 올리지 못했습니다: ${errMsg(e)}` });
            return "";
          }
        }
        set((st) => ({ posts: [post, ...st.posts] }));
        return post.id;
      },

      /** 글 수정 (작성자 본인만 — Supabase 모드에선 서버가 로그인 토큰으로 한 번 더 확인) */
      updatePost: async (postId, patch) => {
        const me = get().currentUserId!;
        const post = get().posts.find((p) => p.id === postId);
        if (!post || post.authorId !== me) return false;
        if (SUPA) {
          try {
            const res = await authFetch(`/api/posts/${encodeURIComponent(postId)}`, me, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });
            const json = (await res.json()) as { error?: string };
            if (!res.ok) throw new Error(json.error ?? "수정하지 못했습니다.");
            set({ posts: await api.loadPosts() });
            return true;
          } catch (e) {
            set({ error: `글을 수정하지 못했습니다: ${errMsg(e)}` });
            return false;
          }
        }
        set((st) => ({
          posts: st.posts.map((p) =>
            p.id === postId ? { ...p, title: patch.title, body: patch.body, recruit: p.recruit ? { ...p.recruit, capacity: patch.capacity ?? p.recruit.capacity, deadline: patch.deadline ?? p.recruit.deadline } : undefined } : p,
          ),
        }));
        return true;
      },

      /** 글 삭제 (작성자 본인만). 연결된 오픈채팅방은 그대로 둠 */
      deletePost: async (postId) => {
        const me = get().currentUserId!;
        const post = get().posts.find((p) => p.id === postId);
        if (!post || post.authorId !== me) return false;
        if (SUPA) {
          try {
            await api.deletePost(postId);
            set({ posts: await api.loadPosts() });
            return true;
          } catch (e) {
            set({ error: `글을 삭제하지 못했습니다: ${errMsg(e)}` });
            return false;
          }
        }
        set((st) => ({ posts: st.posts.filter((p) => p.id !== postId) }));
        return true;
      },

      /** 참여 신청 → 연결된 오픈채팅방에 바로 입장. 들어간 방 id 반환 */
      applyPost: async (postId) => {
        const me = get().currentUserId!;
        const post = get().posts.find((p) => p.id === postId);
        if (!post?.recruit) return undefined;
        if (SUPA) {
          try {
            await api.applyPost(postId, me);
            set({ posts: await api.loadPosts() });
          } catch (e) {
            set({ error: `신청하지 못했습니다: ${errMsg(e)}` });
            return undefined;
          }
        } else {
          set((st) => ({ posts: st.posts.map((p) => (p.id === postId && p.recruit && !p.recruit.applicantIds.includes(me) ? { ...p, recruit: { ...p.recruit, applicantIds: [...p.recruit.applicantIds, me] } } : p)) }));
        }
        if (post.recruit.linkedRoomId) {
          await get().joinOpenRoom(post.recruit.linkedRoomId);
          return post.recruit.linkedRoomId;
        }
        return undefined;
      },

      saveHandover: async (n) => {
        const wasShared = get().handoverNotes.find((x) => x.id === n.id)?.status === "shared";
        let id = n.id;
        if (SUPA) {
          try {
            id = await api.upsertHandoverNote(n);
            set({ handoverNotes: await api.loadHandoverNotes() });
          } catch (e) {
            set({ error: `저장하지 못했습니다: ${errMsg(e)}` });
            return "";
          }
        } else {
          set((st) => ({ handoverNotes: [n, ...st.handoverNotes.filter((x) => x.id !== n.id)] }));
        }
        if (n.status === "shared" && !wasShared) {
          await get().notify({ toId: n.toId, kind: "handover", title: "인수인계 노트가 도착했어요", body: `${getStaff(n.fromId)?.name}님이 '${n.title}' 노트를 공유했어요.`, link: "/handover" });
        }
        return id;
      },

      deleteHandover: async (id) => {
        if (SUPA) await api.deleteHandoverNote(id).catch((e) => set({ error: errMsg(e) }));
        set((st) => ({ handoverNotes: st.handoverNotes.filter((x) => x.id !== id) }));
      },

      // 근거 메시지 강조는 6초 뒤 자동으로 사라짐
      setHighlight: (roomId, messageIds) => {
        const at = Date.now();
        set({ highlight: { roomId, messageIds, at } });
        setTimeout(() => {
          if (get().highlight?.at === at) set({ highlight: null });
        }, 6000);
      },

      resetDemo: () => {
        if (!SUPA) set((st) => ({ ...initialData(), officialSchedules: official(st.haksaSchedules, []) }));
      },
    }),
    {
      name: SUPA ? "dsu-talk-ai-supabase" : "dsu-talk-ai-demo",
      // Supabase 모드: 탭마다 따로 저장(이중 로그인). 새 탭은 마지막 설정(알림 등)을 localStorage에서 이어받고,
      // 거기 남은 다른 사람 로그인 정보는 bootstrap이 세션과 대조해 지움
      // 프로토타입 모드도 같은 방식 → 새 창에서 다른 사람으로 로그인해도 기존 창의 로그인이 바뀌지 않음
      storage: createJSONStorage(() => tabFirstStorage),
      version: 4, // v4: 휴가 등록·알림·게시판·인수인계 추가 → 예전 저장 데이터 초기화
      partialize: (state) => {
        // Supabase 모드: 로그인 정보와 이 기기 설정만 저장 (데이터는 매번 DB에서)
        if (SUPA)
          return {
            currentUserId: state.currentUserId,
            aiHistory: state.aiHistory,
            summaries: state.summaries,
            notifSettings: state.notifSettings,
            roomAlerts: state.roomAlerts,
            myStatus: state.myStatus,
          } as Partial<AppState>;
        const rest: Partial<AppState> = { ...state };
        for (const k of ["officialSchedules", "haksaSchedules", "lastSyncedAt", "backend", "loaded", "error", "toasts", "presence", "highlight"] as const) delete rest[k];
        return rest;
      },
      migrate: (persisted, version) => (version < 4 ? { currentUserId: null, ...initialData() } : persisted) as AppState,
      // 저장된 앱 등록 일정을 공식 일정에 다시 합치기
      onRehydrateStorage: () => (state) => {
        if (state) state.officialSchedules = official(state.haksaSchedules, state.userSchedules ?? []);
      },
    },
  ),
);

export function getLastRead(lastRead: Record<string, string>, roomId: string) {
  return lastRead[roomId] ?? SEED_LAST_READ;
}

/** 공식 일정 + 대화추출 일정. 같은 사람·같은 기간에 공식 일정이 있으면 대화추출 일정은 숨김 */
export function mergeSchedules(officialList: Schedule[], conversation: Schedule[]) {
  const overlaps = (a: Schedule, b: Schedule) => a.staffId === b.staffId && a.start <= b.end && b.start <= a.end;
  return [...officialList, ...conversation.filter((c) => !officialList.some((o) => overlaps(o, c)))];
}
