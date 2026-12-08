"use client";

import { Cpu, Sparkles } from "lucide-react";

/** 답변 아래 작은 표시: 실제 Claude 답변인지, 규칙 기반 미리보기인지 + 실제 사용 토큰 */
export function AiEngineBadge({ engine, tokens }: { engine?: "claude" | "rule"; tokens?: { input: number; output: number } }) {
  if (engine === "claude") {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] text-slate-400">
        <Sparkles size={10} className="text-brand-500" /> Claude
        {tokens && ` · ${(tokens.input + tokens.output).toLocaleString()} 토큰 (입력 ${tokens.input} / 출력 ${tokens.output})`}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-[10px] text-slate-400">
      <Cpu size={10} /> 규칙 기반 미리보기 · AI 토큰 0
    </span>
  );
}
