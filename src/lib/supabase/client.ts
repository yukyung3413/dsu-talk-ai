"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
// 새 키 이름(publishable)을 우선 사용하고, 예전 anon 키 이름도 허용
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/** .env.local 에 Supabase 값이 있으면 Supabase 모드, 없으면 프로토타입(브라우저 저장소) 모드 */
export const isSupabaseEnabled = Boolean(url && key);

/**
 * 로그인 세션은 탭마다 따로 보관(sessionStorage)
 *  → 같은 브라우저에서도 탭 A는 이유경, 탭 B는 권나연처럼 동시에 로그인 가능 (시연용 이중 로그인)
 *  → 탭을 닫으면 그 탭의 로그인은 끝남. 새 탭은 다시 로그인 (링크로 연 탭은 이어받음)
 */
const tabStorage = typeof window !== "undefined" ? window.sessionStorage : undefined;

export const supabase: SupabaseClient | null = isSupabaseEnabled ? createClient(url!, key!, { auth: { storage: tabStorage, persistSession: true } }) : null;
