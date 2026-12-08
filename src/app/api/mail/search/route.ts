import { NextResponse } from "next/server";
import { friendlyError, isClaudeEnabled } from "@/lib/server/claude";
import { getAccessToken } from "@/lib/server/gmail";
import { getViewerStaffId } from "@/lib/server/viewer";
import { gmailBackend } from "@/lib/server/gmailBackend";
import { connectMailMcp } from "@/lib/mcp/mailServer";
import { runClaudeMailAgent, runRuleMailSearch } from "@/lib/server/mailAgent";

/**
 * AI 비서 메일 질문 → 메일 MCP 서버(Gmail)로 처리
 * Gmail이 연결되지 않았으면 { source: "mock" } → 브라우저가 시연용 가상 메일함으로 검색
 */
export async function POST(req: Request) {
  const auth = await getAccessToken(await getViewerStaffId(req));
  if (!auth) return NextResponse.json({ source: "mock" });

  const { question, today } = (await req.json()) as { question: string; today: string };
  const mcp = await connectMailMcp(gmailBackend(auth.token));
  try {
    if (isClaudeEnabled()) {
      try {
        return NextResponse.json({ source: "gmail", ...(await runClaudeMailAgent(mcp.client, question, today)) });
      } catch (e) {
        // Claude 호출 실패 → 규칙 기반으로라도 검색
        const r = await runRuleMailSearch(mcp.client, question);
        return NextResponse.json({ source: "gmail", ...r, warning: friendlyError(e) });
      }
    }
    return NextResponse.json({ source: "gmail", ...(await runRuleMailSearch(mcp.client, question)) });
  } catch (e) {
    return NextResponse.json({ source: "gmail", error: e instanceof Error ? e.message : "Gmail 검색 실패" }, { status: 502 });
  } finally {
    await mcp.close();
  }
}
