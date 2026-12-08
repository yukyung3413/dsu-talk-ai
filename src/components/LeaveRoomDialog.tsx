"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Crown } from "lucide-react";
import { useApp } from "@/lib/store";
import { getStaff } from "@/lib/directory";
import { cn } from "@/lib/utils";
import type { Room } from "@/types";
import { Avatar, Button, Modal } from "./ui";

/**
 * 방 나가기 확인 (브라우저 confirm()은 일부 환경에서 막혀 있어 화면 안 대화상자로)
 *  - 단체방·오픈채팅 참여자: 확인 후 나가기
 *  - 오픈채팅 방장: 새 방장을 골라야 나갈 수 있음 → "OO님에게 방장을 넘겼습니다" 안내가 남음
 *  - 방장 혼자 남은 방: 나가면 방이 닫힌다는 점을 알리고 확인
 */
export function LeaveRoomDialog({ room, open, onClose }: { room: Room; open: boolean; onClose: () => void }) {
  const router = useRouter();
  const { currentUserId, leaveRoom } = useApp();
  const me = currentUserId!;
  const [nextOwner, setNextOwner] = useState<string>("");
  const [busy, setBusy] = useState(false);

  const isOwner = room.type === "open" && room.ownerId === me;
  const others = room.memberIds.filter((x) => x !== me).map(getStaff).filter((s): s is NonNullable<typeof s> => !!s);
  const closing = isOwner && others.length === 0;
  const where = room.type === "open" ? "오픈채팅방" : "채팅방";

  const close = () => {
    setNextOwner("");
    onClose();
  };

  const leave = async () => {
    setBusy(true);
    const ok = await leaveRoom(room.id, isOwner && !closing ? nextOwner : undefined);
    setBusy(false);
    if (ok) {
      close();
      router.push(room.type === "open" ? "/community" : "/chats");
    }
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title={closing ? "오픈채팅방 닫기" : `${where} 나가기`}
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            취소
          </Button>
          <Button className={closing ? "bg-rose-600 hover:bg-rose-700" : undefined} disabled={busy || (isOwner && !closing && !nextOwner)} onClick={leave}>
            {busy ? "처리 중…" : closing ? "방 닫기" : isOwner ? `${nextOwner ? `${getStaff(nextOwner)?.name}님에게 ` : ""}방장 넘기고 나가기` : "나가기"}
          </Button>
        </>
      }
    >
      {closing ? (
        <p className="text-sm leading-relaxed text-slate-600">
          이 방에 남은 참여자가 없어요. 나가면 <b className="text-rose-600">방과 대화 내용이 모두 삭제</b>되고 되돌릴 수 없어요.
        </p>
      ) : isOwner ? (
        <>
          <p className="mb-3 flex items-start gap-1.5 text-sm leading-relaxed text-slate-600">
            <Crown size={15} className="mt-0.5 shrink-0 text-amber-500" />
            방장은 나가기 전에 방장을 넘겨야 해요. 새 방장은 방 이름을 바꾸고 방을 관리할 수 있어요.
          </p>
          <ul className="scroll-thin max-h-64 space-y-1 overflow-y-auto">
            {others.map((s) => (
              <li key={s.id}>
                <button onClick={() => setNextOwner(s.id)} className={cn("flex w-full items-center gap-2.5 rounded-xl border px-3 py-2 text-left text-sm", nextOwner === s.id ? "border-brand-500 bg-brand-50" : "border-slate-200 hover:bg-slate-50")}>
                  <Avatar staff={s} size={28} />
                  <span className="font-medium">{s.name}</span>
                  <span className="text-xs text-slate-500">{s.position}</span>
                  {nextOwner === s.id && <Crown size={14} className="ml-auto text-amber-500" />}
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="text-sm leading-relaxed text-slate-600">이 {where}에서 나갈까요? 나가면 이 방의 대화를 더 이상 볼 수 없어요.</p>
      )}
    </Modal>
  );
}
