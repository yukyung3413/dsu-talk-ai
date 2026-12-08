import "server-only";
import { createClient } from "@supabase/supabase-js";

/**
 * 지금 요청한 사람이 어느 교직원인지 서버에서 확인
 *
 *  - Supabase 모드: 브라우저가 보낸 로그인 토큰(Authorization: Bearer …)을 Supabase에 검증 → staff.id
 *    (토큰은 위조할 수 없으므로 다른 사람인 척할 수 없음)
 *  - 프로토타입 모드(Supabase 없음): 로그인 자체가 시연용이라 X-Demo-Staff 헤더 값을 사용
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

const STAFF_ID = /^[A-Za-z0-9_-]{1,40}$/;

export async function getViewerStaffId(req: Request): Promise<string | null> {
  if (!url || !key) {
    const id = req.headers.get("x-demo-staff");
    return id && STAFF_ID.test(id) ? id : null;
  }
  const token = req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return null;
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${token}` } } });
  const { data: u, error } = await db.auth.getUser(token);
  if (error || !u.user) return null;
  const { data } = await db.from("staff").select("id").eq("auth_user_id", u.user.id).maybeSingle();
  const id = (data as { id?: string } | null)?.id;
  return id && STAFF_ID.test(id) ? id : null;
}
