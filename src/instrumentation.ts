/**
 * 서버가 켜질 때 한 번 실행 (Next.js 규칙 파일)
 * 배포 플랫폼이 빌드 때 환경변수를 주지 않는 경우, 빌드 결과물 속 Supabase 자리표시 값을
 * 실행할 때 받은 실제 값으로 바꿔 넣음 → 브라우저가 DB에 연결됨 (src/lib/supabase/config.ts 참고)
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV !== "production") return;
  try {
    const { injectRuntimeEnv } = await import("./lib/server/injectRuntimeEnv");
    const n = injectRuntimeEnv();
    if (n) console.log(`[instrumentation] Supabase 설정을 파일 ${n}개에 반영`);
  } catch (e) {
    console.error("[instrumentation] Supabase 설정 반영 실패", e);
  }
}
