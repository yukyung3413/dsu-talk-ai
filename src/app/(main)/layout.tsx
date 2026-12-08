"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { Loader2, X } from "lucide-react";
import { Sidebar } from "@/components/Sidebar";
import { Toasts } from "@/components/Notifications";
import { ConfirmHost } from "@/components/ConfirmHost";
import { useApp } from "@/lib/store";
import { useHydrated } from "@/lib/hooks";
import { isStatusActive } from "@/lib/notify";
import { IDLE_MS, startPresence, toPresence } from "@/lib/presence";
import { findAbsence } from "@/lib/absence";

export default function MainLayout({ children }: { children: React.ReactNode }) {
  const hydrated = useHydrated();
  const me = useApp((s) => s.currentUserId);
  const loaded = useApp((s) => s.loaded);
  const error = useApp((s) => s.error);
  const backend = useApp((s) => s.backend);
  const myStatus = useApp((s) => s.myStatus);
  const setError = useApp((s) => s.setError);
  const bootstrap = useApp((s) => s.bootstrap);
  const syncOfficial = useApp((s) => s.syncOfficial);
  const router = useRouter();
  const presenceRef = useRef<ReturnType<typeof startPresence> | null>(null);
  const lastActive = useRef(0);

  useEffect(() => {
    if (hydrated && !me) router.replace("/login");
  }, [hydrated, me, router]);

  // 앱 진입 시 학사행정(휴가등록·출장신청) 일정 연동
  useEffect(() => {
    if (hydrated) syncOfficial();
  }, [hydrated, syncOfficial]);

  // Supabase 모드: 세션 확인 → 데이터 로드 → 실시간 구독
  useEffect(() => {
    if (!hydrated || !me) return;
    let unsubscribe = () => {};
    let cancelled = false;
    bootstrap().then((unsub) => {
      if (cancelled) unsub();
      else unsubscribe = unsub;
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [hydrated, me, bootstrap]);

  // 접속 상태 (Supabase Realtime Presence)
  useEffect(() => {
    if (!hydrated || !me || backend !== "supabase") return;
    const p = startPresence(me, (map) => useApp.getState().setPresence(map));
    presenceRef.current = p;
    p.update(toPresence(useApp.getState().myStatus, true));
    return () => {
      p.stop();
      presenceRef.current = null;
    };
  }, [hydrated, me, backend]);

  // 활동 감지 → 10분 동안 활동이 없으면 자리비움 / 상태 유지시간이 지나면 자동으로 되돌림
  useEffect(() => {
    if (!hydrated || !me) return;
    lastActive.current = Date.now();
    let idle = false;
    const onActive = () => {
      lastActive.current = Date.now();
      if (idle) {
        idle = false;
        presenceRef.current?.update(toPresence(useApp.getState().myStatus, true));
      }
    };
    const tick = setInterval(() => {
      const st = useApp.getState();
      if (st.myStatus.mode !== "auto" && !isStatusActive(st.myStatus)) st.setMyStatus({ mode: "auto", message: st.myStatus.message });
      const nowIdle = Date.now() - lastActive.current > IDLE_MS;
      if (nowIdle !== idle) {
        idle = nowIdle;
        presenceRef.current?.update(toPresence(st.myStatus, !idle));
      }
    }, 30_000);
    window.addEventListener("mousemove", onActive);
    window.addEventListener("keydown", onActive);
    return () => {
      clearInterval(tick);
      window.removeEventListener("mousemove", onActive);
      window.removeEventListener("keydown", onActive);
    };
  }, [hydrated, me]);

  // 내 상태가 바뀌면 다른 사람에게 알림
  useEffect(() => {
    presenceRef.current?.update(toPresence(myStatus, true));
  }, [myStatus]);

  // 휴가에서 복귀하면, 휴가 중 모아 둔 메시지를 한 번에 안내
  useEffect(() => {
    if (!hydrated || !me || !loaded) return;
    const st = useApp.getState();
    if (findAbsence(st.officialSchedules, me)) return;
    const held = st.notifications.filter((n) => n.toId === me && n.held && !n.read);
    if (held.length) st.pushToast({ title: "다시 오신 걸 환영해요", body: `휴가 중 받은 메시지 ${held.length}건이 있어요. 왼쪽 아래 알림함에서 확인하세요.` });
  }, [hydrated, me, loaded]);

  // 오류 알림은 6초 뒤 자동으로 닫힘
  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(null), 6000);
    return () => clearTimeout(t);
  }, [error, setError]);

  if (!hydrated || !me) return null;

  return (
    <div className="flex h-dvh overflow-hidden">
      <Sidebar />
      <main className="flex min-w-0 flex-1">
        {loaded ? (
          children
        ) : (
          <div className="flex flex-1 items-center justify-center gap-2 text-sm text-slate-500">
            <Loader2 size={18} className="animate-spin" /> 대화 목록을 불러오는 중…
          </div>
        )}
      </main>

      <Toasts />
      <ConfirmHost />
      {error && (
        <div role="alert" className="animate-fade-up fixed bottom-5 left-1/2 z-50 flex max-w-lg -translate-x-1/2 items-start gap-3 rounded-xl bg-slate-900 px-4 py-3 text-sm text-white shadow-lg">
          <span className="flex-1">{error}</span>
          <button onClick={() => setError(null)} className="text-slate-400 hover:text-white" aria-label="닫기">
            <X size={16} />
          </button>
        </div>
      )}
    </div>
  );
}
