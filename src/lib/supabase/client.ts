"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_KEY as key, SUPABASE_URL as url } from "./config";

/** .env.local 에 Supabase 값이 있으면 Supabase 모드, 없으면 프로토타입(브라우저 저장소) 모드 */
export const isSupabaseEnabled = Boolean(url && key);

/**
 * 로그인 세션은 탭마다 따로 보관(sessionStorage)
 *  → 같은 브라우저에서도 탭 A는 이유경, 탭 B는 권나연처럼 동시에 로그인 가능 (시연용 이중 로그인)
 *  → 탭을 닫으면 그 탭의 로그인은 끝남. 새 탭은 다시 로그인 (링크로 연 탭은 이어받음)
 */
const tabStorage = typeof window !== "undefined" ? window.sessionStorage : undefined;

/**
 * 탭마다 다른 저장 이름을 씀
 *  Supabase는 같은 저장 이름을 쓰는 탭끼리 "로그인/로그아웃 했다"를 서로 알려 주는데(BroadcastChannel),
 *  그러면 탭 B에서 권나연으로 로그인할 때 탭 A(이유경)의 실시간 연결까지 바뀌거나 풀릴 수 있음
 *  → 탭 고유 번호를 sessionStorage에 두고(새로고침해도 유지) 저장 이름에 붙여 탭끼리 섞이지 않게 함
 */
function tabId() {
  if (typeof window === "undefined") return "server";
  try {
    const k = "dsu-tab-id";
    let id = sessionStorage.getItem(k);
    if (!id) {
      id = Math.random().toString(36).slice(2, 10);
      sessionStorage.setItem(k, id);
    }
    return id;
  } catch {
    return "tab";
  }
}

// 어떤 모드로 떴는지 브라우저 개발자 도구(Console)에서 바로 확인할 수 있게
if (typeof window !== "undefined") console.info(`[DSU Talk] ${isSupabaseEnabled ? "Supabase(DB) 모드" : "프로토타입 모드 — Supabase 설정 없음"}`);

export const supabase: SupabaseClient | null = isSupabaseEnabled ? createClient(url!, key!, { auth: { storage: tabStorage, storageKey: `sb-dsu-talk-${tabId()}`, persistSession: true } }) : null;
