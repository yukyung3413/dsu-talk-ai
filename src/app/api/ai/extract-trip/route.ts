import { NextResponse } from "next/server";
import { extractText, getDocumentProxy } from "unpdf";
import { callStructured, friendlyError, isClaudeEnabled, MODEL_FAST } from "@/lib/server/claude";
import { parseTripText, type TripFields } from "@/lib/tripParse";


/**
 * 결재 완료된 출장 신청서 → 출장 정보 추출
 *  - PDF: 서버에서 글자를 먼저 뽑아 텍스트만 AI에 보냄 (PDF 원본을 보내는 것보다 토큰이 훨씬 적음)
 *         API 키가 없으면 규칙(정규식)으로 추출
 *  - 이미지(캡처): AI가 이미지를 직접 읽음 (API 키 필요)
 */

const SYSTEM = `결재 완료된 출장 신청서에서 출장 정보를 뽑는다.
- 문서에 적힌 값만 쓴다. 없는 값은 비워 둔다. 추측하지 않는다.
- 날짜는 YYYY-MM-DD 형식으로 바꾼다.
- approved는 문서에 결재·승인 완료 표시가 있을 때만 true.`;

const SCHEMA = {
  type: "object",
  properties: {
    applicant: { type: "string", description: "신청자 이름" },
    department: { type: "string" },
    start: { type: "string", description: "출장 시작일 YYYY-MM-DD" },
    end: { type: "string", description: "출장 종료일 YYYY-MM-DD" },
    location: { type: "string" },
    purpose: { type: "string" },
    kind: { type: "string", enum: ["출장", "교육", "외근"] },
    doc_no: { type: "string" },
    approved: { type: "boolean" },
  },
  required: ["start", "end", "location", "purpose", "approved"],
};

const MAX_BYTES = 8 * 1024 * 1024;

export async function POST(req: Request) {
  try {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return NextResponse.json({ error: "파일이 없습니다." }, { status: 400 });
    if (file.size > MAX_BYTES) return NextResponse.json({ error: "8MB 이하 파일만 올릴 수 있습니다." }, { status: 400 });
    const buf = new Uint8Array(await file.arrayBuffer());
    const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
    const isImage = /^image\/(png|jpeg|webp|gif)$/.test(file.type);

    if (isPdf) {
      const pdf = await getDocumentProxy(buf);
      const { text } = await extractText(pdf, { mergePages: true });
      const pageText = String(text).slice(0, 6000);
      if (!pageText.trim()) return NextResponse.json({ error: "PDF에서 글자를 찾지 못했습니다. 스캔본이면 이미지로 올려 주세요." }, { status: 422 });

      if (!isClaudeEnabled()) {
        return NextResponse.json({ engine: "rule", fields: parseTripText(pageText), chars: pageText.length });
      }
      const r = await callStructured<TripFields>({
        model: MODEL_FAST,
        system: SYSTEM,
        content: `[출장 신청서 내용]\n${pageText}`,
        toolName: "trip_fields",
        toolDescription: "출장 정보",
        schema: SCHEMA,
        maxTokens: 600,
      });
      return NextResponse.json({ engine: "claude", fields: r.data, usage: r.usage, model: r.model, chars: pageText.length });
    }

    if (isImage) {
      if (!isClaudeEnabled()) {
        return NextResponse.json({ error: "이미지(캡처) 인식은 Claude API 키를 연결하면 사용할 수 있어요. 지금은 PDF로 올려 주세요." }, { status: 422 });
      }
      const r = await callStructured<TripFields>({
        model: MODEL_FAST,
        system: SYSTEM,
        content: [
          { type: "image", source: { type: "base64", media_type: file.type as "image/png", data: Buffer.from(buf).toString("base64") } },
          { type: "text", text: "이 출장 신청서에서 출장 정보를 뽑아 줘." },
        ],
        toolName: "trip_fields",
        toolDescription: "출장 정보",
        schema: SCHEMA,
        maxTokens: 600,
      });
      return NextResponse.json({ engine: "claude", fields: r.data, usage: r.usage, model: r.model });
    }

    return NextResponse.json({ error: "PDF 또는 이미지(PNG·JPG) 파일만 올릴 수 있어요." }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ error: friendlyError(e) }, { status: 502 });
  }
}
