import { NextResponse } from "next/server";
import { callStructured, friendlyError, isClaudeEnabled, MODEL_SMART } from "@/lib/server/claude";

/**
 * 근거 기반 질의응답 (RAG)
 * - 브라우저가 "내가 볼 수 있는 자료"(본인 메일함·참여한 방의 공개 대화·받은 인수인계 노트) 중
 *   관련도 높은 몇 건만 골라 보냄 → 권한 밖 자료는 애초에 AI에 전달되지 않음
 * - 답변에는 반드시 근거 번호를 붙이게 함
 */

export interface AskRequest {
  question: string;
  today: string;
  sources: { ref: number; kind: string; title: string; date?: string; text: string }[];
}

export interface AskResult {
  answer: string;
  refs: number[];
  insufficient: boolean;
}

const SYSTEM = `너는 대학 교직원의 업무 비서다. 규칙:
1. 주어진 자료에 있는 내용으로만 답한다. 자료에 없으면 insufficient=true로 하고 모른다고 말한다. 추측하지 않는다.
2. 답변에 쓴 자료 번호를 refs에 넣는다.
3. 자료끼리 내용이 다르면 날짜가 가장 최근인 자료를 따르고, 바뀐 사실을 한 문장으로 알려 준다.
4. 1년 이상 지난 자료만 근거라면 "현재와 다를 수 있다"고 덧붙인다.
5. 날짜·마감·담당자·장소는 자료 표현 그대로 쓴다.
6. 3문장 이내의 친절한 한국어 존댓말로 답한다.`;

const SCHEMA = {
  type: "object",
  properties: {
    answer: { type: "string" },
    refs: { type: "array", items: { type: "integer" } },
    insufficient: { type: "boolean" },
  },
  required: ["answer", "refs", "insufficient"],
};

export async function POST(req: Request) {
  if (!isClaudeEnabled()) return NextResponse.json({ engine: "rule" });
  try {
    const body = (await req.json()) as AskRequest;
    const sources = body.sources.slice(0, 6).map((s) => `[${s.ref}] (${s.kind}${s.date ? ` · ${s.date}` : ""}) ${s.title}\n${s.text.slice(0, 600)}`).join("\n\n");
    const r = await callStructured<AskResult>({
      model: MODEL_SMART,
      system: SYSTEM,
      content: `오늘: ${body.today}\n\n[자료]\n${sources || "(관련 자료 없음)"}\n\n[질문]\n${body.question}`,
      toolName: "answer",
      toolDescription: "질문에 대한 답변",
      schema: SCHEMA,
      maxTokens: 1000,
    });
    return NextResponse.json({ engine: "claude", data: r.data, usage: r.usage, model: r.model });
  } catch (e) {
    return NextResponse.json({ engine: "claude", error: friendlyError(e) }, { status: 502 });
  }
}
