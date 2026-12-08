"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Crown, Plus, Search, Users } from "lucide-react";
import { getStaff } from "@/lib/directory";
import { useApp } from "@/lib/store";
import { cn, formatListTime } from "@/lib/utils";
import { GroupAvatar, Badge, Button, Modal } from "@/components/ui";
import { Board } from "@/components/Board";

const TOPICS = ["전체", "업무", "신규직원", "취미", "기타"];

/** 교직원 커뮤니티: 게시판(모집·질문·나눔·공지) + 오픈채팅 */
export default function CommunityPage() {
  const [tab, setTab] = useState<"board" | "open">("board");
  return (
    <div className="scroll-thin flex-1 overflow-y-auto bg-white">
      <div className="mx-auto max-w-4xl px-6 py-8">
        <h1 className="text-xl font-bold">교직원 커뮤니티</h1>
        <p className="mt-1 text-sm text-slate-500">모집 글에 참여 신청하면 연결된 오픈채팅방에 바로 들어가요.</p>
        <div className="mt-4 mb-5 flex gap-1 border-b border-slate-200">
          {(
            [
              ["board", "게시판"],
              ["open", "오픈채팅방"],
            ] as const
          ).map(([k, label]) => (
            <button key={k} onClick={() => setTab(k)} className={cn("-mb-px border-b-2 px-4 py-2 text-sm font-medium", tab === k ? "border-brand-600 text-brand-700" : "border-transparent text-slate-500 hover:text-slate-700")}>
              {label}
            </button>
          ))}
        </div>
        {tab === "board" ? <Board /> : <OpenChatTab />}
      </div>
    </div>
  );
}

/** 오픈채팅: 관심사·업무 주제별 방 개설/참여, 방장(리더) 지정 */
function OpenChatTab() {
  const router = useRouter();
  const { rooms, messages, currentUserId, joinOpenRoom } = useApp();
  const me = currentUserId!;
  const [topic, setTopic] = useState("전체");
  const [q, setQ] = useState("");
  const [createOpen, setCreateOpen] = useState(false);

  const list = rooms
    .filter((r) => r.type === "open")
    .filter((r) => topic === "전체" || r.topic === topic)
    .filter((r) => !q || r.name?.includes(q) || r.description?.includes(q))
    .map((r) => ({ room: r, last: messages.filter((m) => m.roomId === r.id && !m.isPrivate).at(-1) }))
    .sort((a, b) => (b.last?.createdAt ?? "").localeCompare(a.last?.createdAt ?? ""));

  return (
    <div>
      <div>
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="text-sm text-slate-500">관심사·업무 주제별로 자유롭게 방을 열고 참여하세요. 방장이 신규 교직원의 질문을 도와줘요.</p>
          </div>
          <Button onClick={() => setCreateOpen(true)}>
            <Plus size={16} /> 방 만들기
          </Button>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-2">
          {TOPICS.map((t) => (
            <button key={t} onClick={() => setTopic(t)} className={cn("rounded-full px-3 py-1.5 text-xs font-medium", topic === t ? "bg-brand-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200")}>
              {t}
            </button>
          ))}
          <label className="ml-auto flex items-center gap-2 rounded-xl bg-slate-100 px-3 py-1.5">
            <Search size={14} className="text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="방 검색" className="w-40 bg-transparent text-sm outline-none" />
          </label>
        </div>

        <ul className="mt-5 grid gap-3 sm:grid-cols-2">
          {list.map(({ room, last }) => {
            const joined = room.memberIds.includes(me);
            const owner = room.ownerId ? getStaff(room.ownerId) : undefined;
            return (
              <li key={room.id} className="flex flex-col rounded-2xl border border-slate-200 p-4 transition hover:border-brand-200 hover:shadow-sm">
                <div className="flex items-start gap-3">
                  <GroupAvatar members={room.memberIds.map(getStaff)} size={46} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate font-semibold">{room.name}</span>
                      <Badge tone="brand">{room.topic}</Badge>
                    </div>
                    <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-slate-500">{room.description}</p>
                  </div>
                </div>
                <div className="mt-3 mb-1 flex items-center gap-3 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <Users size={12} /> {room.memberIds.length}명
                  </span>
                  {owner && (
                    <span className="inline-flex items-center gap-1">
                      <Crown size={12} className="text-amber-500" /> 방장 {owner.name}
                    </span>
                  )}
                  {last && <span className="ml-auto">{formatListTime(last.createdAt)}</span>}
                </div>
                <div className="mt-auto pt-3">
                  {joined ? (
                    <Button variant="outline" className="w-full" onClick={() => router.push(`/chats/${room.id}`)}>
                      입장하기
                    </Button>
                  ) : (
                    <Button
                      className="w-full"
                      onClick={async () => {
                        await joinOpenRoom(room.id);
                        router.push(`/chats/${room.id}`);
                      }}
                    >
                      참여하기
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        {!list.length && <p className="py-16 text-center text-sm text-slate-400">조건에 맞는 방이 없습니다. 직접 만들어 보세요!</p>}
      </div>
      <CreateOpenRoomDialog open={createOpen} onClose={() => setCreateOpen(false)} />
    </div>
  );
}

function CreateOpenRoomDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const createOpenRoom = useApp((s) => s.createOpenRoom);
  const [name, setName] = useState("");
  const [topic, setTopic] = useState("업무");
  const [description, setDescription] = useState("");
  const close = () => {
    setName("");
    setDescription("");
    onClose();
  };
  return (
    <Modal
      open={open}
      onClose={close}
      title="오픈채팅방 만들기"
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            취소
          </Button>
          <Button
            disabled={!name.trim()}
            onClick={async () => {
              const id = await createOpenRoom({ name: name.trim(), topic, description: description.trim() });
              close();
              router.push(`/chats/${id}`);
            }}
          >
            만들기
          </Button>
        </>
      }
    >
      <label className="mb-1 block text-xs font-medium text-slate-500">방 이름</label>
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="예) 엑셀 함수 질문방" className="mb-4 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-500" />
      <label className="mb-1 block text-xs font-medium text-slate-500">주제</label>
      <div className="mb-4 flex flex-wrap gap-1.5">
        {TOPICS.slice(1).map((t) => (
          <button key={t} onClick={() => setTopic(t)} className={cn("rounded-full px-3 py-1 text-xs font-medium", topic === t ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-600")}>
            {t}
          </button>
        ))}
      </div>
      <label className="mb-1 block text-xs font-medium text-slate-500">소개</label>
      <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} placeholder="어떤 이야기를 나누는 방인지 소개해 주세요." className="w-full resize-none rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-500" />
      <p className="mt-3 flex items-center gap-1 text-xs text-slate-400">
        <Crown size={12} className="text-amber-500" /> 방을 만든 사람이 방장이 됩니다.
      </p>
    </Modal>
  );
}
