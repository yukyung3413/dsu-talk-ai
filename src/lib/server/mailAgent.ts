import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { getClient, MODEL_FAST } from "./claude";
import { parseToolResult } from "@/lib/mcp/mailServer";
import { parseMailQuery } from "@/lib/mailSearch";
import type { MailSummary } from "@/types";

/**
 * 메일 질문 처리
 *  - Claude 키가 있으면: Claude가 MCP 도구(search_mail, read_mail)를 직접 골라 쓰는 tool-use 루프
 *  - 없으면: 규칙으로 Gmail 검색어를 만들어 MCP search_mail을 바로 호출
 */

export interface MailAgentResult {
  engine: "claude" | "rule";
  query: string; // 마지막으로 쓴 Gmail 검색어
  answer?: string;
  mails: MailSummary[];
  usage: { input: number; output: number };
}

// 토큰 절약: 짧은 지시문, 최대 4턴, 도구 결과는 한 줄 요약으로만 전달 (대표 기능 1회 3,000토큰 이내 목표)
const SYSTEM = `메일 비서. 사용자 본인 메일함을 도구로 조회한다.
- search_mail 먼저. 이름은 from:이름(호칭·조사 제외), "내가 보낸"은 in:sent. 결과가 없으면 조건을 줄여 1번 더.
- 메일 찾기만 원하면 검색 직후 report_results. 마감일·금액 등 내용을 물을 때만 read_mail 1통.
- report_results: 메일 id와 한두 문장 답. 메일에 없는 내용은 지어내지 않는다.`;

const MAX_TURNS = 4;
const SEARCH_MAX = 6;

/** Claude에게 보낼 도구 결과를 짧게 (화면용 원본은 그대로 보관) */
const compactSearch = (list: MailSummary[]) =>
  list.length
    ? list.map((m) => `${m.id} | ${m.sent ? "보냄" : m.from} | ${m.date} | ${m.subject}${m.hasAttachment ? " 📎" : ""} | ${m.snippet.slice(0, 60)}`).join("\n")
    : "결과 없음";
const compactRead = (m: MailSummary & { body?: string; attachments?: { name: string }[] }) =>
  `${m.subject} (${m.from}, ${m.date})${m.attachments?.length ? `\n첨부: ${m.attachments.map((a) => a.name).join(", ")}` : ""}\n${(m.body ?? m.snippet).slice(0, 1200)}`;

const REPORT: Anthropic.Messages.Tool = {
  name: "report_results",
  description: "최종 결과: 보여줄 메일 id(관련도 순)와 한두 문장 답.",
  input_schema: {
    type: "object",
    properties: { mail_ids: { type: "array", items: { type: "string" } }, answer: { type: "string" } },
    required: ["mail_ids", "answer"],
  },
};

export async function runClaudeMailAgent(mcp: Client, question: string, today: string): Promise<MailAgentResult> {
  const { tools: mcpTools } = await mcp.listTools();
  const tools: Anthropic.Messages.Tool[] = [
    ...mcpTools.map((t) => ({ name: t.name, description: t.description ?? "", input_schema: t.inputSchema as Anthropic.Messages.Tool.InputSchema })),
    REPORT,
  ];
  const messages: Anthropic.Messages.MessageParam[] = [{ role: "user", content: `오늘: ${today}\n질문: ${question}` }];
  const seen = new Map<string, MailSummary>();
  let lastFound: MailSummary[] = [];
  let query = "";
  const usage = { input: 0, output: 0 };

  for (let turn = 0; turn < MAX_TURNS; turn++) {
    const last = turn === MAX_TURNS - 1;
    const res = await getClient().messages.create({
      model: MODEL_FAST,
      max_tokens: 500,
      system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
      tools,
      // 마지막 턴에는 더 검색하지 말고 결과를 보고하게 함
      ...(last ? { tool_choice: { type: "tool" as const, name: REPORT.name } } : {}),
      messages,
    });
    usage.input += res.usage.input_tokens + (res.usage.cache_creation_input_tokens ?? 0) + (res.usage.cache_read_input_tokens ?? 0);
    usage.output += res.usage.output_tokens;
    messages.push({ role: "assistant", content: res.content });

    const uses = res.content.filter((b): b is Anthropic.Messages.ToolUseBlock => b.type === "tool_use");
    if (!uses.length) {
      const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("").trim();
      return { engine: "claude", query, answer: text || undefined, mails: lastFound, usage };
    }

    const results: Anthropic.Messages.ToolResultBlockParam[] = [];
    for (const u of uses) {
      if (u.name === REPORT.name) {
        const input = u.input as { mail_ids?: string[]; answer?: string };
        const mails = (input.mail_ids ?? []).map((id) => seen.get(id)).filter((m): m is MailSummary => !!m);
        return { engine: "claude", query, answer: input.answer, mails: mails.length || !(input.mail_ids ?? []).length ? mails : lastFound, usage };
      }
      try {
        const args = { ...(u.input as Record<string, unknown>) };
        if (u.name === "search_mail") args.max_results = Math.min(Number(args.max_results) || SEARCH_MAX, SEARCH_MAX);
        const r = await mcp.callTool({ name: u.name, arguments: args });
        let text = (r.content as { type: string; text?: string }[]).find((c) => c.type === "text")?.text ?? "";
        if (u.name === "search_mail" && !r.isError) {
          query = String(args.query ?? "");
          lastFound = parseToolResult<MailSummary[]>(r);
          lastFound.forEach((m) => seen.set(m.id, m));
          text = compactSearch(lastFound);
        }
        if (u.name === "read_mail" && !r.isError) {
          const m = parseToolResult<MailSummary & { body?: string; attachments?: { name: string }[] }>(r);
          if (!seen.has(m.id)) seen.set(m.id, m);
          text = compactRead(m);
        }
        results.push({ type: "tool_result", tool_use_id: u.id, content: text, is_error: !!r.isError });
      } catch (e) {
        results.push({ type: "tool_result", tool_use_id: u.id, content: e instanceof Error ? e.message : "도구 실행 실패", is_error: true });
      }
    }
    messages.push({ role: "user", content: results });
  }
  return { engine: "claude", query, mails: lastFound, usage };
}

// ── 규칙 기반: 질문 → Gmail 검색어 ───────────────────────────────────
const SENDER = /([가-힣A-Za-z]{2,12}?)\s?(?:팀장님|교수님|선생님|님|씨)?(?:이|가|께서|에서|한테서|에게서)?\s?(?:보낸|보내준|보내신|온)/;

export function questionToGmailQuery(question: string) {
  const p = parseMailQuery(question);
  const parts: string[] = [];
  let sender: string | undefined;
  if (p.sentByMe) parts.push("in:sent");
  else {
    sender = question.match(SENDER)?.[1];
    if (sender && /^(내가|제가|메일|최근|오늘|어제|이번|지난)$/.test(sender)) sender = undefined;
    if (sender) parts.push(`from:${sender}`);
  }
  if (p.from) parts.push(`after:${p.from.replace(/-/g, "/")}`);
  if (p.to) {
    const d = new Date(`${p.to}T00:00:00`);
    d.setDate(d.getDate() + 1);
    parts.push(`before:${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getDate()).padStart(2, "0")}`);
  }
  if (p.hasAttachment) parts.push("has:attachment");
  const keywords = p.keywords.filter((k) => !sender || !k.includes(sender));
  parts.push(...keywords);
  return { query: parts.join(" ") || "in:inbox", label: [p.periodLabel, p.sentByMe ? "내가 보낸" : sender ? `${sender}님이 보낸` : null, p.hasAttachment ? "첨부파일 있는" : null, keywords.length ? `'${keywords.join(" ")}' 관련` : null].filter(Boolean).join(" · ") };
}

export async function runRuleMailSearch(mcp: Client, question: string): Promise<MailAgentResult & { label: string }> {
  const { query, label } = questionToGmailQuery(question);
  const r = await mcp.callTool({ name: "search_mail", arguments: { query, max_results: 8 } });
  return { engine: "rule", query, label, mails: parseToolResult<MailSummary[]>(r), usage: { input: 0, output: 0 } };
}
