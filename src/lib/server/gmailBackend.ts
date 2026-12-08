import "server-only";
import type { MailBackend } from "@/lib/mcp/mailServer";
import { gmailLabel, gmailLabelId, gmailRead, gmailSearch } from "./gmail";

/**
 * Gmail을 메일 MCP 서버의 저장소로 연결
 *
 * GMAIL_LABEL이 설정돼 있으면 모든 검색에 label: 조건을 강제로 붙이고,
 * 원문 읽기도 그 라벨이 붙은 메일만 허용 → AI가 어떤 검색어를 써도 개인 메일에 닿지 않음.
 */
export function gmailBackend(token: string): MailBackend {
  const label = gmailLabel();
  const labelQuery = label ? `label:"${label.replace(/"/g, "")}"` : "";
  let labelId: Promise<string | null> | null = null;
  const requiredId = async () => {
    if (!label) return undefined;
    labelId ??= gmailLabelId(token, label);
    const id = await labelId;
    if (!id) throw new Error(`Gmail에 '${label}' 라벨이 없어요. Gmail에서 라벨을 만들고 시연용 메일에 붙여 주세요.`);
    return id;
  };

  return {
    name: label ? `Gmail('${label}' 라벨 메일만)` : "Gmail",
    search: async (q, max) => {
      await requiredId(); // 라벨이 없으면 안내 오류
      return gmailSearch(token, [labelQuery, q && `(${q})`].filter(Boolean).join(" "), max);
    },
    read: async (id) => gmailRead(token, id, 6000, await requiredId()),
  };
}
