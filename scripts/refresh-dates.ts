/**
 * 시연용 날짜 새로고침 — 시연 당일(또는 전날) 한 번 실행하세요
 *
 *   npm.cmd run refresh-dates
 *
 * seed 때 "오늘 기준 며칠 전/후"로 넣은 날짜는 DB에 그날 날짜로 고정됩니다.
 * 시간이 지나면 커뮤니티 모집글이 '마감'으로 바뀌고, "이번 주 메일" 검색 결과가 비게 되므로
 * 아래 날짜만 실행한 날 기준으로 다시 계산해 덮어씁니다. (다른 데이터·대화·신청자는 건드리지 않음)
 *
 *  - 커뮤니티 게시글: 작성일, 모집 마감일
 *  - 시연용 메일: 보낸 날짜
 */
import { readFileSync, existsSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { mails, posts } from "../src/data/mock";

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
  console.error("❌ .env.local 에 NEXT_PUBLIC_SUPABASE_URL 과 SUPABASE_SECRET_KEY 가 필요합니다.");
  process.exit(1);
}
const admin = createClient(url, secret, { auth: { autoRefreshToken: false, persistSession: false } });

async function main() {
  console.log(`오늘(${new Date().toLocaleDateString("ko-KR")}) 기준으로 시연용 날짜를 다시 계산합니다.`);

  let n = 0;
  for (const p of posts) {
    const { error } = await admin.from("posts").update({ created_at: p.createdAt, deadline: p.recruit?.deadline ?? null }).eq("id", p.id);
    if (error) throw new Error(`게시글 ${p.id} 갱신 실패: ${error.message}`);
    n++;
    if (p.recruit) console.log(`   ✓ ${p.title} → 마감 ${p.recruit.deadline}`);
  }
  console.log(`   게시글 ${n}건`);

  let m = 0;
  for (const mail of mails) {
    const { error } = await admin.from("mails").update({ sent_on: mail.date }).eq("id", mail.id);
    if (error) throw new Error(`메일 ${mail.id} 갱신 실패: ${error.message}`);
    m++;
  }
  console.log(`   ✓ 시연용 메일 ${m}건 날짜`);
  console.log("\n✅ 완료! 브라우저에서 Ctrl+Shift+R 로 새로고침하세요.");
}

main().catch((e) => {
  console.error("\n❌ 오류:", e instanceof Error ? e.message : e);
  process.exit(1);
});
