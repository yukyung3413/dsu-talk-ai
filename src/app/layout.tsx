import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "DSU Talk AI · 동서대학교 AI 사내 메신저",
  description: "AI 업무비서가 탑재된 동서대학교 교직원 전용 메신저 (DSU AI 챌린지 2026)",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <head>
        {/* 한글 웹폰트: Pretendard (CDN). 오프라인이면 시스템 폰트로 대체됩니다. */}
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
