"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Bell, BellOff, Bot, ChevronLeft, EyeOff, LogOut, Pencil, Phone, Pin, Sparkles, UserPlus, Users, X } from "lucide-react";
import { roomAlertsOn } from "@/lib/notify";
import { useApp } from "@/lib/store";
import { deptName, getStaff, roomPartner, roomTitle } from "@/lib/directory";
import { canSee } from "@/lib/visibility";
import { cn, formatDateLabel } from "@/lib/utils";
import { MessageBubble } from "@/components/MessageBubble";
import { MessageInput } from "@/components/MessageInput";
import { TripSuggest } from "@/components/TripSuggest";
import { RoomSidePanel, type SideTab } from "@/components/RoomSidePanel";
import { RoomIcon } from "@/components/ChatList";
import { InviteDialog } from "@/components/InviteDialog";
import { LeaveRoomDialog } from "@/components/LeaveRoomDialog";
import { Badge, Button, Modal } from "@/components/ui";
import { useAbsence } from "@/lib/hooks";
import { absenceShort } from "@/lib/absence";
import { PresenceText } from "@/components/presence";

export default function ChatRoomPage() {
  const { roomId } = useParams<{ roomId: string }>();
  const router = useRouter();
  const { rooms, messages, currentUserId, markRead, joinOpenRoom, pins, unpin, highlight, setHighlight, roomAlerts, notifSettings, toggleRoomAlert, hiddenMessageIds, hideRoom, renameRoom } = useApp();
  const me = currentUserId!;
  const room = rooms.find((r) => r.id === roomId);
  const [panel, setPanel] = useState<null | SideTab>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  // 방 이름 바꾸기 (브라우저 prompt()는 일부 환경에서 막혀 있어 화면 안 대화상자로)
  const [renameOpen, setRenameOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [renaming, setRenaming] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [hideOpen, setHideOpen] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  // 내가 볼 수 있는 메시지만 (귓속말 필터링) — Supabase 모드에선 DB 권한(RLS)이 한 번 더 막음
  // '나에게서 삭제'한 메시지도 뺌
  const visible = useMemo(() => (room ? messages.filter((m) => m.roomId === room.id && canSee(m, room, me) && !hiddenMessageIds.includes(m.id)) : []), [messages, room, me, hiddenMessageIds]);
  // AI 요약·비서에는 삭제된 메시지를 넣지 않음
  const forAi = useMemo(() => visible.filter((m) => !m.deletedAt), [visible]);
  const isMember = !!room?.memberIds.includes(me);
  const partnerAbsence = useAbsence(room ? roomPartner(room, me)?.id : undefined);
  const roomPins = pins.filter((p) => p.roomId === roomId);
  const active = highlight && highlight.roomId === roomId ? highlight : null;

  useEffect(() => {
    if (isMember) markRead(roomId);
    if (!active) bottomRef.current?.scrollIntoView({ block: "end" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible.length, roomId, isMember, markRead, panel]);

  // 요약의 "근거"를 누르면 해당 메시지로 이동해 강조
  useEffect(() => {
    if (!active) return;
    document.getElementById(`msg-${active.messageIds[0]}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [active]);

  if (!room) {
    return <section className="flex flex-1 items-center justify-center text-sm text-slate-400">채팅방을 찾을 수 없습니다.</section>;
  }

  const partner = roomPartner(room, me);
  const title = roomTitle(room, me);
  // 방에서 직접 켜고 끈 값이 우선, 없으면 알림 설정의 기본값 (1:1 켬, 단체·오픈 끔)
  const alertsOn = roomAlertsOn(room, roomAlerts, notifSettings);
  const canRename = isMember && (room.type === "group" || (room.type === "open" && room.ownerId === me));

  return (
    <div className="flex min-w-0 flex-1">
      <section className="flex min-w-0 flex-1 flex-col bg-slate-50">
        {/* 헤더 */}
        <header className="flex items-center gap-2 border-b border-slate-200 bg-white px-4 py-3">
          <Link href="/chats" className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 md:hidden">
            <ChevronLeft size={20} />
          </Link>
          <RoomIcon room={room} me={me} size={38} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <h2 className="truncate font-semibold">{title}</h2>
              {canRename && (
                <button
                  onClick={() => {
                    setNewName(room.name ?? "");
                    setRenameOpen(true);
                  }}
                  className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                  title="방 이름 바꾸기"
                >
                  <Pencil size={14} />
                </button>
              )}
              {room.type !== "dm" && <span className="text-sm text-slate-400">{room.memberIds.length}</span>}
              {room.type === "open" && <Badge tone="brand">오픈채팅 · {room.topic}</Badge>}
              {partnerAbsence && <Badge tone={partnerAbsence.type === "휴가" ? "rose" : "brand"}>{absenceShort(partnerAbsence)}</Badge>}
            </div>
            <p className="flex items-center gap-1.5 truncate text-xs text-slate-500">
              {partner ? (
                <>
                  {partner.position} · {deptName(partner.departmentId)} · ☎ {partner.extension}
                  {!partnerAbsence && <PresenceText staffId={partner.id} />}
                </>
              ) : room.type === "open" ? (
                room.description
              ) : (
                "단체 채팅"
              )}
            </p>
          </div>
          {partner && (
            <a href={`tel:${partner.extension}`} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" title="내선 전화">
              <Phone size={18} />
            </a>
          )}
          {isMember && (
            <button onClick={() => toggleRoomAlert(room.id)} className={cn("rounded-lg p-2 hover:bg-slate-100", alertsOn ? "text-brand-600" : "text-slate-400")} title={alertsOn ? "이 방 알림 켜짐 (누르면 끄기)" : "이 방 알림 꺼짐 (누르면 켜기)"}>
              {alertsOn ? <Bell size={18} /> : <BellOff size={18} />}
            </button>
          )}
          {room.type !== "dm" && isMember && (
            <>
              <Button variant={panel === "summary" ? "primary" : "outline"} onClick={() => setPanel(panel === "summary" ? null : "summary")}>
                <Sparkles size={15} /> AI 요약
              </Button>
              <Button variant={panel === "ai" ? "primary" : "outline"} onClick={() => setPanel(panel === "ai" ? null : "ai")}>
                <Bot size={15} /> AI 비서
              </Button>
              <button onClick={() => setPanel(panel === "members" ? null : "members")} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" title="참여자">
                <Users size={18} />
              </button>
            </>
          )}
          {room.type !== "open" && isMember && (
            <button onClick={() => setInviteOpen(true)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" title={room.type === "dm" ? "대화상대 추가 (새 단체방)" : "대화상대 초대"}>
              <UserPlus size={18} />
            </button>
          )}
          {/* 1:1 방은 나가는 대신 숨김: 목록에서만 사라지고 새 메시지가 오면 다시 나타남 */}
          {room.type === "dm" && isMember && (
            <button onClick={() => setHideOpen(true)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" title="대화 숨기기">
              <EyeOff size={18} />
            </button>
          )}
          {/* 1:1 방은 나가지 않음(상대 메시지를 못 받게 됨). 오픈채팅 방장은 방장을 넘기고 나감 */}
          {isMember && room.type !== "dm" && (
            <button onClick={() => setLeaveOpen(true)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" title={room.type === "open" && room.ownerId === me ? "방장 넘기고 나가기" : "나가기"}>
              <LogOut size={18} />
            </button>
          )}
        </header>
        <InviteDialog room={room} open={inviteOpen} onClose={() => setInviteOpen(false)} />
        <LeaveRoomDialog room={room} open={leaveOpen} onClose={() => setLeaveOpen(false)} />
        <Modal
          open={hideOpen}
          onClose={() => setHideOpen(false)}
          title="대화 숨기기"
          footer={
            <>
              <Button variant="ghost" onClick={() => setHideOpen(false)}>
                취소
              </Button>
              <Button
                onClick={async () => {
                  setHideOpen(false);
                  await hideRoom(room.id, true);
                  router.push("/chats");
                }}
              >
                숨기기
              </Button>
            </>
          }
        >
          <p className="text-sm leading-relaxed text-slate-600">이 대화를 목록에서 숨길까요? 대화 내용은 지워지지 않고, 새 메시지가 오면 다시 나타나요.</p>
        </Modal>
        <Modal
          open={renameOpen}
          onClose={() => setRenameOpen(false)}
          title="채팅방 이름 바꾸기"
          footer={
            <>
              <Button variant="ghost" onClick={() => setRenameOpen(false)}>
                취소
              </Button>
              <Button
                disabled={renaming || !newName.trim() || newName.trim() === room.name}
                onClick={async () => {
                  setRenaming(true);
                  const ok = await renameRoom(room.id, newName);
                  setRenaming(false);
                  if (ok) setRenameOpen(false);
                }}
              >
                {renaming ? "바꾸는 중…" : "바꾸기"}
              </Button>
            </>
          }
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (renaming || !newName.trim() || newName.trim() === room.name) return;
              setRenaming(true);
              const ok = await renameRoom(room.id, newName);
              setRenaming(false);
              if (ok) setRenameOpen(false);
            }}
          >
            <input autoFocus value={newName} maxLength={40} onChange={(e) => setNewName(e.target.value)} placeholder="새 채팅방 이름" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-500" />
            <p className="mt-1.5 text-right text-[11px] text-slate-400">{newName.trim().length}/40 · 참여자 모두에게 변경 안내가 표시돼요</p>
          </form>
        </Modal>

        {/* 사람이 확인하고 고정한 정보 */}
        {roomPins.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 bg-brand-50/70 px-4 py-2 text-[12.5px]">
            <Pin size={13} className="text-brand-600" />
            {roomPins.map((p) => (
              <span key={p.id} className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 ring-1 ring-brand-100">
                <span className="text-slate-500">{p.label}</span> <b>{p.value}</b>
                <span className="text-[10px] text-slate-400">· {getStaff(p.pinnedBy)?.name} 확인</span>
                <button onClick={() => unpin(p.id)} className="text-slate-300 hover:text-slate-500" aria-label="고정 해제">
                  <X size={11} />
                </button>
              </span>
            ))}
          </div>
        )}

        {/* 메시지 목록 */}
        <div className="scroll-thin flex-1 overflow-y-auto px-4 py-4">
          {isMember ? (
            visible.map((m, i) => {
              const prev = visible[i - 1];
              const newDay = !prev || new Date(prev.createdAt).toDateString() !== new Date(m.createdAt).toDateString();
              const showSender = newDay || !prev || prev.senderId !== m.senderId || !!prev.system || new Date(m.createdAt).getTime() - new Date(prev.createdAt).getTime() > 5 * 60_000;
              return (
                <div key={m.id}>
                  {newDay && (
                    <div className="my-4 flex justify-center">
                      <span className="rounded-full bg-slate-200/70 px-3 py-1 text-[11px] text-slate-600">{formatDateLabel(m.createdAt)}</span>
                    </div>
                  )}
                  <MessageBubble message={m} room={room} me={me} showSender={showSender} highlighted={!!active?.messageIds.includes(m.id)} />
                  {/* 내 메시지에 출장·휴가 날짜가 있으면 일정표 추가 제안 (규칙 기반, 토큰 0) */}
                  <TripSuggest message={m} me={me} />
                </div>
              );
            })
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
              <RoomIcon room={room} me={me} size={64} />
              <div>
                <div className="font-semibold">{room.name}</div>
                <p className="mt-1 max-w-sm text-sm text-slate-500">{room.description}</p>
              </div>
              {room.type === "open" ? <Button onClick={() => joinOpenRoom(room.id)}>참여하기</Button> : <p className="text-xs text-slate-400">참여하지 않은 방이에요.</p>}
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {isMember && <MessageInput room={room} />}
      </section>

      {panel && isMember && <RoomSidePanel room={room} messages={forAi}tab={panel} setTab={setPanel} onClose={() => setPanel(null)} onJump={(ids) => setHighlight(room.id, ids)} />}
    </div>
  );
}
