# 학원 관리 시스템

중고등 수학학원 통합 관리 웹앱 (React + Supabase + Solapi, GitHub Pages 호스팅).

> 현재 **Phase 3 (출결·수업기록/보고서·수강료)** 까지 구현되었습니다. 알림톡은 Phase 4 Edge Function 배포 전까지 시뮬레이션 모드(발송 이력만 기록)로 동작합니다.

## 로컬 실행

```bash
npm install
cp .env.example .env.local   # 값 채우기
npm run dev                  # http://localhost:5173
```

## Supabase 준비

1. https://supabase.com 에서 새 프로젝트 생성 (Region: Northeast Asia (Seoul))
2. **SQL Editor** → `supabase/schema.sql` 전체 붙여넣기 → **Run**
3. **Authentication → Sign In / Providers → Email** 에서 *Allow new users to sign up* **끄기**
4. **Authentication → Users → Add user** 로 원장/강사 계정 생성
5. **Project Settings → API** 의 URL / anon key 를 `.env.local` 에 입력

## 폴더 구조

```
academy-manager/
├─ .env.example
├─ index.html                 # Pretendard 폰트 로드
├─ vite.config.ts             # base './' (GitHub Pages), @ 별칭
├─ public/
├─ src/
│  ├─ main.tsx                # HashRouter
│  ├─ App.tsx                 # (Phase 1 임시) 세팅 확인 화면
│  ├─ index.css               # Tailwind v4 + 테마
│  ├─ components/
│  │  ├─ layout/              # 사이드바 / 하단 탭바 (Phase 2)
│  │  └─ ui/                  # 버튼·모달 등 공용 컴포넌트 (Phase 2)
│  ├─ pages/                  # 화면 (Phase 2~3)
│  ├─ hooks/
│  ├─ lib/
│  │  ├─ supabase.ts          # Supabase 클라이언트
│  │  ├─ constants.ts         # 상태값 (DB CHECK 제약과 동일)
│  │  └─ utils.ts             # 금액·전화번호·날짜 포맷
│  └─ types/database.ts       # DB 타입
└─ supabase/
   ├─ schema.sql              # 테이블 + RLS + 인덱스 + RPC
   └─ functions/              # Edge Function (Phase 4)
```
