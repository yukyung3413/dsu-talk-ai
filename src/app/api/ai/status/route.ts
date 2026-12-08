import { connection, NextResponse } from "next/server";
import { isClaudeEnabled, MODEL_FAST, MODEL_SMART } from "@/lib/server/claude";

/** 화면에서 "실제 AI / 미리보기" 표시를 정하기 위한 상태 확인 (키 값은 절대 반환하지 않음) */
export async function GET() {
  await connection(); // 빌드 때 미리 만들지 않고 요청마다 .env 값을 확인
  return NextResponse.json({ claude: isClaudeEnabled(), fast: MODEL_FAST, smart: MODEL_SMART });
}
