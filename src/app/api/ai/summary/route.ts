import { NextResponse } from "next/server";
import { callStructured, friendlyError, isClaudeEnabled, MODEL_FAST } from "@/lib/server/claude";

/**
 * 단체방 증분 요약
 * - 새 메시지만 번호를 붙여 보냄 (이전 요약은 핵심 정보 값과 미결 논의만 짧게 전달)
 * - 결과는 "바뀐 점"만 돌려받고 화면에서 이전 요약과 합침 → 방이 커져도 토큰이 늘지 않음
 * - 귓속말은 브라우저에서 이미 제외하고 보냄
 */

export interface SummaryRequest {
  messages: { n: number; sender: string; time: string; text: string }[];
  previous?: { keyInfo: { label: string; value: string }[]; discussions: string[] };
}

export interface SummaryDelta {
  key_info: { type: "일정" | "장소" | "마감" | "금액" | "기타"; label: string; value: string; quote: string; refs: number[]; status: "확정" | "논의중"; changed_from?: string }[];
  decisions: { text: string; refs: number[] }[];
  todos: { text: string; owner?: string; refs: number[] }[];
  discussions: { text: string; refs: number[] }[];
  resolved_discussions: number[];
}

// 토큰 절약: 규칙은 꼭 필요한 것만, 항목 수 상한, 문장은 짧게 (대표 기능 1회 3,000토큰 이내 목표)
const SYSTEM = `단체방 대화를 요약한다. 규칙:
1. 메시지에 없는 내용은 만들지 않는다.
2. key_info는 일정·장소·마감·금액 중심 최대 5개. label 10자·value 20자 이내("12/22 13시 본관 앞"처럼 핵심만). quote는 근거 메시지에 글자 그대로 있는 짧은 구절(15자 이내).
3. 값이 바뀌었을 때만 value=최신 값, changed_from=이전 값만 짧게(이전 요약 포함). 처음 정해진 값엔 changed_from 없음.
4. 결정 표현("확정", "~로 하죠" 등)이 있을 때만 status="확정", 아니면 "논의중".
5. refs=근거 메시지 번호.
6. decisions·todos 각 최대 3개, discussions 최대 2개. 모두 15자 이내 명사형. key_info에 있는 내용은 decisions에 반복하지 않는다.
7. 이전 요약이 있으면 변화만 돌려주고, 결론 난 이전 논의는 resolved_discussions에 번호(P1→1).`;

const num = { type: "integer" };
const SCHEMA = {
  type: "object",
  properties: {
    key_info: {
      type: "array",
      items: {
        type: "object",
        properties: {
          type: { type: "string", enum: ["일정", "장소", "마감", "금액", "기타"] },
          label: { type: "string" },
          value: { type: "string" },
          quote: { type: "string" },
          refs: { type: "array", items: num },
          status: { type: "string", enum: ["확정", "논의중"] },
          changed_from: { type: "string" },
        },
        required: ["type", "label", "value", "quote", "refs", "status"],
      },
    },
    decisions: { type: "array", items: { type: "object", properties: { text: { type: "string" }, refs: { type: "array", items: num } }, required: ["text", "refs"] } },
    todos: {
      type: "array",
      items: { type: "object", properties: { text: { type: "string" }, owner: { type: "string" }, refs: { type: "array", items: num } }, required: ["text", "refs"] },
    },
    discussions: { type: "array", items: { type: "object", properties: { text: { type: "string" }, refs: { type: "array", items: num } }, required: ["text", "refs"] } },
    resolved_discussions: { type: "array", items: num },
  },
  required: ["key_info", "decisions", "todos", "discussions", "resolved_discussions"],
};

export async function POST(req: Request) {
  if (!isClaudeEnabled()) return NextResponse.json({ engine: "rule" });
  try {
    const body = (await req.json()) as SummaryRequest;
    if (!body.messages?.length) return NextResponse.json({ error: "요약할 새 메시지가 없습니다." }, { status: 400 });

    const prev = body.previous;
    const prevText = prev
      ? `[이전 요약]\n핵심 정보: ${prev.keyInfo.map((k) => `${k.label}=${k.value}`).join(" / ") || "없음"}\n미결 논의: ${prev.discussions.map((d, i) => `P${i + 1}. ${d}`).join(" / ") || "없음"}\n\n`
      : "";
    // 토큰 절약: 메시지마다 시각을 붙이지 않고 날짜가 바뀔 때만 [MM-DD] 한 줄
    let day = "";
    const msgText = body.messages
      .map((m) => {
        const d = m.time.slice(0, 5);
        const head = d !== day ? `[${(day = d)}]\n` : "";
        return `${head}${m.n}. ${m.sender}: ${m.text}`;
      })
      .join("\n");

    const r = await callStructured<SummaryDelta>({
      model: MODEL_FAST,
      system: SYSTEM,
      content: `${prevText}[새 메시지]\n${msgText}`,
      toolName: "save_summary",
      toolDescription: "단체방 요약 결과를 저장한다",
      schema: SCHEMA,
      // 메시지가 많은 방은 결과도 길어지므로 넉넉히 (실제로는 쓴 만큼만 과금)
      maxTokens: 2500,
    });
    // 빠진 항목이 있어도 화면이 깨지지 않도록 빈 배열로 채움
    const d = r.data;
    const data: SummaryDelta = {
      key_info: Array.isArray(d.key_info) ? d.key_info.map((k) => ({ ...k, refs: Array.isArray(k.refs) ? k.refs : [] })) : [],
      decisions: Array.isArray(d.decisions) ? d.decisions.map((x) => ({ ...x, refs: Array.isArray(x.refs) ? x.refs : [] })) : [],
      todos: Array.isArray(d.todos) ? d.todos.map((x) => ({ ...x, refs: Array.isArray(x.refs) ? x.refs : [] })) : [],
      discussions: Array.isArray(d.discussions) ? d.discussions.map((x) => ({ ...x, refs: Array.isArray(x.refs) ? x.refs : [] })) : [],
      resolved_discussions: Array.isArray(d.resolved_discussions) ? d.resolved_discussions : [],
    };
    return NextResponse.json({ engine: "claude", data, usage: r.usage, model: r.model });
  } catch (e) {
    return NextResponse.json({ engine: "claude", error: friendlyError(e) }, { status: 502 });
  }
}
