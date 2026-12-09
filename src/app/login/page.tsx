"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Bot, ChevronDown, Eye, EyeOff, Info, Lock, LogIn, Search, Sparkles, UserRound } from "lucide-react";
import { DEMO_PASSWORD, staff } from "@/data/mock";
import { deptName } from "@/lib/directory";
import { useApp } from "@/lib/store";
import { useHydrated } from "@/lib/hooks";
import { cn } from "@/lib/utils";
import { isSupabaseEnabled } from "@/lib/supabase/client";
import * as api from "@/lib/supabase/api";
import { Avatar } from "@/components/ui";

/**
 * 로그인 화면
 *  - 기본: 교직원번호 + 비밀번호 (실제 서비스와 같은 형태)
 *  - 하단: 시연용 계정 빠른 로그인 (접혀 있음)
 *
 * Supabase 모드: 교직원번호 → 이메일(교직원번호@demo.dsu.ac.kr) 변환 후 Supabase Auth로 로그인
 * 프로토타입 모드: 가상 계정 목록과 시연용 비밀번호로 확인
 */

// 시연 시나리오별 추천 계정
/** 시연용 교직원번호 범위 (예: 90001~90025) */
const DEMO_RANGE = `${staff[0].employeeNo}~${staff.at(-1)!.employeeNo}`;

const FEATURED = [
  { name: "이유경", hint: "시연 주인공 · 귓속말·메일 검색" },
  { name: "김민준", hint: "다른 사람 시점 · 귓속말 안 보임 확인" },
  { name: "권나연", hint: "귓속말을 받는 사람" },
];

const FEATURES = [
  { icon: Bot, title: "AI 업무 비서", desc: "지난 메일·인수인계 자료를 찾아 바로 답해 드려요" },
  { icon: Lock, title: "단체방 귓속말", desc: "@태그한 사람에게만 보이는 메시지" },
  { icon: Sparkles, title: "AI 단체방 요약", desc: "결정·일정·할 일을 근거 메시지와 함께 정리해요" },
];

export default function LoginPage() {
  const router = useRouter();
  const login = useApp((s) => s.login);
  const hydrated = useHydrated();
  const [employeeNo, setEmployeeNo] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState("");
  const [demoOpen, setDemoOpen] = useState(false);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(false);

  if (!hydrated) return null;

  const signIn = async (no: string, pw: string) => {
    // 시연용 가상 계정이 아니면(실제 사번 등) 서버로 아예 보내지 않고, 입력한 비밀번호도 바로 지움
    if (!staff.some((s) => s.employeeNo === no.trim())) {
      setPassword("");
      setDemoOpen(true);
      setError(`시연용 계정이 아니에요. 실제 사번·비밀번호는 쓸 수 없어요. 아래 시연용 계정(${DEMO_RANGE})으로 로그인해 주세요.`);
      return;
    }
    if (isSupabaseEnabled) {
      setLoading(true);
      setError("");
      try {
        const staffId = await api.signIn(no, pw);
        login(staffId);
        router.push("/chats");
      } catch (e) {
        setError(e instanceof Error ? e.message : "로그인에 실패했습니다.");
        setLoading(false);
      }
      return;
    }
    const user = staff.find((s) => s.employeeNo === no.trim());
    if (!user || pw !== DEMO_PASSWORD) {
      setError("교직원번호 또는 비밀번호가 올바르지 않습니다.");
      return;
    }
    setError("");
    setLoading(true);
    login(user.id);
    router.push("/chats");
  };

  // 시연용 계정: 입력칸을 채운 뒤 바로 로그인
  const quickLogin = (no: string) => {
    setEmployeeNo(no);
    setPassword(DEMO_PASSWORD);
    setTimeout(() => signIn(no, DEMO_PASSWORD), 250);
  };

  const others = staff.filter((s) => !q || s.name.includes(q) || deptName(s.departmentId).includes(q));

  return (
    <main className="flex min-h-full bg-slate-50">
      {/* 왼쪽: 서비스 소개 (넓은 화면에서만) */}
      <section className="relative hidden w-[46%] flex-col justify-between overflow-hidden bg-brand-900 p-12 text-white lg:flex">
        <div className="pointer-events-none absolute -top-32 -right-32 h-96 w-96 rounded-full bg-brand-500/30 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-40 -left-24 h-96 w-96 rounded-full bg-violet-500/20 blur-3xl" />

        <div className="relative flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-[11px] leading-none font-black tracking-tight text-brand-900">
            DSU
            <br />
            Talk
          </div>
          <span className="text-lg font-bold tracking-tight">DSU Talk AI</span>
        </div>

        <div className="relative">
          <h1 className="text-[34px] leading-tight font-bold tracking-tight">
            동서대 교직원을 위한
            <br />
            AI 업무 메신저
          </h1>
          <p className="mt-4 max-w-sm text-[15px] leading-relaxed text-brand-100/80">연락처 저장 없이 바로 대화하고, 흩어진 메일과 일정은 AI 비서에게 물어보세요.</p>

          <ul className="mt-10 space-y-5">
            {FEATURES.map(({ icon: Icon, title, desc }) => (
              <li key={title} className="flex items-start gap-3.5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10">
                  <Icon size={19} />
                </span>
                <div>
                  <div className="text-[15px] font-semibold">{title}</div>
                  <div className="text-[13px] text-brand-100/70">{desc}</div>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="relative">
          <div className="flex items-center gap-2.5">
            <span className="rounded-full bg-white/10 px-2.5 py-1 text-xs font-semibold text-white ring-1 ring-white/20">팀 말모이</span>
            <span className="text-[13px] text-brand-100/80">흩어진 말을 모아 일을 잇습니다</span>
          </div>
          <p className="mt-2 text-xs text-brand-100/50">DSU AI 챌린지 2026 · C트랙 출품작</p>
        </div>
      </section>

      {/* 오른쪽: 로그인 */}
      <section className="flex flex-1 items-center justify-center p-6">
        <div className="w-full max-w-[400px]">
          <div className="mb-8 lg:hidden">
            <div className="flex items-center gap-2">
              <span className="text-xl font-bold tracking-tight text-brand-900">DSU Talk AI</span>
              <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-700">팀 말모이</span>
            </div>
            <p className="mt-1 text-xs text-slate-500">흩어진 말을 모아 일을 잇습니다</p>
          </div>

          <h2 className="text-2xl font-bold tracking-tight">로그인</h2>
          <p className="mt-1.5 text-sm text-slate-500">시연용 교직원번호와 비밀번호를 입력하세요.</p>

          {/* 실제 사번으로 로그인을 시도하는 분들을 위한 안내 */}
          <div className="mt-4 flex gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-[13px] leading-relaxed text-amber-900">
            <Info size={16} className="mt-0.5 shrink-0 text-amber-600" />
            <p>
              지금은 <b>시연용 가상 계정</b>({DEMO_RANGE}, 비밀번호 {DEMO_PASSWORD})으로만 로그인할 수 있어요. 학교 포털과 연결되어 있지 않으니 <b>실제 사번·비밀번호는 입력하지 마세요.</b>
            </p>
          </div>

          <form
            className="mt-7 space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              signIn(employeeNo, password);
            }}
          >
            <label className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-3 focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-100">
              <UserRound size={17} className="text-slate-400" />
              <input
                value={employeeNo}
                onChange={(e) => {
                  setEmployeeNo(e.target.value);
                  setError("");
                }}
                placeholder="교직원번호"
                inputMode="numeric"
                autoComplete="username"
                className="flex-1 text-[15px] outline-none"
                autoFocus
              />
            </label>
            <label className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-3 focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-100">
              <Lock size={17} className="text-slate-400" />
              <input
                type={showPw ? "text" : "password"}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setError("");
                }}
                placeholder="비밀번호"
                autoComplete="current-password"
                className="flex-1 text-[15px] outline-none"
              />
              <button type="button" onClick={() => setShowPw((v) => !v)} className="text-slate-400 hover:text-slate-600" aria-label="비밀번호 보기">
                {showPw ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </label>

            {error && <p className="animate-fade-up text-[13px] text-rose-600">{error}</p>}

            <button type="submit" disabled={!employeeNo || !password || loading} className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-600 py-3 text-[15px] font-semibold text-white transition hover:bg-brand-700 disabled:opacity-40">
              <LogIn size={17} /> {loading ? "로그인 중…" : "로그인"}
            </button>
          </form>

          {/* 시연용 계정 */}
          <div className="mt-8 rounded-2xl border border-dashed border-slate-300 bg-white">
            <button onClick={() => setDemoOpen((v) => !v)} className="flex w-full items-center justify-between px-4 py-3 text-left">
              <span>
                <span className="text-[13px] font-semibold text-slate-700">시연용 계정으로 로그인</span>
                <span className="ml-2 text-xs text-slate-400">비밀번호 {DEMO_PASSWORD}</span>
              </span>
              <ChevronDown size={16} className={cn("text-slate-400 transition", demoOpen && "rotate-180")} />
            </button>

            {demoOpen && (
              <div className="animate-fade-up border-t border-slate-100 px-3 pt-2 pb-3">
                <ul className="space-y-1">
                  {FEATURED.map(({ name, hint }) => {
                    const s = staff.find((x) => x.name === name)!;
                    return (
                      <li key={s.id}>
                        <button onClick={() => quickLogin(s.employeeNo)} className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-slate-50">
                          <Avatar staff={s} size={34} />
                          <div className="min-w-0 flex-1">
                            <div className="text-[13px] font-semibold">
                              {s.name} <span className="font-normal text-slate-400">{s.employeeNo}</span>
                            </div>
                            <div className="truncate text-xs text-slate-500">{hint}</div>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>

                <details className="group mt-2">
                  <summary className="cursor-pointer list-none px-2 text-xs text-slate-500 hover:text-slate-700">
                    다른 교직원 계정 ({staff.length}명) <ChevronDown size={12} className="inline transition group-open:rotate-180" />
                  </summary>
                  <label className="mt-2 flex items-center gap-2 rounded-lg bg-slate-100 px-2.5 py-1.5">
                    <Search size={13} className="text-slate-400" />
                    <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="이름 또는 부서" className="flex-1 bg-transparent text-xs outline-none" />
                  </label>
                  <ul className="scroll-thin mt-1.5 max-h-44 overflow-y-auto">
                    {others.map((s) => (
                      <li key={s.id}>
                        <button onClick={() => quickLogin(s.employeeNo)} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs hover:bg-slate-50">
                          <span className="w-12 text-slate-400">{s.employeeNo}</span>
                          <span className="font-medium">{s.name}</span>
                          <span className="truncate text-slate-400">
                            {deptName(s.departmentId)} · {s.position}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </details>
              </div>
            )}
          </div>

          <p className="mt-6 text-center text-[11px] text-slate-400">
            표시되는 교직원·메일·일정은 모두 가상 데이터입니다 · {isSupabaseEnabled ? "Supabase 연결됨" : "프로토타입 모드(브라우저 저장)"}
          </p>
        </div>
      </section>
    </main>
  );
}
