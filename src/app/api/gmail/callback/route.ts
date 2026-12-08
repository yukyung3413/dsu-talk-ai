import { NextResponse, type NextRequest } from "next/server";
import { finishAuth, publicOrigin } from "@/lib/server/gmail";

/** 구글 동의 후 돌아오는 주소 → 토큰을 암호화 쿠키로 저장하고 메일함으로 */
export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const origin = publicOrigin(req);
  const back = (q: string) => NextResponse.redirect(new URL(`/mail?${q}`, origin));
  const code = searchParams.get("code");
  if (searchParams.get("error") || !code) return back("gmail=denied");
  try {
    await finishAuth(code, searchParams.get("state"), origin);
    return back("gmail=connected");
  } catch (e) {
    return back(`gmail=error&msg=${encodeURIComponent(e instanceof Error ? e.message : "연결 실패")}`);
  }
}
