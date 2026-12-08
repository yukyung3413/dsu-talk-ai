import { NextResponse } from "next/server";
import { callStructured, friendlyError, isClaudeEnabled, MODEL_SMART } from "@/lib/server/claude";

/**
 * 인수인계 노트 초안 만들기
 * - 전임자 본인이 볼 수 있는 대화 중 전임자가 고른 방의 공개 메시지만 받음
 * - 결과는 전임자 본인에게만 보여주고, 전임자가 검토·수정한 뒤에만 후임자에게 공유됨
 * - 민감정보(연락처·비밀번호·건강 등)는 sensitive=true 로 표시 → 화면에서 가림
 */

export interface HandoverRequest {
  fromName: string;
  today: string;
  messages: { n: number; room: string; sender: string; date: string; text: string }[];
}

export interface HandoverDraft {
  items: { category: "정기 업무" | "마감·일정" | "담당자" | "절차·양식" | "기타"; text: string; refs: number[]; sensitive: boolean }[];
}

// 토큰 절약: 항목 수·길이 상한 (대표 기능 1회 3,000토큰 이내 목표)
const SYSTEM = `전임자의 업무 대화에서 후임자에게 필요한 인수인계 항목을 뽑는다. 규칙:
1. 업무 정보만: 정기 업무·주기, 마감일, 담당자(이름·역할), 절차, 양식 위치.
2. 대화에 없는 내용은 만들지 않는다. 바뀐 정보는 최신 값 + "(이전: …)".
3. 연락처·비밀번호·건강·개인 일정 같은 사적 정보는 넣지 않는다. 꼭 필요하면 sensitive=true.
4. 중요한 것부터 최대 8개, 각 항목 40자 이내 한 문장, refs=근거 메시지 번호.`;

const SCHEMA = {
  type: "object",
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          category: { type: "string", enum: ["정기 업무", "마감·일정", "담당자", "절차·양식", "기타"] },
          text: { type: "string" },
          refs: { type: "array", items: { type: "integer" } },
          sensitive: { type: "boolean" },
        },
        required: ["category", "text", "refs", "sensitive"],
      },
    },
  },
  required: ["items"],
};

export async function POST(req: Request) {
  if (!isClaudeEnabled()) return NextResponse.json({ engine: "rule" });
  try {
    const body = (await req.json()) as HandoverRequest;
    // 방 이름은 매 줄 반복하지 않고 방이 바뀔 때만 머리글로 (입력 토큰 절약)
    let room = "";
    const msgs = body.messages.slice(0, 200);
    const order = [...new Set(msgs.map((m) => m.room))];
    const msgText = [...msgs]
      .sort((a, b) => order.indexOf(a.room) - order.indexOf(b.room) || a.n - b.n)
      .map((m) => {
        const head = m.room !== room ? `## ${(room = m.room)}\n` : "";
        return `${head}${m.n}. [${m.date.slice(5)}] ${m.sender}: ${m.text}`;
      })
      .join("\n");
    const r = await callStructured<HandoverDraft>({
      model: MODEL_SMART,
      system: SYSTEM,
      content: `오늘: ${body.today}\n전임자: ${body.fromName}\n\n[업무 대화]\n${msgText}`,
      toolName: "handover_note",
      toolDescription: "인수인계 노트 항목",
      schema: SCHEMA,
      maxTokens: 1500,
    });
    return NextResponse.json({ engine: "claude", data: r.data, usage: r.usage, model: r.model });
  } catch (e) {
    return NextResponse.json({ engine: "claude", error: friendlyError(e) }, { status: 502 });
  }
}
