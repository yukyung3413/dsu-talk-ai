# Supabase 연결 가이드

`.env.local` 파일이 없으면 지금처럼 **프로토타입 모드**(브라우저 저장)로 동작합니다.
아래 순서대로 설정하면 **Supabase 모드**로 바뀌어, 여러 PC에서 실시간으로 대화할 수 있습니다.

## 1. 프로젝트 만들기
1. https://supabase.com 에 가입하고 **New project** 를 누릅니다.
2. 이름은 `dsu-talk-ai`, 지역(Region)은 **Northeast Asia (Seoul)** 를 고릅니다.
3. Database Password 는 따로 적어 두세요. 이 앱에서는 쓰지 않지만 잃어버리면 곤란합니다.
4. 생성이 끝날 때까지 1~2분 기다립니다.

## 2. 테이블 만들기 (스키마)
1. 왼쪽 메뉴 **SQL Editor** → **New query**
2. 프로젝트 폴더의 `supabase/schema.sql` 파일 내용을 **전부 복사해서 붙여 넣고** **Run**
3. 아래쪽에 `Success. No rows returned` 가 나오면 성공입니다.

> **이번 버전에서 테이블이 추가됐습니다**(알림·고정·게시판·인수인계 등). 이미 예전 schema.sql을 실행했다면 새 파일로 **한 번 더 실행**하고 4번(seed)도 다시 하세요.
>
> 여러 번 실행해도 되지만, 실행할 때마다 **데이터가 초기화**됩니다. 그 뒤에는 4번(seed)을 다시 하세요.

## 3. 키 복사해서 `.env.local` 만들기
1. 프로젝트 화면 위쪽의 **Connect** 버튼을 누르거나, **Project Settings → API Keys** 로 갑니다.
2. 아래 세 가지 값을 확인합니다.
   - **Project URL**: `https://xxxx.supabase.co`
   - **Publishable key**: `sb_publishable_…` (브라우저용, 공개돼도 RLS로 보호됨)
   - **Secret key**: `sb_secret_…` (모든 권한. **절대 공유·GitHub 업로드 금지**)
   - 예전 프로젝트라 `anon` / `service_role` 키만 보이면 그것을 써도 됩니다.
3. 프로젝트 폴더의 `.env.local.example` 을 복사해서 이름을 **`.env.local`** 로 바꾸고 값을 채웁니다.

```
NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_…
SUPABASE_SECRET_KEY=sb_secret_…
```

## 4. 가상 데이터 넣기 (seed)
VS Code 터미널에서:
```
npm install          (처음 한 번 — 이번 버전에 새 라이브러리가 추가됨)
npm run seed         (PowerShell에서 막히면 npm.cmd run seed)
```
`✅ 완료!` 가 나오면 성공입니다. 가상 교직원 21명의 로그인 계정과 대화·메일·일정이 들어갑니다.

## 5. (마지막) Claude API 키 넣기
DB 연결과 화면 확인이 끝난 뒤에 넣으세요. 키가 없어도 앱은 규칙 기반 AI로 동작합니다.
1. `.env.local` 맨 아래에 `ANTHROPIC_API_KEY=sk-ant-…` 한 줄을 추가 (채팅·GitHub에 붙여 넣지 마세요)
2. 개발 서버를 껐다가 다시 `npm run dev`
3. AI 비서 화면 아래에 **"Claude 연결됨"** 이 보이면 성공. 요약·답변 아래에 사용한 토큰 수가 표시됩니다.

## 6. 실행
```
npm run dev
```
로그인 화면 아래에 **"Supabase 연결됨"** 이 보이면 연결된 것입니다.
교직원번호 `90015` / 비밀번호 `demo1234` (이유경)로 로그인하세요.

## 실시간 확인 방법 (시연 포인트)
1. 크롬 일반 창에서 **이유경(90015)**, 시크릿 창(`Ctrl+Shift+N`)에서 **권나연(90016)** 으로 로그인
2. 둘 다 `AI 챌린지 운영 TF` 방에 들어가서 메시지를 보내면 새로고침 없이 바로 나타납니다.
3. 이유경이 🔒 귓속말로 `@권나연` 에게 보내면 권나연에게만 보이고, 세 번째 창의 **김민준(90001)** 에게는 안 보입니다.
   → 이 차단은 화면이 아니라 **DB 권한(RLS)** 에서 이뤄집니다.

## 데모 데이터 초기화
Supabase 모드에서는 화면의 ↺ 버튼이 숨겨집니다. 처음 상태로 되돌리려면:
1. SQL Editor 에서 `supabase/schema.sql` 다시 실행
2. `npm run seed` 다시 실행

결선 당일 아침에 한 번 해 두면, 최근 메일·부재 일정 날짜가 그날 기준으로 맞춰집니다.

## 문제 해결
| 증상 | 확인할 것 |
|---|---|
| seed 에서 `relation ... does not exist` | 2번(schema.sql 실행)을 먼저 했는지 |
| seed 에서 `Invalid API key` | `.env.local` 의 `SUPABASE_SECRET_KEY` 가 secret 키(`sb_secret_`)인지 |
| 로그인 화면에 "프로토타입 모드"라고 나옴 | `.env.local` 파일 이름·위치(package.json 과 같은 폴더) 확인 후 `npm run dev` 재시작 |
| 로그인 시 "올바르지 않습니다" | seed 를 실행했는지, 비밀번호가 `demo1234` 인지 |
| 메시지가 실시간으로 안 옴 | schema.sql 을 끝까지 실행했는지 (마지막 실시간 설정 부분) |
