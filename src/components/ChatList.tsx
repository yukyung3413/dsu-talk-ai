"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Lock, MessageSquarePlus, Paperclip, Search } from "lucide-react";
import { getLastRead, useApp } from "@/lib/store";
import { getStaff, roomPartner, roomTitle } from "@/lib/directory";
import { findAbsence, periodLabel } from "@/lib/absence";
import { canSee } from "@/lib/visibility";
import { cn, formatListTime } from "@/lib/utils";
import { Avatar, Badge, Button, GroupAvatar, Modal } from "./ui";
import { PresenceDot } from "./presence";
import { StaffChecklist } from "./InviteDialog";
import type { Room } from "@/types";

export function RoomIcon({ room, me, size = 44 }: { room: Room; me: string; size?: number }) {
  const partner = roomPartner(room, me);
  if (partner)
    return (
      <div className="relative shrink-0">
        <Avatar staff={partner} size={size} />
        <PresenceDot staffId={partner.id} />
      </div>
    );
  return <GroupAvatar members={room.memberIds.map(getStaff)} size={size} />;
}

export function ChatList() {
  const { roomId } = useParams<{ roomId?: string }>();
  const { rooms, messages, lastRead, currentUserId, hiddenMessageIds, hiddenRooms, officialSchedules } = useApp();
  const me = currentUserId!;
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "dm" | "group" | "open">("all");
  const [newOpen, setNewOpen] = useState(false);

  const items = useMemo(() => {
    return rooms
      .filter((r) => r.memberIds.includes(me))
      .filter((r) => filter === "all" || r.type === filter)
      .map((r) => {
        const visible = messages.filter((m) => m.roomId === r.id && canSee(m, r, me) && !hiddenMessageIds.includes(m.id));
        const last = visible.at(-1);
        const since = getLastRead(lastRead, r.id);
        const unread = visible.filter((m) => m.senderId !== me && !m.deletedAt && m.createdAt > since).length;
        // 숨긴 1:1 방: 숨긴 뒤에 새 메시지가 없으면 목록에서 뺌
        const hiddenAt = hiddenRooms[r.id];
        const hidden = !!hiddenAt && (!last || last.createdAt <= hiddenAt);
        return { room: r, last, unread, hidden, title: roomTitle(r, me), sortKey: last?.createdAt ?? r.createdAt };
      })
      .filter((x) => !x.hidden || x.room.id === roomId)
      .filter((x) => !q || x.title.includes(q) || x.last?.content.includes(q))
      .sort((a, b) => b.sortKey.localeCompare(a.sortKey));
  }, [rooms, messages, lastRead, me, q, filter, hiddenMessageIds, hiddenRooms, roomId]);

  return (
    <aside className={cn("flex w-full shrink-0 flex-col border-r border-slate-200 bg-white md:w-[320px]", roomId && "hidden md:flex")}>
      <header className="flex items-center justify-between px-5 pt-5 pb-3">
        <h1 className="text-lg font-bold">채팅</h1>
        <button onClick={() => setNewOpen(true)} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100" title="새 채팅 (1:1·단체)">
          <MessageSquarePlus size={20} />
        </button>
      </header>
      <div className="px-4">
        <label className="flex items-center gap-2 rounded-xl bg-slate-100 px-3 py-2">
          <Search size={15} className="text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="채팅방, 메시지 검색" className="flex-1 bg-transparent text-sm outline-none" />
        </label>
        <div className="mt-3 flex gap-1.5">
          {(
            [
              ["all", "전체"],
              ["dm", "개인"],
              ["group", "단체"],
              ["open", "오픈채팅"],
            ] as const
          ).map(([k, label]) => (
            <button key={k} onClick={() => setFilter(k)} className={cn("rounded-full px-3 py-1 text-xs font-medium", filter === k ? "bg-brand-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200")}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <ul className="scroll-thin mt-2 flex-1 overflow-y-auto px-2 pb-4">
        {items.map(({ room, last, unread, title }) => {
          // 오늘 휴가·출장 중인 상대 — 1:1은 상대 상태, 단체방은 부재 인원 수 (메시지 보내기 전에 알 수 있게)
          const partner = roomPartner(room, me);
          const partnerAway = partner ? findAbsence(officialSchedules, partner.id) : undefined;
          const awayCount = !partner && room.type === "group" ? room.memberIds.filter((id) => id !== me && findAbsence(officialSchedules, id)).length : 0;
          const preview = !last ? "대화를 시작해 보세요" : last.deletedAt ? "삭제된 메시지입니다." : last.file ? `📎 ${last.file.name}` : last.system && !last.content.startsWith("'") ? `${getStaff(last.senderId)?.name}님이 ${last.content}` : last.content;
          return (
            <li key={room.id}>
              <Link href={`/chats/${room.id}`} className={cn("flex items-center gap-3 rounded-xl px-3 py-2.5", room.id === roomId ? "bg-brand-50" : "hover:bg-slate-50")}>
                <RoomIcon room={room} me={me} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-sm font-semibold">{title}</span>
                    {room.type !== "dm" && <span className="text-xs text-slate-400">{room.memberIds.length}</span>}
                    {room.type === "open" && <Badge tone="brand">오픈</Badge>}
                    {partnerAway && (
                      <span className={cn("shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-semibold", partnerAway.type === "휴가" ? "bg-rose-100 text-rose-700" : "bg-sky-100 text-sky-700")} title="오늘 부재 중 — 답장이 늦을 수 있어요">
                        {partnerAway.type === "휴가" ? (partnerAway.leaveKind ?? "휴가") : partnerAway.type} · {partnerAway.start === partnerAway.end ? "오늘" : `~${periodLabel(partnerAway).split("~").at(-1)}`}
                      </span>
                    )}
                    {awayCount > 0 && (
                      <span className="shrink-0 rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800" title="오늘 휴가·출장 중인 멤버 수">
                        부재 {awayCount}
                      </span>
                    )}
                    <span className="ml-auto shrink-0 text-[11px] text-slate-400">{last && formatListTime(last.createdAt)}</span>
                  </div>
                  <div className="mt-0.5 flex items-center gap-1">
                    {last?.isPrivate && <Lock size={11} className="shrink-0 text-whisper-600" />}
                    {last?.file && !last.content && <Paperclip size={11} className="shrink-0 text-slate-400" />}
                    <span className="truncate text-[13px] text-slate-500">{preview}</span>
                    {unread > 0 && <span className="ml-auto min-w-[20px] shrink-0 rounded-full bg-rose-500 px-1.5 text-center text-[11px] leading-5 font-bold text-white">{unread}</span>}
                  </div>
                </div>
              </Link>
            </li>
          );
        })}
        {!items.length && <li className="px-4 py-10 text-center text-sm text-slate-400">채팅방이 없습니다.</li>}
      </ul>

      <NewChatDialog open={newOpen} onClose={() => setNewOpen(false)} />
    </aside>
  );
}

/** 새 채팅: 1명 고르면 1:1 대화(이미 있으면 그 방으로), 2명 이상이면 단체 채팅 */
function NewChatDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const { currentUserId, createGroup, startDm } = useApp();
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const isDm = picked.length === 1;

  const close = () => {
    setName("");
    setPicked([]);
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title="새 채팅"
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            취소
          </Button>
          <Button
            disabled={!picked.length || busy}
            onClick={async () => {
              setBusy(true);
              const fallback = picked.map((id) => getStaff(id)?.name).slice(0, 3).join(", ");
              const id = isDm ? await startDm(picked[0]) : await createGroup(name.trim() || fallback, picked);
              setBusy(false);
              close();
              if (id) router.push(`/chats/${id}`);
            }}
          >
            {!picked.length ? "대화할 사람을 골라 주세요" : isDm ? `${getStaff(picked[0])?.name}님과 1:1 채팅` : `${picked.length}명과 단체 채팅 시작`}
          </Button>
        </>
      }
    >
      <p className="mb-2 text-xs text-slate-500">1명을 고르면 1:1 채팅, 2명 이상이면 단체 채팅이 만들어져요.</p>
      {picked.length >= 2 && (
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="채팅방 이름 (선택)" className="mb-3 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-500" />
      )}
      <StaffChecklist key={open ? "open" : "closed"} me={currentUserId!} picked={picked} setPicked={setPicked} />
    </Modal>
  );
}
