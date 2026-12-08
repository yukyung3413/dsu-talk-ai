"use client";

import { useState } from "react";
import { BellRing, Moon, Palmtree, PlayCircle, ShieldCheck } from "lucide-react";
import { useApp } from "@/lib/store";
import { decideNotification, IMPORTANT_DAILY_LIMIT, roomAlertsOn } from "@/lib/notify";
import { findAbsence } from "@/lib/absence";
import { playNotificationSound } from "@/lib/sound";
import { getStaff } from "@/lib/directory";
import { staff } from "@/data/mock";
import { cn } from "@/lib/utils";
import type { Message, NotificationSettings, Room } from "@/types";

function Toggle({ on, onChange, label, hint }: { on: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <button onClick={() => onChange(!on)} className="flex w-full items-center justify-between gap-4 border-b border-slate-100 py-3 text-left last:border-0">
      <span>
        <span className="text-sm">{label}</span>
        {hint && <span className="block text-xs text-slate-500">{hint}</span>}
      </span>
      <span className={cn("relative h-6 w-10 shrink-0 rounded-full transition", on ? "bg-brand-600" : "bg-slate-300")}>
        <span className={cn("absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all", on ? "left-[18px]" : "left-0.5")} />
      </span>
    </button>
  );
}

const Card = ({ icon: Icon, title, children }: { icon: typeof BellRing; title: string; children: React.ReactNode }) => (
  <section className="rounded-2xl border border-slate-200 px-5 py-4">
    <h2 className="mb-1 flex items-center gap-2 text-[15px] font-semibold">
      <Icon size={17} className="text-brand-600" /> {title}
    </h2>
    {children}
  </section>
);

/** 알림 설정 — 기본값은 꼭 필요한 것만, 나머지는 사용자가 정함 */
export default function SettingsPage() {
  const { notifSettings: s, setNotifSettings, currentUserId, myStatus, officialSchedules, pushToast } = useApp();
  const set = (patch: Partial<NotificationSettings>) => setNotifSettings(patch);
  const [perm, setPerm] = useState<string>(() => (typeof window !== "undefined" && "Notification" in window ? Notification.permission : "unsupported"));
  const [preview, setPreview] = useState("");

  // 다른 사람이 보낸 것처럼 메시지를 가정해 지금 설정으로 알림이 어떻게 되는지 보여줌 (실제 메시지는 만들지 않음)
  const simulate = (kind: "dm" | "important-dept" | "important-other" | "group") => {
    const me = currentUserId!;
    const myDept = getStaff(me)?.departmentId;
    const sameDept = staff.find((x) => x.departmentId === myDept && x.id !== me) ?? staff[0];
    const otherDept = staff.find((x) => x.departmentId !== myDept)!;
    const sender = kind === "important-other" ? otherDept : sameDept;
    const room: Room = { id: "preview", type: kind === "dm" ? "dm" : "group", name: "AI 챌린지 운영 TF", memberIds: [me, sender.id], createdAt: "" };
    const msg: Message = {
      id: "preview",
      roomId: "preview",
      senderId: sender.id,
      content: kind === "dm" ? "내일 회의 자료 확인 부탁드려요." : kind === "group" ? "다음 주 회의는 3층에서 합니다." : "결선 장소 변경 공문 오늘 중 검토 부탁드려요.",
      createdAt: new Date().toISOString(),
      mentionIds: [],
      isPrivate: false,
      recipientIds: [],
      important: kind.startsWith("important"),
      importantReason: kind.startsWith("important") ? "오늘 17시 제출 마감" : undefined,
    };
    const d = decideNotification({ msg, room, me, myDeptId: myDept, senderDeptId: sender.departmentId, settings: s, status: myStatus, muted: !roomAlertsOn(room, {}, s), onLeave: !!findAbsence(officialSchedules, me) });
    if (d.show) pushToast({ title: room.type === "dm" ? sender.name : sender.name, body: msg.content, important: msg.important, reason: msg.importantReason });
    setPreview(`${sender.name}(${getStaff(sender.id) && sender.departmentId === myDept ? "같은 부서" : "다른 부서"})의 ${kind === "dm" ? "1:1 메시지" : kind === "group" ? "단체방 메시지" : "중요 메시지"} → ${d.show ? "알림 표시" : d.held ? "복귀 후 모아서 알림" : `알림 안 함 (${d.why})`}`);
  };

  return (
    <div className="scroll-thin flex-1 overflow-y-auto bg-white">
      <div className="mx-auto max-w-2xl space-y-4 px-6 py-8">
        <div>
          <h1 className="text-xl font-bold">알림 설정</h1>
          <p className="mt-1 text-sm text-slate-500">기본값은 꼭 필요한 알림만 켜져 있어요. 단체방은 방마다 상단 종 아이콘으로 켤 수 있어요.</p>
        </div>

        <Card icon={BellRing} title="알림 받을 메시지">
          <Toggle on={s.dm} onChange={(v) => set({ dm: v })} label="1:1 대화" hint="기본 켬" />
          <Toggle on={s.mention} onChange={(v) => set({ mention: v })} label="나를 멘션·귓속말" hint="단체방이라도 나를 부르면 알림 · 기본 켬" />
          <Toggle on={s.important} onChange={(v) => set({ important: v })} label="중요 표시 메시지" hint={`보낸 사람이 사유를 적어야 하고, 한 방에 하루 ${IMPORTANT_DAILY_LIMIT}번까지만 보낼 수 있어요 · 기본 켬`} />
          <Toggle on={s.group} onChange={(v) => set({ group: v })} label="단체방 모든 메시지" hint="기본 끔 · 방마다 상단 종 아이콘으로 따로 켜고 끌 수 있어요 (방에서 정한 값이 우선)" />
          <Toggle on={s.open} onChange={(v) => set({ open: v })} label="오픈채팅" hint="기본 끔 · 방마다 종 아이콘으로 따로 켤 수 있어요" />
        </Card>

        <Card icon={Moon} title="방해금지">
          <p className="mb-2 text-xs text-slate-500">방해금지 상태(왼쪽 아래 내 프로필에서 설정)이거나 업무시간 외에는 중요 메시지만, 아래 범위에서만 알림이 와요.</p>
          <div className="mb-2 grid grid-cols-3 gap-1.5">
            {(
              [
                ["all", "모두에게서"],
                ["dept", "같은 부서만"],
                ["none", "받지 않기"],
              ] as const
            ).map(([k, label]) => (
              <button key={k} onClick={() => set({ importantFrom: k })} className={cn("rounded-xl border px-3 py-2 text-sm", s.importantFrom === k ? "border-brand-500 bg-brand-50 font-medium text-brand-700" : "border-slate-200 text-slate-600")}>
                {label}
                {k === "dept" && <span className="block text-[10px] font-normal text-slate-400">기본</span>}
              </button>
            ))}
          </div>
          <Toggle on={s.offHours} onChange={(v) => set({ offHours: v })} label="업무시간 외 자동 방해금지" hint={`${s.offHoursStart} ~ ${s.offHoursEnd}`} />
          {s.offHours && (
            <div className="flex items-center gap-2 pb-2 text-sm">
              <input type="time" value={s.offHoursStart} onChange={(e) => set({ offHoursStart: e.target.value })} className="rounded-lg border border-slate-200 px-2 py-1" />~
              <input type="time" value={s.offHoursEnd} onChange={(e) => set({ offHoursEnd: e.target.value })} className="rounded-lg border border-slate-200 px-2 py-1" />
            </div>
          )}
        </Card>

        <Card icon={Palmtree} title="휴가·출장 중">
          <Toggle on={s.autoDndOnLeave} onChange={(v) => set({ autoDndOnLeave: v })} label="휴가·출장 중에는 알림을 모아 두기" hint="중요 메시지도 울리지 않고, 복귀하면 받은 메시지를 한 번에 알려 드려요" />
        </Card>

        <Card icon={ShieldCheck} title="브라우저 알림">
          <Toggle on={s.browser} onChange={(v) => set({ browser: v })} label="브라우저 알림 사용" hint="이 탭이 열려 있을 때 다른 창을 보고 있어도 알림이 떠요" />
          <Toggle on={s.sound !== false} onChange={(v) => set({ sound: v })} label="알림음" hint="알림이 뜰 때 소리를 내요. 중요 메시지는 소리가 조금 더 길어요" />
          <div className="flex gap-1.5 pb-2">
            <button onClick={() => playNotificationSound("normal")} className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-50">
              ▶ 일반 알림음
            </button>
            <button onClick={() => playNotificationSound("important")} className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-50">
              ▶ 중요 알림음
            </button>
          </div>
          <div className="flex items-center justify-between pt-2 text-xs text-slate-500">
            <span>권한: {perm === "granted" ? "허용됨" : perm === "denied" ? "차단됨 (브라우저 주소창의 자물쇠 아이콘에서 바꿀 수 있어요)" : perm === "unsupported" ? "이 브라우저는 지원하지 않아요" : "아직 묻지 않음"}</span>
            {perm === "default" && (
              <button onClick={() => Notification.requestPermission().then(setPerm)} className="rounded-lg bg-brand-600 px-3 py-1.5 font-medium text-white">
                권한 요청
              </button>
            )}
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-slate-400">브라우저를 닫아도 오는 푸시 알림은 서버 설정(웹 푸시)이 필요해 확장 계획으로 남겨 두었어요.</p>
        </Card>

        <Card icon={PlayCircle} title="알림 미리보기 (시연용)">
          <p className="mb-2 text-xs text-slate-500">지금 설정과 내 상태에서 메시지가 오면 어떻게 되는지 확인해요. 실제 메시지는 만들지 않아요.</p>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ["dm", "1:1 메시지"],
                ["group", "단체방 메시지"],
                ["important-dept", "같은 부서의 중요 메시지"],
                ["important-other", "다른 부서의 중요 메시지"],
              ] as const
            ).map(([k, label]) => (
              <button key={k} onClick={() => simulate(k)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs hover:border-brand-300">
                {label}
              </button>
            ))}
          </div>
          {preview && <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700">{preview}</p>}
        </Card>
      </div>
    </div>
  );
}
