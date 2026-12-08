"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Bell, Bot, CalendarDays, FileText, LogOut, Mail, MessageCircle, RotateCcw, Settings, Users, UsersRound } from "lucide-react";
import { useApp, getLastRead } from "@/lib/store";
import { useMe } from "@/lib/hooks";
import { canSee } from "@/lib/visibility";
import { cn } from "@/lib/utils";
import { Avatar } from "./ui";
import { PresenceDot } from "./presence";
import { StatusMenu } from "./StatusMenu";
import { NotificationsPanel } from "./Notifications";
import { askConfirm } from "@/components/ConfirmHost";

const NAV = [
  { href: "/chats", label: "채팅", icon: MessageCircle },
  { href: "/mail", label: "메일", icon: Mail },
  { href: "/directory", label: "교직원", icon: Users },
  { href: "/community", label: "커뮤니티", icon: UsersRound },
  { href: "/assistant", label: "AI 비서", icon: Bot },
  { href: "/schedule", label: "일정", icon: CalendarDays },
  { href: "/handover", label: "인수인계", icon: FileText },
];

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const me = useMe();
  const { rooms, messages, lastRead, logout, resetDemo, backend, notifications } = useApp();
  const [popup, setPopup] = useState<null | "status" | "alerts">(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!popup) return;
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setPopup(null);
    };
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [popup]);

  const unread = me
    ? rooms
        .filter((r) => r.memberIds.includes(me.id))
        .reduce((n, r) => {
          const since = getLastRead(lastRead, r.id);
          return n + messages.filter((m) => m.roomId === r.id && m.senderId !== me.id && m.createdAt > since && canSee(m, r, me.id)).length;
        }, 0)
    : 0;
  const unreadAlerts = notifications.filter((n) => n.toId === me?.id && !n.read).length;

  return (
    <nav className="relative flex w-[76px] shrink-0 flex-col items-center gap-0.5 bg-brand-900 py-4 text-brand-100" ref={ref}>
      <Link href="/chats" className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-white text-[11px] leading-none font-black tracking-tight text-brand-900" title="DSU Talk AI">
        DSU
        <br />
        Talk
      </Link>

      {NAV.map(({ href, label, icon: Icon }) => {
        const active = pathname.startsWith(href);
        return (
          <Link key={href} href={href} className={cn("relative flex w-16 flex-col items-center gap-1 rounded-xl py-1.5 text-[11px] transition", active ? "bg-white/15 text-white" : "hover:bg-white/10 hover:text-white")}>
            <Icon size={20} strokeWidth={active ? 2.3 : 1.8} />
            {label}
            {href === "/chats" && unread > 0 && <span className="absolute top-0.5 right-2 min-w-[18px] rounded-full bg-rose-500 px-1 text-center text-[10px] leading-[18px] font-bold text-white">{unread > 99 ? "99+" : unread}</span>}
          </Link>
        );
      })}

      <div className="mt-auto flex flex-col items-center gap-1.5">
        <button onClick={() => setPopup(popup === "alerts" ? null : "alerts")} className="relative rounded-lg p-2 hover:bg-white/10" title="알림">
          <Bell size={17} />
          {unreadAlerts > 0 && <span className="absolute top-1 right-1 h-2 w-2 rounded-full bg-rose-500" />}
        </button>
        <Link href="/settings" className={cn("rounded-lg p-2 hover:bg-white/10", pathname.startsWith("/settings") && "bg-white/15 text-white")} title="알림 설정">
          <Settings size={17} />
        </Link>
        {backend === "mock" && (
          <button
            onClick={async () => {
              if (await askConfirm({ title: "가상 데이터를 처음 상태로 되돌릴까요?", body: "보낸 메시지·등록한 일정이 모두 지워집니다.", confirmLabel: "초기화", danger: true })) resetDemo();
            }}
            className="rounded-lg p-2 hover:bg-white/10"
            title="데모 데이터 초기화"
          >
            <RotateCcw size={17} />
          </button>
        )}
        <button
          onClick={async () => {
            await logout();
            router.push("/login");
          }}
          className="rounded-lg p-2 hover:bg-white/10"
          title="다른 교직원으로 로그인"
        >
          <LogOut size={17} />
        </button>
        {me && (
          <button onClick={() => setPopup(popup === "status" ? null : "status")} className="relative rounded-2xl ring-2 ring-white/30" title="내 상태 설정">
            <Avatar staff={me} size={36} />
            <PresenceDot staffId={me.id} ring="ring-brand-900" />
          </button>
        )}
      </div>

      {popup === "status" && <StatusMenu onClose={() => setPopup(null)} />}
      {popup === "alerts" && <NotificationsPanel onClose={() => setPopup(null)} />}
    </nav>
  );
}
