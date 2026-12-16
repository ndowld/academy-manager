# 범수학과학학원 관리 시스템

> 원장·강사용 사용 설명서: [docs/user-guide.md](docs/user-guide.md)

중고등 수학학원 통합 관리 웹앱입니다. **월 구독료 없이** 아래 3가지 서비스만으로 동작합니다.

| 역할 | 서비스 | 비용 |
|---|---|---|
| 웹 호스팅 | GitHub Pages | 무료 |
| DB · 로그인 · 서버 함수 | Supabase (Free 플랜) | 무료 |
| 카카오 알림톡 | Solapi | 건당 과금 (충전식) |

> 한 번 기록하면 다음 업무로 이어지는 흐름: 상담 → [학생으로 등록] → 반 배정 → 출결 → 수업 기록·보고서 → 수강료

## 주요 기능

- **대시보드**: 오늘 수업·출결 현황, 미처리 상담, 이번 달 미납·예상/확정 매출
- **상담 관리**: 상태 관리, `[학생으로 등록]` 한 번에 학생 자동 생성
- **학생 관리**: 재원/휴원/퇴원 필터, 이름·학교·연락처 검색
- **반·시간표**: 반 생성, 학생 배정/해제, 주간 시간표
- **출결**: 날짜·반 선택 → 원클릭 출석/지각/결석/보강, 등·하원 알림톡
- **수업 기록**: 공통 진도 + 학생별 과제·테스트·코멘트 → 학부모 보고서 알림톡
- **수강료**: 월별 수납 목록 자동 생성(중복 방지), 완납 처리, 미납 안내 알림톡

## 기술 스택

React 18 · Vite · TypeScript · Tailwind CSS v4 · Lucide · React Router(HashRouter) · Supabase(PostgreSQL, Auth, RLS, Edge Functions) · Solapi

---

## 1. 로컬에서 실행

```bash
npm install
cp .env.example .env.local   # Supabase URL / publishable 키 입력
npm run dev                  # http://localhost:5173
```

## 2. Supabase 준비 (최초 1회)

1. [supabase.com](https://supabase.com) → New project (Region: **Northeast Asia (Seoul)**)
2. **SQL Editor** → `supabase/schema.sql` 전체 붙여넣기 → **Run**
   - 확인: 9개 테이블 모두 RLS 가 켜져 있어야 합니다.
3. **Authentication → Sign In / Providers** → *Allow new users to sign up* **끄기**
4. **Project Settings → API Keys** 의 Project URL 과 **Publishable key** 를 `.env.local` 에 입력

### 원장·강사 계정 만들기

회원가입이 꺼져 있으므로 계정은 대시보드에서만 만듭니다.

**Authentication → Users → Add user → Create new user**
- 이메일, 비밀번호 입력
- **Auto Confirm User** 체크
- 만든 계정으로 앱에 로그인합니다. (비밀번호 변경도 같은 화면에서 할 수 있습니다)

## 3. 알림톡 Edge Function 배포

`supabase/functions/send-alimtalk/index.ts` 가 Solapi 로 알림톡을 보냅니다.
Solapi 키는 **Supabase 시크릿에만 저장**되어 브라우저에 노출되지 않습니다.

### 방법 A. 대시보드에서 (CLI 불필요)

1. **Edge Functions → Deploy a new function → Via Editor**
2. 함수 이름 `send-alimtalk`, 코드에 `index.ts` 내용 전체 붙여넣기 → **Deploy**
3. 함수 상세 → **Settings** 탭에서 **Verify JWT with legacy secret** 을 **끄고 Save changes**
   (함수 안에서 로그인 토큰을 직접 검증합니다)

### 방법 B. Supabase CLI

```bash
npx supabase login
npx supabase link --project-ref <프로젝트 ref>
npx supabase functions deploy send-alimtalk    # supabase/config.toml 의 verify_jwt=false 적용
```

### 시뮬레이션 모드

Solapi 시크릿이 없으면 함수는 **실제 발송 없이** 발송 이력(`alimtalk_logs`)에 `simulated` 로만 기록합니다.
화면에는 "(시뮬레이션)" 으로 표시됩니다. Solapi 준비가 끝나면 시크릿만 등록하면 실제 발송으로 바뀝니다.

### Solapi 시크릿 등록 (실제 발송 시)

**Edge Functions → Secrets** 에 추가 (또는 `npx supabase secrets set KEY=값`)

| 이름 | 값 |
|---|---|
| `SOLAPI_API_KEY` | Solapi 콘솔 → API Key 관리 |
| `SOLAPI_API_SECRET` | 〃 |
| `SOLAPI_SENDER` | 등록된 발신번호 (숫자만, 알림톡 실패 시 문자 대체 발송) |
| `SOLAPI_PFID` | 연동한 카카오 채널의 pfId (`KA01PF…`) |
| `SOLAPI_TEMPLATE_ATTENDANCE` | 승인된 등·하원 템플릿 ID (`KA01TP…`) |
| `SOLAPI_TEMPLATE_REPORT` | 승인된 수업 보고서 템플릿 ID |
| `SOLAPI_TEMPLATE_PAYMENT` | 승인된 수강료 안내 템플릿 ID |

템플릿 ID 가 없는 종류는 시뮬레이션으로 처리되므로, 템플릿이 하나씩 승인될 때마다 순서대로 등록해도 됩니다.
Solapi·카카오 채널·템플릿 준비 방법은 [docs/alimtalk-setup.md](docs/alimtalk-setup.md) 를 참고하세요.

## 4. GitHub Pages 배포

`main` 브랜치에 push 하면 `.github/workflows/deploy.yml` 이 자동으로 빌드·배포합니다.

1. 저장소 **Settings → Pages → Source: GitHub Actions**
2. Supabase 주소·publishable 키는 `deploy.yml` 에 기본값으로 들어 있습니다. (공개돼도 되는 값, 데이터는 RLS 로 보호)
   다른 프로젝트를 쓰려면 **Settings → Secrets and variables → Actions → Variables** 에
   `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_ACADEMY_NAME` 을 만들면 그 값이 우선합니다.
3. **Actions** 탭에서 실행 결과 확인 → `https://<GitHub 아이디>.github.io/<저장소 이름>/` (현재: https://ndowld.github.io/academy-manager/)

HashRouter(`/#/students`)를 사용하므로 새로고침해도 404 가 나지 않습니다.

## 폴더 구조

```
├─ .github/workflows/deploy.yml   # GitHub Pages 자동 배포
├─ docs/alimtalk-setup.md         # Solapi·카카오 채널·템플릿 준비 가이드
├─ docs/user-guide.md            # 원장·강사용 사용 설명서
├─ src/
│  ├─ components/layout/          # 사이드바 / 하단 탭바 / 인증 가드
│  ├─ components/ui/              # 버튼·모달·배지 등 공용 컴포넌트
│  ├─ components/ClassDatePicker.tsx
│  ├─ hooks/                      # useAuth, useRoster
│  ├─ lib/
│  │  ├─ alimtalk.ts              # 알림톡 발송 + 템플릿 문구
│  │  ├─ supabase.ts / constants.ts / utils.ts
│  ├─ pages/                      # 화면별 페이지
│  └─ types/database.ts
└─ supabase/
   ├─ schema.sql                  # 테이블 + RLS + 인덱스 + RPC
   ├─ config.toml                 # Edge Function 설정
   └─ functions/send-alimtalk/    # Solapi 알림톡 Edge Function
```

## 문제 해결

| 증상 | 확인할 것 |
|---|---|
| 로그인이 안 됨 | Authentication → Users 에 계정이 있고 *Confirmed* 인지 |
| 배포 사이트가 흰 화면 | Actions 실행이 성공했는지, `deploy.yml` 의 Supabase 주소·키가 맞는지 |
| 알림톡이 "(시뮬레이션)" 으로만 기록됨 | Edge Function 시크릿(`SOLAPI_*`)과 템플릿 ID 등록 여부 |
| 알림톡 발송 실패 | 앱의 미리보기 문구와 승인된 템플릿 문구가 일치하는지, Solapi 잔액, 발송 이력(`alimtalk_logs.error_message`) |
