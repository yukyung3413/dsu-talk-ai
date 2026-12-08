import { NextResponse, type NextRequest } from "next/server";
import { buildAuthUrl, isGmailConfigured, publicOrigin } from "@/lib/server/gmail";
import { getViewerStaffId } from "@/lib/server/viewer";

/**
 * "Gmail 연결" 버튼 → 로그인한 교직원 확인 후 구글 동의 화면 주소를 돌려줌
 * (브라우저가 로그인 토큰을 헤더로 보내야 해서 링크 대신 fetch → 주소로 이동)
 */
export async function POST(req: NextRequest) {
  if (!isGmailConfigured()) return NextResponse.json({ error: "not_configured" }, { status: 400 });
  const sid = await getViewerStaffId(req);
  if (!sid) return NextResponse.json({ error: "로그인한 교직원만 Gmail을 연결할 수 있어요." }, { status: 401 });
  try {
    return NextResponse.json({ url: await buildAuthUrl(publicOrigin(req), sid) });
  } catch (e) {
    // 짝 설정(GMAIL_ACCOUNTS)에 없는 교직원
    return NextResponse.json({ error: e instanceof Error ? e.message : "연결할 수 없어요." }, { status: 403 });
  }
}

/** 예전 링크로 들어온 경우 메일함으로 */
export async function GET(req: NextRequest) {
  return NextResponse.redirect(new URL("/mail", publicOrigin(req)));
}
