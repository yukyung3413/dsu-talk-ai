import { NextResponse, type NextRequest } from "next/server";
import { getAccessToken } from "@/lib/server/gmail";
import { getViewerStaffId } from "@/lib/server/viewer";
import { gmailBackend } from "@/lib/server/gmailBackend";
import { connectMailMcp, parseToolResult } from "@/lib/mcp/mailServer";
import type { MailSummary } from "@/types";

/** 메일함 화면용 최근 메일 목록 (MCP search_mail 사용) — ?folder=inbox|sent */
export async function GET(req: NextRequest) {
  const auth = await getAccessToken(await getViewerStaffId(req));
  if (!auth) return NextResponse.json({ connected: false, mails: [] });
  // 받은메일: 보관처리(archive)된 라벨 메일도 보이도록 in:inbox 대신 "보낸·임시보관 제외"
  const folder = req.nextUrl.searchParams.get("folder") === "sent" ? "in:sent" : "-in:sent -in:drafts";
  const mcp = await connectMailMcp(gmailBackend(auth.token));
  try {
    const r = await mcp.client.callTool({ name: "search_mail", arguments: { query: `${folder} newer_than:60d`, max_results: 20 } });
    return NextResponse.json({ connected: true, email: auth.email, mails: parseToolResult<MailSummary[]>(r) });
  } catch (e) {
    return NextResponse.json({ connected: true, error: e instanceof Error ? e.message : "목록 조회 실패", mails: [] }, { status: 502 });
  } finally {
    await mcp.close();
  }
}
