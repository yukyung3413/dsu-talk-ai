/**
 * 시연용 출장 신청서를 교직원마다 만들기 (PDF + 이미지)
 *
 *   npm.cmd run make-trip-demo
 *
 * 로그인한 사람이 [시연용 가상 신청서] 를 내려받으면 본인 이름·부서·결재선이 들어간 파일이 나오도록
 * public/demo/trip/<교직원번호>.pdf / .png 를 만듭니다.
 * 출장 날짜는 "실행한 날 기준 다음 주 수·목"으로 잡히므로, 시연 전날이나 당일에 한 번 다시 실행하세요.
 *
 * 만드는 방법: HTML 서식을 그린 뒤 이 PC의 Chrome(또는 Edge)을 화면 없이 실행해 PDF·이미지로 저장
 * 모든 인물·부서·장소·금액은 가상입니다 (대회 서약 준수).
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { departments, staff } from "../src/data/mock";
import type { Staff } from "../src/types";

const BROWSERS = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
].filter((p): p is string => !!p);
const browser = BROWSERS.find((p) => existsSync(p));
if (!browser) {
  console.error("Chrome이나 Edge를 찾지 못했어요. CHROME_PATH 환경변수로 경로를 알려 주세요.");
  process.exit(1);
}

const OUT = resolve("public/demo/trip");
mkdirSync(OUT, { recursive: true });
const TMP = join(tmpdir(), "dsu-trip-demo");
mkdirSync(TMP, { recursive: true });

// ── 날짜: 실행한 날 기준 다음 주 수요일~목요일 ──
const WD = "일월화수목금토";
const pad = (n: number) => String(n).padStart(2, "0");
const now = new Date();
const thisMon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
const d1 = new Date(thisMon.getFullYear(), thisMon.getMonth(), thisMon.getDate() + 9); // 다음 주 수
const d2 = new Date(d1.getFullYear(), d1.getMonth(), d1.getDate() + 1); // 다음 주 목
const written = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
const approved = now;
const long = (d: Date) => `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일(${WD[d.getDay()]})`;
const dot = (d: Date) => `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`;
const short = (d: Date) => `${pad(d.getMonth() + 1)}.${pad(d.getDate())}(${WD[d.getDay()]})`;

const deptName = (id: string) => departments.find((d) => d.id === id)?.name ?? "";
const HEADS: Record<string, string> = { d1: "정태호 (기획처장)", d2: "윤미경 (교무처장)", d3: "한상우 (학생처장)", d4: "서동진 (총무처장)", d5: "최영란 (사업단장)", d6: "박성호 (사업단장)", d7: "김도현 (학과장)", d8: "박은정 (학과장)" };

/** 부서별 출장 내용 (사업단은 학생 실습 인솔, 그 밖의 부서는 성과공유회 참석) */
function tripOf(p: Staff, companion?: Staff) {
  const withWho = companion ? companion.name : "단독";
  if (p.departmentId === "d5" || p.departmentId === "d6") {
    return {
      place: "창원 스마트팩토리 실습센터 (경남 창원시 성산구)",
      purpose: "「스마트팩토리 데이터 분석 실습」 운영 및 참여 학생 인솔",
      transport: "관용차량 (버스 1대)",
      companion: `${companion ? `${companion.name} 외 ` : ""}학생 28명`,
      rows: [
        [`${short(d1)} 13:00`, "집결 및 인원 확인 후 출발", "본관 앞"],
        [`${short(d1)} 15:00`, "생산설비 센서 데이터 수집 실습", "실습센터 2층"],
        [`${short(d1)} 18:00`, "숙소 체크인 및 석식", "인근 숙소"],
        [`${short(d2)} 09:00`, "불량 예측 모델 만들기 실습", "실습센터 2층"],
        [`${short(d2)} 13:00`, "결과 발표 및 수료 평가", "실습센터 세미나실"],
        [`${short(d2)} 16:00`, "복귀 및 해산", "본관 앞"],
      ],
      costs: [
        ["교통비", "관용차량 이용", 0],
        ["숙박비", `교직원 ${companion ? 2 : 1}명 × 1박`, companion ? 140000 : 70000],
        ["식비", `교직원 ${companion ? 2 : 1}명 × 3식`, companion ? 60000 : 30000],
      ] as [string, string, number][],
      note: "※ 학생 교육비·숙박비는 사업 교육운영비에서 별도 집행",
    };
  }
  const n = companion ? 2 : 1;
  return {
    place: "대구 엑스코 (대구 북구 엑스코로)",
    purpose: "「2026 지역혁신 성과공유회」 참석 및 우수사례 발표",
    transport: "KTX (부산역 ↔ 동대구역)",
    companion: withWho,
    rows: [
      [`${short(d1)} 09:30`, "부산역 출발 (KTX)", "부산역"],
      [`${short(d1)} 13:00`, "성과공유회 개회 및 기조 발표", "엑스코 컨벤션홀"],
      [`${short(d1)} 15:30`, "분과 세션 · 우수사례 발표", "엑스코 회의실 2"],
      [`${short(d1)} 18:00`, "숙소 체크인", "인근 숙소"],
      [`${short(d2)} 10:00`, "기관 간 협력 간담회", "엑스코 회의실 5"],
      [`${short(d2)} 15:00`, "동대구역 출발 · 복귀", "동대구역"],
    ],
    costs: [
      ["교통비", `KTX 왕복 ${n}명`, 47600 * n],
      ["숙박비", `교직원 ${n}명 × 1박`, 70000 * n],
      ["식비", `교직원 ${n}명 × 3식`, 30000 * n],
    ] as [string, string, number][],
    note: "※ 성과공유회 등록비는 주최 측 부담",
  };
}

function approvalLine(p: Staff) {
  const lead = staff.find((s) => s.departmentId === p.departmentId && s.position === "팀장" && s.id !== p.id); // 본인이 팀장이면 검토 단계 생략
  const acct = p.name === "권나연" ? staff.find((s) => s.name === "장서윤")! : staff.find((s) => s.name === "권나연")!;
  return [
    ["기안", `${p.name} (${p.position})`, "상신", `${dot(written)} 09:12`],
    ...(lead ? [["검토", `${lead.name} (${lead.position})`, "승인", `${dot(written)} 14:05`]] : []),
    ["협조", `${acct.name} (${acct.name === "권나연" ? "회계 담당" : acct.position})`, "승인", `${dot(written)} 16:40`],
    ["결재", HEADS[p.departmentId] ?? "부서장", "승인", `${dot(approved)} 10:21`],
  ];
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function html(p: Staff, docNo: string) {
  const companion = staff.find((s) => s.departmentId === p.departmentId && s.id !== p.id && s.position !== "팀장");
  const t = tripOf(p, companion);
  const total = t.costs.reduce((n, c) => n + c[2], 0);
  const won = (n: number) => n.toLocaleString("ko-KR");
  const sec = (n: number, title: string) => `<h2><span class="num">${n}</span>${title}</h2>`;
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>
  @page { size: 820px 1160px; margin: 0; } /* A4 비율, 화면 캡처와 같은 크기 */
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: "Noto Sans KR", "Malgun Gothic", sans-serif; color: #1f2937; width: 820px; padding: 26px 70px 16px; font-size: 13.5px; background: #fff; }
  .top { display: flex; justify-content: space-between; font-size: 11px; color: #6b7280; padding-bottom: 10px; border-bottom: 2px solid #1e3a5f; }
  .top .demo { color: #b91c1c; }
  .head { display: flex; justify-content: space-between; align-items: center; margin: 18px 0 8px; }
  h1 { font-size: 26px; font-weight: 800; color: #1e3a5f; }
  .sub { font-size: 12px; color: #6b7280; margin-top: 4px; }
  .stamp { border: 1.5px solid #15803d; color: #15803d; border-radius: 999px; padding: 6px 16px; font-weight: 800; font-size: 14px; background: #f0fdf4; }
  h2 { display: flex; align-items: center; gap: 8px; font-size: 14.5px; font-weight: 800; color: #1e3a5f; margin: 13px 0 5px; }
  .num { width: 21px; height: 21px; border-radius: 50%; background: #1e3a5f; color: #fff; font-size: 11px; display: inline-flex; align-items: center; justify-content: center; }
  table { width: 100%; border-collapse: collapse; border-top: 1.5px solid #cbd5e1; }
  td, th { padding: 4.5px 10px; border-bottom: 1px solid #e2e8f0; text-align: left; vertical-align: top; }
  th { background: #f1f5f9; font-weight: 700; }
  .k { width: 97px; background: #f8fafc; color: #64748b; font-size: 12.5px; }
  .r { text-align: right; }
  .ok { color: #15803d; font-weight: 700; }
  .note { font-size: 11px; color: #6b7280; margin-top: 6px; }
  .foot { margin-top: 10px; padding-top: 8px; border-top: 1px dashed #cbd5e1; font-size: 10.5px; color: #9ca3af; }
  </style></head><body>
  <div class="top"><span>문서번호 ${docNo} · 작성일 ${dot(written)}</span><span class="demo">DSU Talk AI 시연용 가상 문서</span></div>
  <div class="head"><div><h1>출장 신청서</h1><div class="sub">업무 출장 승인 요청 · 결재 완료본</div></div><div class="stamp">승인 완료</div></div>
  ${sec(1, "신청자 정보")}
  <table><tr><td class="k">신청자</td><td>${esc(p.name)}</td><td class="k">직위</td><td>${esc(p.position)}</td></tr>
  <tr><td class="k">부서</td><td colspan="3">${esc(deptName(p.departmentId))}</td></tr></table>
  ${sec(2, "출장 정보")}
  <table><tr><td class="k">출장 기간</td><td colspan="3">${long(d1)} ~ ${long(d2)} · 1박 2일</td></tr>
  <tr><td class="k">출장지</td><td colspan="3">${esc(t.place)}</td></tr>
  <tr><td class="k">출장 목적</td><td colspan="3">${esc(t.purpose)}</td></tr>
  <tr><td class="k">이동 수단</td><td>${esc(t.transport)}</td><td class="k">동행</td><td>${esc(t.companion)}</td></tr></table>
  ${sec(3, "세부 일정")}
  <table><tr><th style="width:150px">일시</th><th>내용</th><th style="width:170px">장소</th></tr>
  ${t.rows.map((r) => `<tr><td>${r[0]}</td><td>${esc(r[1])}</td><td>${esc(r[2])}</td></tr>`).join("")}</table>
  ${sec(4, "경비 계획")}
  <table><tr><th style="width:130px">항목</th><th>산출 내역</th><th class="r">금액(원)</th></tr>
  ${t.costs.map((c) => `<tr><td>${c[0]}</td><td>${esc(c[1])}</td><td class="r">${won(c[2])}</td></tr>`).join("")}
  <tr><td><b>합계</b></td><td></td><td class="r"><b>${won(total)}</b></td></tr></table>
  <div class="note">${t.note}</div>
  ${sec(5, "결재 이력")}
  <table><tr><th style="width:90px">단계</th><th>결재자</th><th style="width:90px">처리</th><th style="width:150px">처리 일시</th></tr>
  ${approvalLine(p).map((r) => `<tr><td>${r[0]}</td><td>${esc(r[1])}</td><td class="${r[2] === "승인" ? "ok" : ""}">${r[2]}</td><td>${r[3]}</td></tr>`).join("")}</table>
  <div class="foot">※ 이 문서는 DSU AI 챌린지 2026 「DSU Talk AI」 시연을 위해 만든 가상 문서입니다. 인물·부서·장소·일정·금액은 모두 가상이며 실제와 관련이 없습니다.</div>
  </body></html>`;
}

function run(args: string[]) {
  execFileSync(browser!, ["--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check", `--user-data-dir=${join(TMP, "profile")}`, ...args], { stdio: "ignore", timeout: 60_000 });
}

let i = 0;
for (const p of staff) {
  const docNo = `SFI-${d1.getFullYear()}-${String(127 + i++).padStart(4, "0")}`;
  const page = join(TMP, `${p.employeeNo}.html`);
  writeFileSync(page, html(p, docNo), "utf8");
  const url = `file:///${page.replace(/\\/g, "/")}`;
  run(["--no-pdf-header-footer", `--print-to-pdf=${join(OUT, `${p.employeeNo}.pdf`)}`, url]);
  run(["--hide-scrollbars", "--force-device-scale-factor=2", "--window-size=820,1160", `--screenshot=${join(OUT, `${p.employeeNo}.png`)}`, url]);
  console.log(`✓ ${p.employeeNo} ${p.name} (${deptName(p.departmentId)}) · ${docNo}`);
}

// 예전 공용 파일 경로도 이유경(시연 주인공) 신청서로 맞춰 둠
const hero = staff.find((s) => s.name === "이유경");
if (hero) {
  copyFileSync(join(OUT, `${hero.employeeNo}.pdf`), resolve("public/demo/trip-demo.pdf"));
  copyFileSync(join(OUT, `${hero.employeeNo}.png`), resolve("public/demo/trip-demo.png"));
}
rmSync(TMP, { recursive: true, force: true });
console.log(`\n✅ ${staff.length}명 출장 신청서 완료 · 출장 기간 ${long(d1)} ~ ${long(d2)}`);
