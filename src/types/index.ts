// DSU Talk AI 공통 타입
// Supabase 테이블과 1:1로 맞춰지도록 필드명을 DB 컬럼 기준(camelCase)으로 정의했습니다.

export interface Department {
  id: string;
  name: string;
}

export interface Staff {
  id: string;
  employeeNo: string; // 교직원번호 (로그인 ID)
  name: string;
  departmentId: string;
  position: string; // 직급 (예: 주무관, 팀장, 교수)
  extension: string; // 내선번호
  email: string;
  color: string; // 아바타 배경색
}

export type RoomType = "dm" | "group" | "open";

export interface Room {
  id: string;
  type: RoomType;
  name?: string; // dm은 상대 이름으로 표시하므로 비워 둠
  description?: string; // 오픈채팅 소개
  topic?: string; // 오픈채팅 카테고리 (업무 / 취미 / 신규직원 등)
  memberIds: string[];
  ownerId?: string; // 방장(리더)
  createdAt: string;
}

/** 채팅방에 공유된 메일 카드 (원문은 받은 사람 본인 메일함에 있을 때만 열림) */
export interface SharedMailCard {
  mailId: string;
  subject: string;
  fromName: string;
  date: string;
  summary: string;
}

export interface Message {
  id: string;
  roomId: string;
  senderId: string;
  content: string;
  createdAt: string;
  mentionIds: string[]; // @태그된 사람 (일반 멘션: 알림만 감)
  isPrivate: boolean; // 귓속말 여부
  recipientIds: string[]; // 귓속말 대상 (isPrivate일 때만 사용)
  file?: { name: string; size: number };
  system?: boolean; // "OO님이 입장했습니다" 같은 시스템 메시지
  important?: boolean; // 중요 메시지 (방해금지 중에도 허용 범위 안이면 알림)
  importantReason?: string; // 중요로 보낸 이유 (필수)
  mailCard?: SharedMailCard; // AI 비서로 찾은 메일 공유
  deletedAt?: string; // '모두에게서 삭제'된 시각 (내용은 비워짐)
}

export type ScheduleType = "휴가" | "출장" | "교육" | "외근";

/** 일정 출처: 공식(휴가등록·출장신청) > 대화추출(미확정) */
export type ScheduleSource = "휴가등록" | "출장신청" | "대화추출";
export type ApprovalStatus = "승인" | "결재중";

export interface Schedule {
  id: string;
  staffId: string;
  type: ScheduleType;
  title: string;
  start: string; // YYYY-MM-DD
  end: string; // YYYY-MM-DD
  source: ScheduleSource;
  status?: ApprovalStatus; // 출장신청 결재 상태 (휴가등록은 등록 = 확정)
  leaveKind?: string; // 휴가형태: 연차 / 오전반차 / 오후반차 / 병가 / 공가 ...
  days?: number; // 휴가일수
  proxyStaffId?: string; // 업무대행자 (휴가등록에만 존재)
  showProxy?: boolean; // 부재 안내에 업무대행자 표시 여부 (본인 선택, 기본 false)
  location?: string; // 행선지 / 출장 장소
  purpose?: string; // 출장목적
  reason?: string; // 휴가 사유 — 본인에게만 표시
  docNo?: string; // 원본 문서번호
  fileName?: string; // 첨부한 출장 신청서 파일명
  registeredInApp?: boolean; // 이 앱에서 직접 등록한 일정
}

export interface Mail {
  id: string;
  fromId: string;
  toIds: string[];
  subject: string;
  body: string;
  date: string; // YYYY-MM-DD
  attachments?: { name: string; size: number }[];
  /** 외부 메일(Gmail) — 보낸/받은 사람이 교직원이 아니라서 이름·주소를 따로 가짐 */
  source?: "gmail";
  fromName?: string;
  fromEmail?: string;
  toNames?: string[];
  /** false면 body는 미리보기(snippet)이고, 열 때 원문을 불러옴 */
  bodyLoaded?: boolean;
}

/** MCP 메일 서버가 돌려주는 메일 요약 (본문 제외 → 토큰 절약) */
export interface MailSummary {
  id: string;
  from: string;
  fromEmail: string;
  to: string[];
  subject: string;
  date: string; // YYYY-MM-DD
  snippet: string;
  hasAttachment: boolean;
  sent: boolean;
}

export interface MailDetail extends MailSummary {
  body: string;
  attachments: { name: string; size: number }[];
}

export interface AiSource {
  kind: "메일" | "문서" | "대화" | "일정" | "인수인계";
  title: string;
  date?: string;
  mailId?: string; // 누르면 메일 열기
  messageId?: string; // 누르면 채팅 원문으로 이동
  roomId?: string;
  stale?: boolean; // 오래된 정보 (현재와 다를 수 있음)
}

export interface AiAnswer {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources?: AiSource[];
  tokens?: { input: number; output: number };
  mailIds?: string[]; // 메일 검색 결과 (카드로 표시)
  engine?: "claude" | "rule"; // 실제 AI 답변인지, 규칙 기반 미리보기인지
  createdAt: string;
}

// ── 단체방 요약 (검증 가능한 형태) ─────────────────────────────────────
export type KeyInfoType = "일정" | "장소" | "마감" | "금액" | "기타";

/** 핵심 정보: 틀리면 곤란한 정보는 일반 요약과 분리하고, 근거 메시지를 반드시 연결 */
export interface KeyInfo {
  type: KeyInfoType;
  label: string; // 예: "결선 일정"
  value: string; // 예: "12/17(목) 오후 2시"
  quote: string; // 근거 메시지에서 그대로 인용한 부분
  sourceIds: string[]; // 근거 메시지 id
  status: "확정" | "논의중";
  changedFrom?: string; // 이전 값 (변경된 경우)
  verified?: "확인됨" | "확인 필요"; // 프로그램이 원문과 대조한 결과 (AI 판단 아님)
}

export interface SummaryItem {
  text: string;
  sourceIds: string[];
  owner?: string; // 할 일 담당자
}

export interface RoomSummary {
  keyInfo: KeyInfo[];
  decisions: SummaryItem[];
  todos: SummaryItem[];
  discussions: SummaryItem[];
  messageCount: number;
  newMessageCount: number; // 이번에 새로 요약한 메시지 수 (증분 요약)
  excludedPrivate: number;
  tokens: { input: number; output: number };
  engine: "claude" | "rule";
  lastMessageAt: string;
  createdAt: string;
}

/** 방에 고정된 확인된 정보 */
export interface RoomPin {
  id: string;
  roomId: string;
  label: string;
  value: string;
  pinnedBy: string;
  pinnedAt: string;
}

// ── 알림 · 상태 ────────────────────────────────────────────────────────
export type StatusMode = "auto" | "meeting" | "dnd" | "hidden";

export interface MyStatus {
  mode: StatusMode;
  until?: string; // ISO. 없으면 직접 해제할 때까지
  message?: string;
}

/** 다른 사람에게 보이는 접속 상태 */
export type Presence = "online" | "away" | "meeting" | "dnd" | "offline";

export interface NotificationSettings {
  dm: boolean;
  mention: boolean;
  important: boolean;
  group: boolean;
  open: boolean;
  importantFrom: "all" | "dept" | "none"; // 방해금지 중 중요 알림 허용 범위
  autoDndOnLeave: boolean; // 휴가·출장 중 자동 방해금지
  offHours: boolean; // 업무시간 외 방해금지
  offHoursStart: string; // "18:00"
  offHoursEnd: string; // "09:00"
  browser: boolean; // 브라우저 알림 사용
  sound?: boolean; // 알림음 (예전에 저장된 설정엔 없으므로 없으면 켜짐으로 봄)
}

export interface AppNotification {
  id: string;
  toId: string;
  kind: "message" | "proxy" | "handover" | "important";
  title: string;
  body: string;
  link?: string;
  createdAt: string;
  read: boolean;
  held?: boolean; // 휴가 중이라 모아 둔 알림
}

// ── 게시판 ─────────────────────────────────────────────────────────────
export type PostCategory = "모집" | "질문·노하우" | "나눔" | "공지";

export interface Post {
  id: string;
  category: PostCategory;
  title: string;
  body: string;
  authorId: string;
  createdAt: string;
  recruit?: {
    capacity: number;
    deadline: string; // YYYY-MM-DD
    applicantIds: string[];
    linkedRoomId?: string; // 참여 신청 시 들어갈 오픈채팅방
  };
}

// ── 인수인계 노트 ──────────────────────────────────────────────────────
export interface HandoverItem {
  id: string;
  category: "정기 업무" | "마감·일정" | "담당자" | "절차·양식" | "기타";
  text: string;
  sourceIds: string[]; // 근거 메시지 (전임자 본인만 열람)
  masked?: boolean; // 민감정보를 가린 항목
  sourceDate?: string; // 근거 시점 (오래된 정보 경고용)
}

export interface HandoverNote {
  id: string;
  fromId: string; // 전임자
  toId: string; // 후임자
  title: string;
  items: HandoverItem[];
  status: "draft" | "shared";
  createdAt: string;
  sharedAt?: string;
  engine: "claude" | "rule";
}
