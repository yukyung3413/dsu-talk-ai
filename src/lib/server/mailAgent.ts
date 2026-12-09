import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { getClient, MODEL_FAST } from "./claude";
import { parseToolResult } from "@/lib/mcp/mailServer";
import { parseMailQuery } from "@/lib/mailSearch";
import { staff } from "@/data/mock";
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

/*
 * 토큰 절약 (대표 기능 1회 3,000토큰 이내 목표)
 *  - 첫 검색은 규칙으로 만든 검색어로 앱이 먼저 해서 결과를 같이 보냄 → 대부분 AI 호출 1번으로 끝
 *    (AI가 검색부터 하면 호출마다 도구 설명·대화가 다시 실려 2~3배가 됨)
 *  - AI는 결과가 부족할 때만 다시 검색, 내용을 물을 때만 원문 1통 읽기 / 최대 2번, 마지막엔 보고 강제
 *  - 도구 결과는 한 줄 요약, 보낸 사람은 이름만, 원문은 앞부분만
 */
const SYSTEM = `메일 비서. 사용자 본인 메일함을 도구로 조회한다.
- 첫 메시지에 앱이 먼저 검색한 결과가 있다. 질문에 맞으면 바로 report_results.
- 맞는 메일이 없을 때만 search_mail 1번(이름은 from:이름, "내가 보낸"은 in:sent, 조건은 줄여서).
- 내용을 물으면 앱이 원문 1통도 붙여 준다. 그 메일이 아닐 때만 read_mail 1통.
- report_results: 메일 id와 한두 문장 답. 메일에 없는 내용은 지어내지 않는다.`;

const MAX_TURNS = 2; // 앱 검색 → AI(필요하면 검색·읽기 1번) → AI 보고. 최악의 경우도 약 3,000토큰
const SEARCH_MAX = 6;

/** 내용을 묻는 질문 / 목록을 원하는 질문 */
const CONTENT_Q = /(언제|어디|얼마|몇|기준|마감일|금액|누구|무엇|뭐|어떻게|내용|알려)/;
const LIST_Q = /(찾아|보여|목록|리스트|모두|전부)/;
/** 질문 단어가 제목·미리보기에 얼마나 들어 있는지 (원문을 열 메일 고르기) */
const score = (m: MailSummary, words: string[]) => words.reduce((n, w) => n + (m.subject.includes(w.slice(0, 2)) ? 2 : 0) + (m.snippet.includes(w.slice(0, 2)) ? 1 : 0), 0);

/** "홍길동 <hong@x.com>" → "홍길동" (토큰 절약) */
const shortName = (from: string) => from.replace(/\s*<[^>]*>\s*/, "").replace(/^"|"$/g, "").trim() || from;

/** Claude에게 보낼 도구 결과를 짧게 (화면용 원본은 그대로 보관) */
const compactSearch = (list: MailSummary[]) =>
  list.length
    ? list.map((m) => `${m.id} | ${m.sent ? "보냄" : shortName(m.from)} | ${m.date.slice(5)} | ${m.subject.slice(0, 50)}${m.hasAttachment ? " 📎" : ""} | ${m.snippet.slice(0, 40)}`).join("\n")
    : "결과 없음";
const compactRead = (m: MailSummary & { body?: string; attachments?: { name: string }[] }) =>
  `${m.subject} (${shortName(m.from)}, ${m.date})${m.attachments?.length ? `\n첨부: ${m.attachments.map((a) => a.name).join(", ")}` : ""}\n${(m.body ?? m.snippet).replace(/\s+/g, " ").slice(0, 800)}`;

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
  const seen = new Map<string, MailSummary>();
  let lastFound: MailSummary[] = [];
  const usage = { input: 0, output: 0 };

  // 1) 앱이 먼저 검색 (규칙으로 만든 Gmail 검색어) — 결과를 첫 메시지에 붙여 AI 호출 횟수를 줄임
  let query = questionToGmailQuery(question).query;
  try {
    const r = await mcp.callTool({ name: "search_mail", arguments: { query, max_results: SEARCH_MAX } });
    if (!r.isError) {
      lastFound = parseToolResult<MailSummary[]>(r);
      lastFound.forEach((m) => seen.set(m.id, m));
    }
  } catch {
    /* 첫 검색 실패 → AI가 직접 검색 */
  }
  // 2) 내용을 묻는 질문("언제야?", "얼마야?")이면 가장 맞는 메일 1통 원문도 앱이 먼저 열어서 붙임
  //    → AI가 읽기 도구를 부르느라 한 번 더 호출하지 않아도 됨
  let opened = "";
  if (CONTENT_Q.test(question) && !LIST_Q.test(question) && lastFound.length) {
    const words = question.replace(/[?.!,]/g, " ").split(/\s+/).filter((w) => w.length >= 2);
    const best = [...lastFound].sort((a, b) => score(b, words) - score(a, words))[0];
    try {
      const r = await mcp.callTool({ name: "read_mail", arguments: { id: best.id } });
      if (!r.isError) opened = `\n\n[가장 관련 있어 보이는 메일 원문 · ${best.id}]\n${compactRead(parseToolResult<MailSummary & { body?: string; attachments?: { name: string }[] }>(r))}`;
    } catch {
      /* 못 열면 AI가 필요할 때 read_mail */
    }
  }
  const messages: Anthropic.Messages.MessageParam[] = [
    { role: "user", content: `오늘: ${today}\n질문: ${question}\n\n[앱이 먼저 검색한 결과 · 검색어: ${query}]\n${compactSearch(lastFound)}${opened}` },
  ];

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
// "신동현 팀장이 보낸", "권나연님이 보내준", "황태민 교수님께서 보내신" → 이름만
const SENDER = /([가-힣A-Za-z]{2,12}?)\s?(?:팀장|교수|조교수|선생|주무관|연구원|책임연구원|조교|처장|단장|학과장)?\s?(?:님|씨)?(?:이|가|께서|에서|한테서|에게서)?\s?(?:보낸|보내준|보내신|온)/;

export function questionToGmailQuery(question: string) {
  const p = parseMailQuery(question);
  const parts: string[] = [];
  let sender: string | undefined;
  if (p.sentByMe) parts.push("in:sent");
  else {
    sender = question.match(SENDER)?.[1];
    // 교직원 이름이면 그대로, 아니면 "이번 주에 온"의 '주에' 같은 오인식을 걸러냄
    const known = sender && staff.some((s) => s.name === sender);
    if (sender && !known && (/^(내가|제가|메일|최근|오늘|어제|이번|지난|주에|달에|요즘)$/.test(sender) || /에$/.test(sender) || sender.length < 2)) sender = undefined;
    if (sender) parts.push(`from:${sender}`);
  }
  if (p.from) parts.push(`after:${p.from.replace(/-/g, "/")}`);
  if (p.to) {
    const d = new Date(`${p.to}T00:00:00`);
    d.setDate(d.getDate() + 1);
    parts.push(`before:${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getDate()).padStart(2, "0")}`);
  }
  if (p.hasAttachment) parts.push("has:attachment");
  // Gmail은 검색어를 모두 포함한 메일만 찾음 → "보내준", "언제야" 같은 말이 남으면 0건이 됨
  //  → 동사·의문사를 빼고, 끝의 조사를 떼고, 핵심어 2개까지만
  const keywords = p.keywords
    .filter((k) => (!sender || !k.includes(sender)) && !/^(보낸|보내준|보내신|보내온|온|받은|왔던|있는|언제|어디|얼마|무엇|뭐|누구|몇|어떻게|알려|찾아|보여)/.test(k))
    .map((k) => k.replace(/(이|가|은|는|을|를|의|도|야|요|에서|으로|로)$/, ""))
    .filter((k) => k.length >= 2)
    .slice(0, 2);
  parts.push(...keywords);
  return { query: parts.join(" ") || "in:inbox", label: [p.periodLabel, p.sentByMe ? "내가 보낸" : sender ? `${sender}님이 보낸` : null, p.hasAttachment ? "첨부파일 있는" : null, keywords.length ? `'${keywords.join(" ")}' 관련` : null].filter(Boolean).join(" · ") };
}

export async function runRuleMailSearch(mcp: Client, question: string): Promise<MailAgentResult & { label: string }> {
  const { query, label } = questionToGmailQuery(question);
  const r = await mcp.callTool({ name: "search_mail", arguments: { query, max_results: 8 } });
  return { engine: "rule", query, label, mails: parseToolResult<MailSummary[]>(r), usage: { input: 0, output: 0 } };
}
