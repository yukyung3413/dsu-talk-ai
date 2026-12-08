/**
 * 서버가 켜질 때(npm run start) 한 번 실행 — 빌드 결과물 속 자리표시 글자를 실제 환경변수 값으로 바꿈
 *
 * 배포 플랫폼이 빌드 때는 환경변수를 주지 않고 실행할 때만 주는 경우를 위한 장치입니다.
 * (src/lib/supabase/config.ts 참고) 바꿀 값은 브라우저에 원래 공개되는 Supabase 주소·공개 키뿐이며,
 * 비밀 키(SUPABASE_SECRET_KEY, ANTHROPIC_API_KEY 등)는 여기서 다루지 않습니다.
 */
import { readdirSync, readFileSync, statSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const values = {
  __RUNTIME_SUPABASE_URL__: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  __RUNTIME_SUPABASE_KEY__: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
};

const root = ".next";
if (!existsSync(root)) {
  console.log("[inject-runtime-env] .next 폴더가 없어 건너뜁니다 (먼저 npm run build)");
  process.exit(0);
}
if (!values.__RUNTIME_SUPABASE_URL__ || !values.__RUNTIME_SUPABASE_KEY__) {
  console.log("[inject-runtime-env] Supabase 환경변수가 없어 프로토타입 모드로 실행됩니다");
}

// 값에 따옴표·역슬래시가 들어가도 JS 문자열이 깨지지 않게
const safe = (v) => v.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/'/g, "\\'");
const keys = Object.keys(values);
let changed = 0;

function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (name === "cache" || name === "dev") continue; // 개발 서버(next dev) 폴더는 건드리지 않음
    const st = statSync(p);
    if (st.isDirectory()) walk(p);
    else if (/\.(js|mjs|cjs|html|json|rsc|body|meta)$/.test(name)) {
      const text = readFileSync(p, "utf8");
      if (!keys.some((k) => text.includes(k))) continue;
      let out = text;
      for (const k of keys) out = out.split(k).join(safe(values[k]));
      writeFileSync(p, out);
      changed++;
    }
  }
}
walk(root);
console.log(`[inject-runtime-env] 파일 ${changed}개에 Supabase 설정 반영`);
