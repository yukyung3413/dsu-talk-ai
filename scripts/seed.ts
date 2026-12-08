/**
 * 가상 데이터를 Supabase에 넣는 스크립트
 *
 *   npm run seed        (Windows PowerShell에서 막히면: npm.cmd run seed)
 *
 * 하는 일
 *  1. 가상 교직원 21명의 로그인 계정 생성 (이메일: 교직원번호@demo.dsu.ac.kr / 비밀번호: demo1234)
 *  2. 부서·교직원·채팅방·메시지·메일·대화추출 일정·게시판 적재 (이미 있으면 덮어씀)
 *
 * 필요한 값 (.env.local)
 *  NEXT_PUBLIC_SUPABASE_URL
 *  SUPABASE_SECRET_KEY   ← sb_secret_… (대시보드 Settings → API Keys). 절대 화면 코드나 GitHub에 올리지 마세요.
 *
 * ⚠️ 먼저 supabase/schema.sql 을 SQL Editor에서 실행해 두어야 합니다.
 */
import { readFileSync, existsSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { DEMO_PASSWORD, staff } from "../src/data/mock";
import { buildSeedRows, SEED_ORDER } from "./seed-rows";

// .env.local 읽기 (별도 라이브러리 없이)
function loadEnv(file = ".env.local") {
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
loadEnv();

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !secret) {
  console.error("❌ .env.local 에 NEXT_PUBLIC_SUPABASE_URL 과 SUPABASE_SECRET_KEY 를 넣어 주세요. (.env.local.example 참고)");
  process.exit(1);
}

const admin = createClient(url, secret, { auth: { autoRefreshToken: false, persistSession: false } });

async function findAllUsers() {
  const map = new Map<string, string>();
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    data.users.forEach((u) => u.email && map.set(u.email.toLowerCase(), u.id));
    if (data.users.length < 1000) break;
  }
  return map;
}

async function main() {
  console.log("1) 가상 교직원 로그인 계정 확인/생성");
  const existing = await findAllUsers();
  const authIds: Record<string, string> = {};
  for (const s of staff) {
    let uid = existing.get(s.email.toLowerCase());
    if (!uid) {
      const { data, error } = await admin.auth.admin.createUser({
        email: s.email,
        password: DEMO_PASSWORD,
        email_confirm: true,
        user_metadata: { name: s.name, staff_id: s.id },
      });
      if (error) throw new Error(`${s.name} 계정 생성 실패: ${error.message}`);
      uid = data.user.id;
      console.log(`   + ${s.name} (${s.email})`);
    } else {
      // 비밀번호를 데모용으로 맞춰 둠 (다시 실행해도 로그인 가능하도록)
      await admin.auth.admin.updateUserById(uid, { password: DEMO_PASSWORD });
    }
    authIds[s.id] = uid;
  }
  console.log(`   교직원 계정 ${staff.length}개 준비 완료`);

  console.log("2) 가상 데이터 적재");
  const rows = buildSeedRows(authIds) as Record<string, Record<string, unknown>[]>;
  const conflictKey: Record<string, string> = { room_members: "room_id,staff_id", post_applicants: "post_id,staff_id" };
  for (const table of SEED_ORDER) {
    const { error } = await admin.from(table).upsert(rows[table], { onConflict: conflictKey[table] ?? "id" });
    if (error) throw new Error(`${table} 적재 실패: ${error.message}`);
    console.log(`   ✓ ${table} ${rows[table].length}행`);
  }

  console.log("\n✅ 완료! npm run dev 로 실행한 뒤 교직원번호 90015 / 비밀번호 demo1234 (이유경)로 로그인해 보세요.");
}

main().catch((e) => {
  console.error("\n❌ 오류:", e instanceof Error ? e.message : e);
  if (String(e).includes("relation") || String(e).includes("schema cache")) {
    console.error("   → supabase/schema.sql 을 SQL Editor에서 먼저 실행했는지 확인하세요.");
  }
  process.exit(1);
});
