import { NextResponse } from "next/server";
import { clearSession, getStatus } from "@/lib/server/gmail";
import { getViewerStaffId } from "@/lib/server/viewer";

/** 지금 로그인한 교직원의 연결 상태: { configured, signedIn, connected, email, label } */
export async function GET(req: Request) {
  return NextResponse.json(await getStatus(await getViewerStaffId(req)));
}

/** 연결 해제: 이 교직원의 쿠키만 삭제 + 구글 권한 회수 */
export async function DELETE(req: Request) {
  const sid = await getViewerStaffId(req);
  if (!sid) return NextResponse.json({ error: "로그인이 필요해요." }, { status: 401 });
  await clearSession(sid);
  return NextResponse.json({ ok: true });
}
