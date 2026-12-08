import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getViewerStaffId } from "@/lib/server/viewer";
import { SUPABASE_URL } from "@/lib/supabase/config";

/**
 * 게시글 수정 (작성자 본인만)
 * - DB 권한(RLS)에는 수정 정책이 없어서, 서버가 로그인 토큰으로 "작성자 본인"인지 확인한 뒤 서버 키로 수정
 * - 바꿀 수 있는 것: 제목·내용, 모집 글이면 정원·마감일 (작성자·분류·연결된 오픈채팅은 그대로)
 * - 삭제는 DB 권한(posts_delete: 작성자 본인)으로 브라우저에서 바로 처리
 */

const url = SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!url || !secret) return NextResponse.json({ error: "서버에 Supabase 설정이 없습니다." }, { status: 400 });
  const me = await getViewerStaffId(req);
  if (!me) return NextResponse.json({ error: "로그인이 필요합니다." }, { status: 401 });
  const { id } = await params;

  const body = (await req.json().catch(() => ({}))) as { title?: string; body?: string; capacity?: number; deadline?: string };
  const title = body.title?.trim();
  const text = body.body?.trim();
  if (!title || !text) return NextResponse.json({ error: "제목과 내용을 입력하세요." }, { status: 400 });
  if (title.length > 200 || text.length > 5000) return NextResponse.json({ error: "글이 너무 깁니다." }, { status: 400 });

  const admin = createClient(url, secret, { auth: { persistSession: false } });
  const { data: post } = await admin.from("posts").select("author_id, capacity").eq("id", id).maybeSingle();
  if (!post) return NextResponse.json({ error: "글을 찾을 수 없습니다." }, { status: 404 });
  if ((post as { author_id: string }).author_id !== me) return NextResponse.json({ error: "작성자만 수정할 수 있습니다." }, { status: 403 });

  const patch: Record<string, unknown> = { title, body: text };
  if ((post as { capacity: number | null }).capacity) {
    if (body.capacity !== undefined) {
      if (!Number.isInteger(body.capacity) || body.capacity < 2) return NextResponse.json({ error: "모집 인원은 2명 이상이어야 해요." }, { status: 400 });
      patch.capacity = body.capacity;
    }
    if (body.deadline !== undefined) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(body.deadline)) return NextResponse.json({ error: "마감일 형식이 올바르지 않습니다." }, { status: 400 });
      patch.deadline = body.deadline;
    }
  }
  const { error } = await admin.from("posts").update(patch).eq("id", id);
  if (error) return NextResponse.json({ error: "글을 수정하지 못했습니다." }, { status: 500 });
  return NextResponse.json({ ok: true });
}
