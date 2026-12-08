import { NextResponse } from "next/server";
import { callStructured, friendlyError, isClaudeEnabled, MODEL_FAST } from "@/lib/server/claude";

/**
 * "OO 메일 찾아줘" → 검색 조건(JSON)으로만 변환
 * 메일 본문은 AI에 보내지 않고, 실제 검색은 브라우저/DB에서 수행 → 1회 약 200토큰
 */

export interface MailQueryResult {
  sender_name?: string;
  sent_by_me?: boolean;
  from?: string; // YYYY-MM-DD
  to?: string;
  period_label?: string;
  has_attachment?: boolean;
  keywords: string[];
}

const SYSTEM = `메일 검색 질문을 검색 조건으로 바꾼다.
- sender_name: 보낸 사람 이름만 (직급·호칭·조사 제외). "내가 보낸"이면 sent_by_me=true.
- 기간 표현(오늘, 지난주, 이번 달, 11월 등)은 오늘 날짜 기준 from/to(YYYY-MM-DD)와 period_label로.
- keywords: 메일 제목·본문에서 찾을 핵심 명사 1~3개. "메일, 찾아줘, 관련" 같은 말은 넣지 않는다.
- 질문에 없는 조건은 넣지 않는다.`;

const SCHEMA = {
  type: "object",
  properties: {
    sender_name: { type: "string" },
    sent_by_me: { type: "boolean" },
    from: { type: "string" },
    to: { type: "string" },
    period_label: { type: "string" },
    has_attachment: { type: "boolean" },
    keywords: { type: "array", items: { type: "string" } },
  },
  required: ["keywords"],
};

export async function POST(req: Request) {
  if (!isClaudeEnabled()) return NextResponse.json({ engine: "rule" });
  try {
    const { question, today } = (await req.json()) as { question: string; today: string };
    const r = await callStructured<MailQueryResult>({
      model: MODEL_FAST,
      system: SYSTEM,
      content: `오늘: ${today}\n질문: ${question}`,
      toolName: "mail_query",
      toolDescription: "메일 검색 조건",
      schema: SCHEMA,
      maxTokens: 400,
    });
    return NextResponse.json({ engine: "claude", data: r.data, usage: r.usage, model: r.model });
  } catch (e) {
    return NextResponse.json({ engine: "claude", error: friendlyError(e) }, { status: 502 });
  }
}
