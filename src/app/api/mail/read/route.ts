import { NextResponse, type NextRequest } from "next/server";
import { getAccessToken } from "@/lib/server/gmail";
import { getViewerStaffId } from "@/lib/server/viewer";
import { gmailBackend } from "@/lib/server/gmailBackend";
import { connectMailMcp, parseToolResult } from "@/lib/mcp/mailServer";
import type { MailDetail } from "@/types";

/** 메일 원문 (MCP read_mail) — ?id=... */
export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id");
  const auth = await getAccessToken(await getViewerStaffId(req));
  if (!auth) return NextResponse.json({ error: "Gmail이 연결되어 있지 않아요." }, { status: 401 });
  if (!id) return NextResponse.json({ error: "id가 필요해요." }, { status: 400 });
  const mcp = await connectMailMcp(gmailBackend(auth.token));
  try {
    const r = await mcp.client.callTool({ name: "read_mail", arguments: { id } });
    return NextResponse.json({ mail: parseToolResult<MailDetail>(r) });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "메일을 열 수 없어요." }, { status: 502 });
  } finally {
    await mcp.close();
  }
}
