"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useApp } from "@/lib/store";
import { deptName, getStaff, searchStaff } from "@/lib/directory";
import { cn } from "@/lib/utils";
import type { Room } from "@/types";
import { Avatar, Button, Modal } from "./ui";

/** 교직원 여러 명 고르기 (검색 + 선택 칩). 이미 참여 중인 사람은 회색으로 표시하고 고를 수 없음 */
export function StaffChecklist({ me, picked, setPicked, disabledIds = [] }: { me: string; picked: string[]; setPicked: (fn: (p: string[]) => string[]) => void; disabledIds?: string[] }) {
  const [q, setQ] = useState("");
  const list = searchStaff(q, me);
  return (
    <>
      {picked.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-1.5">
          {picked.map((id) => (
            <button key={id} onClick={() => setPicked((p) => p.filter((x) => x !== id))} className="rounded-full bg-brand-50 px-2.5 py-1 text-xs font-medium text-brand-700">
              {getStaff(id)?.name} ✕
            </button>
          ))}
        </div>
      )}
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="이름 또는 부서로 검색" className="mb-2 w-full rounded-xl bg-slate-100 px-3 py-2 text-sm outline-none" />
      <ul className="space-y-0.5">
        {list.map((s) => {
          const already = disabledIds.includes(s.id);
          const on = already || picked.includes(s.id);
          return (
            <li key={s.id}>
              <button
                disabled={already}
                onClick={() => setPicked((p) => (on ? p.filter((x) => x !== s.id) : [...p, s.id]))}
                className={cn("flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left", already ? "cursor-default opacity-50" : "hover:bg-slate-50")}
              >
                <Avatar staff={s} size={32} />
                <div className="flex-1 text-sm">
                  {s.name} <span className="text-xs text-slate-500">{deptName(s.departmentId)}</span>
                  {already && <span className="ml-1 text-[11px] text-slate-400">참여 중</span>}
                </div>
                <span className={cn("h-5 w-5 rounded-full border-2", on ? "border-brand-600 bg-brand-600" : "border-slate-300")} />
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/**
 * 초대하기
 *  - 단체방: 고른 사람을 이 방에 추가 (안내 메시지가 남음, 이전 대화도 볼 수 있음)
 *  - 1:1 방: 1:1 방은 그대로 두고, 상대 + 고른 사람으로 새 단체방을 만들어 이동
 */
export function InviteDialog({ room, open, onClose }: { room: Room; open: boolean; onClose: () => void }) {
  const router = useRouter();
  const { currentUserId, inviteToRoom } = useApp();
  const me = currentUserId!;
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const isDm = room.type === "dm";

  const close = () => {
    setPicked([]);
    onClose();
  };

  const submit = async () => {
    setBusy(true);
    const id = await inviteToRoom(room.id, picked);
    setBusy(false);
    if (!id) return; // 실패: 화면 위쪽 오류 안내로 표시됨
    close();
    if (id !== room.id) router.push(`/chats/${id}`);
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title="대화상대 초대"
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            취소
          </Button>
          <Button disabled={!picked.length || busy} onClick={submit}>
            {busy ? "초대하는 중…" : isDm ? `${picked.length}명 추가해 단체방 만들기` : `${picked.length}명 초대`}
          </Button>
        </>
      }
    >
      <p className="mb-3 rounded-xl bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-500">
        {isDm ? "1:1 대화는 그대로 두고, 고른 사람과 함께하는 새 단체방을 만들어요." : "초대된 사람도 이전 대화를 볼 수 있어요. 귓속말은 여전히 대상자만 봐요."}
      </p>
      <StaffChecklist me={me} picked={picked} setPicked={setPicked} disabledIds={room.memberIds} />
    </Modal>
  );
}
