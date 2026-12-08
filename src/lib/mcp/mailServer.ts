import "server-only";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { z } from "zod";
import type { MailDetail, MailSummary } from "@/types";

/**
 * 메일 MCP 서버
 *
 * AI는 메일함에 직접 접근하지 않고, 이 서버가 공개한 두 가지 도구만 쓸 수 있음.
 *   search_mail : 검색어로 찾기 → 제목·보낸 사람·날짜·미리보기만 (본문 X → 토큰 절약)
 *   read_mail   : 메일 한 통 원문 (꼭 필요할 때만)
 * 둘 다 읽기 전용 — 보내기·삭제 도구는 없음.
 *
 * 메일 저장소(backend)는 갈아끼울 수 있음: 지금은 Gmail, 나중에 학교 그룹웨어(POP3S/IMAP).
 * 같은 프로세스 안에서 InMemoryTransport로 연결하므로 localhost에서도 동작.
 */

export interface MailBackend {
  name: string;
  search(query: string, max: number): Promise<MailSummary[]>;
  read(id: string): Promise<MailDetail>;
}

const json = (v: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(v) }] });

export function createMailServer(backend: MailBackend) {
  const server = new McpServer({ name: "dsu-mail", version: "1.0.0" });

  server.registerTool(
    "search_mail",
    {
      title: "메일 검색",
      description: `본인 ${backend.name} 메일함 검색. 본문 없이 id·보낸 사람·제목·날짜·미리보기만 준다. query는 Gmail 문법(from:, after:YYYY/MM/DD, before:, has:attachment, in:sent, 키워드).`,
      inputSchema: {
        query: z.string().describe("예: from:홍길동 after:2026/11/01 보고서"),
        max_results: z.number().int().min(1).max(20).optional(),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ query, max_results }) => json(await backend.search(query, max_results ?? 10)),
  );

  server.registerTool(
    "read_mail",
    {
      title: "메일 원문 읽기",
      description: "메일 한 통의 본문·첨부 목록. 본문이 꼭 필요할 때만.",
      inputSchema: { id: z.string() },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ id }) => json(await backend.read(id)),
  );

  return server;
}

/** 요청마다 메일 MCP 서버를 띄우고 클라이언트로 연결 (사용자 토큰이 요청마다 다르므로) */
export async function connectMailMcp(backend: MailBackend) {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const server = createMailServer(backend);
  const client = new Client({ name: "dsu-talk-ai", version: "1.0.0" });
  await server.connect(serverSide);
  await client.connect(clientSide);
  return {
    client,
    close: async () => {
      await client.close().catch(() => {});
      await server.close().catch(() => {});
    },
  };
}

/** MCP 도구 결과(text JSON) → 값 */
export function parseToolResult<T>(r: unknown): T {
  const res = r as { content?: { type: string; text?: string }[]; isError?: boolean };
  const text = res.content?.find((c) => c.type === "text")?.text ?? "null";
  if (res.isError) throw new Error(text);
  return JSON.parse(text) as T;
}
