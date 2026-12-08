import "server-only";
import Anthropic from "@anthropic-ai/sdk";

/**
 * Claude API 호출 공통 함수 (서버 전용 — API 키는 브라우저로 절대 나가지 않음)
 *
 * .env.local
 *   ANTHROPIC_API_KEY=sk-ant-...           ← 없으면 모든 AI 기능이 규칙 기반 미리보기로 동작
 *   CLAUDE_MODEL_FAST=claude-haiku-5-5     ← 요약·추출·검색조건 변환 (빠르고 저렴)
 *   CLAUDE_MODEL_SMART=claude-sonnet-5-5   ← 질의응답·인수인계 노트 (정확도 우선)
 *
 * 토큰 절약 원칙
 *  - 결과는 항상 "도구 호출(JSON)"로 받아 군더더기 문장이 없게 함
 *  - 시스템 프롬프트는 짧게, 캐시 적용
 *  - 기능별 max_tokens 상한
 */

export const isClaudeEnabled = () => Boolean(process.env.ANTHROPIC_API_KEY);

export const MODEL_FAST = process.env.CLAUDE_MODEL_FAST || "claude-haiku-5-5";
export const MODEL_SMART = process.env.CLAUDE_MODEL_SMART || "claude-sonnet-5-5";

let client: Anthropic | null = null;
export function getClient() {
  if (!client) client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  return client;
}

export interface ClaudeResult<T> {
  data: T;
  usage: { input: number; output: number };
  model: string;
}

type Content = Anthropic.Messages.ContentBlockParam[] | string;

/** 도구 강제를 지원하지 않는 것으로 확인된 모델 (서버 실행 중 기억) */
const noForcedTool = new Set<string>();

/**
 * 정해진 JSON 형식으로만 답하게 하는 호출 (tool_choice로 도구 사용을 강제)
 */
export async function callStructured<T>(opts: {
  model: string;
  system: string;
  content: Content;
  toolName: string;
  toolDescription: string;
  schema: Record<string, unknown>;
  maxTokens: number;
}): Promise<ClaudeResult<T>> {
  const send = (forced: boolean) =>
    getClient().messages.create({
      model: opts.model,
      max_tokens: opts.maxTokens,
      system: [
        {
          type: "text",
          text: forced ? opts.system : `${opts.system}\n반드시 ${opts.toolName} 도구를 한 번 호출해 답하고, 다른 문장은 쓰지 않는다.`,
          cache_control: { type: "ephemeral" },
        },
      ],
      messages: [{ role: "user", content: opts.content }],
      tools: [{ name: opts.toolName, description: opts.toolDescription, input_schema: opts.schema as Anthropic.Messages.Tool.InputSchema }],
      tool_choice: forced ? { type: "tool", name: opts.toolName } : { type: "auto" },
      // Sonnet 5.5는 기본으로 생각(thinking)을 켜서 보이지 않는 출력 토큰을 수백~천 개 씀.
      // 정해진 JSON만 받으면 되므로 끔 (이 모델에서 생각을 끄는 공식 값이 "between_tools")
      ...(!forced && /sonnet-5-5/.test(opts.model) ? ({ thinking: { type: "between_tools" } } as unknown as object) : {}),
    });
  // 일부 모델(예: Sonnet 5.5)은 도구 강제(tool_choice: tool)를 지원하지 않아 400을 돌려줌 → auto + 지시문으로 재시도
  let res: Anthropic.Messages.Message;
  if (noForcedTool.has(opts.model)) res = await send(false);
  else {
    try {
      res = await send(true);
    } catch (e) {
      if (!(e instanceof Anthropic.APIError && e.status === 400 && /tool_choice/.test(e.message))) throw e;
      noForcedTool.add(opts.model);
      res = await send(false);
    }
  }
  // 길이 제한에 걸리면 JSON이 중간에 잘려 있으므로 쓰지 않음
  if (res.stop_reason === "max_tokens") throw new Error("AI 응답이 길이 제한에 걸려 잘렸습니다. 대화가 길면 나눠서 요약해 주세요.");
  const block = res.content.find((b) => b.type === "tool_use");
  if (!block || block.type !== "tool_use") throw new Error("AI 응답 형식이 올바르지 않습니다.");
  return {
    data: block.input as T,
    // 입력 토큰 = 일반 + 캐시 저장 + 캐시 읽기 (셋 중 하나라도 빼면 실제보다 적게 보임)
    usage: { input: res.usage.input_tokens + (res.usage.cache_creation_input_tokens ?? 0) + (res.usage.cache_read_input_tokens ?? 0), output: res.usage.output_tokens },
    model: opts.model,
  };
}

/** API 오류를 사용자에게 보여줄 짧은 문장으로 */
export function friendlyError(e: unknown) {
  if (e instanceof Anthropic.APIError) {
    if (e.status === 401) return "Claude API 키가 올바르지 않습니다. .env.local 의 ANTHROPIC_API_KEY 를 확인하세요.";
    if (e.status === 404) return "모델 이름을 찾을 수 없습니다. CLAUDE_MODEL_FAST / CLAUDE_MODEL_SMART 값을 확인하세요.";
    if (e.status === 429) return "요청이 많아 잠시 제한되었습니다. 잠시 뒤 다시 시도하세요.";
    if (e.status === 529 || e.status === 503) return "Claude 서버가 혼잡합니다. 잠시 뒤 다시 시도하세요.";
    return `Claude API 오류 (${e.status})`;
  }
  return e instanceof Error ? e.message : "알 수 없는 오류";
}
