/**
 * Supabase 주소·공개 키
 *
 * NEXT_PUBLIC_ 값은 원래 "빌드할 때" 코드에 박힙니다.
 * 그런데 배포 플랫폼(AX 플레이그라운드 등)은 빌드 때 환경변수를 넘겨주지 않고 실행할 때만 넘겨줌
 *  → 빌드 때 값이 없으면 자리표시 글자(__RUNTIME_…__)를 대신 넣어 두고,
 *    서버가 켜질 때 scripts/inject-runtime-env.mjs 가 실제 값으로 바꿔 넣습니다. (npm run start)
 * 로컬(.env.local)에서는 빌드 때 값이 있으므로 그대로 쓰입니다.
 */
const PLACEHOLDER = /^__RUNTIME_/;
const pick = (v: string | undefined) => (v && !PLACEHOLDER.test(v) ? v : undefined);

export const SUPABASE_URL = pick(process.env.NEXT_PUBLIC_SUPABASE_URL || "__RUNTIME_SUPABASE_URL__");
// 새 키 이름(publishable)을 우선 사용하고, 예전 anon 키 이름도 허용
export const SUPABASE_KEY = pick(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "__RUNTIME_SUPABASE_KEY__");
