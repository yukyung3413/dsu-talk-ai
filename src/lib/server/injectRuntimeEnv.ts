/**
 * 빌드 결과물(.next) 속 자리표시 글자(__RUNTIME_SUPABASE_…__)를 실제 환경변수 값으로 바꿈
 * - 서버가 켜질 때 instrumentation.ts가 한 번 호출 (어떤 명령으로 서버를 켜든 실행됨)
 * - 바꾸는 값은 브라우저에 원래 공개되는 Supabase 주소·공개 키뿐 (비밀 키는 다루지 않음)
 * - process.env["NEXT_PUBLIC_" + …]처럼 이름을 조립해서 읽어야 빌드 때 값으로 굳지 않음
 */
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const env = (name: string) => process.env[`NEXT_PUBLIC_${name}`] ?? "";

export function injectRuntimeEnv() {
  const values: Record<string, string> = {
    __RUNTIME_SUPABASE_URL__: env("SUPABASE_URL"),
    __RUNTIME_SUPABASE_KEY__: env("SUPABASE_PUBLISHABLE_KEY") || env("SUPABASE_ANON_KEY"),
  };
  const root = join(process.cwd(), ".next");
  if (!existsSync(root)) return 0;
  const keys = Object.keys(values);
  const safe = (v: string) => v.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/'/g, "\\'");
  let changed = 0;
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      if (name === "cache" || name === "dev") continue;
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(js|mjs|cjs|html|json|rsc|body|meta)$/.test(name)) {
        const text = readFileSync(p, "utf8");
        if (!keys.some((k) => text.includes(k))) continue;
        let out = text;
        for (const k of keys) out = out.split(k).join(safe(values[k]));
        writeFileSync(p, out);
        changed++;
      }
    }
  };
  walk(root);
  return changed;
}
