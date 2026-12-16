-- =====================================================================
--  중고등 수학학원 통합 관리 시스템 - Supabase 스키마
--  실행 방법: Supabase 대시보드 → SQL Editor → 전체 붙여넣기 → Run
--  (여러 번 실행해도 안전하도록 IF NOT EXISTS / OR REPLACE 위주로 작성)
--
--  테이블 흐름
--    consultations ──(학생으로 등록)──▶ students
--    students ◀──▶ enrollments ◀──▶ classes
--    classes + students ──▶ attendance (출결)
--    classes ──▶ daily_logs (반 공통 진도) ──▶ daily_log_entries (학생별 기록)
--    students ──▶ payments (월별 수납)
--    모든 알림톡 발송 ──▶ alimtalk_logs
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 공통: updated_at 자동 갱신 트리거 함수
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- =====================================================================
-- 1. 학생 (students)
--    상담 테이블이 students를 참조하므로 먼저 생성
-- =====================================================================
create table if not exists public.students (
  id               uuid primary key default gen_random_uuid(),
  name             text not null check (length(trim(name)) > 0),
  school           text,
  grade            text,                                   -- 예: 중2, 고1
  student_phone    text,
  parent_phone     text not null,                          -- 알림톡 수신 번호
  enrolled_at      date not null default current_date,     -- 등록일
  status           text not null default '재원'
                     check (status in ('재원', '휴원', '퇴원')),
  monthly_fee      integer not null default 0 check (monthly_fee >= 0),
  payment_day      smallint check (payment_day between 1 and 31),  -- 매월 결제일
  notes            text,                                   -- 특이사항
  consultation_id  uuid,                                   -- 원본 상담 (FK는 아래에서 추가)
  created_by       uuid default auth.uid() references auth.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

comment on table public.students is '학생 관리';

-- =====================================================================
-- 2. 상담 (consultations)
-- =====================================================================
create table if not exists public.consultations (
  id                    uuid primary key default gen_random_uuid(),
  student_name          text not null check (length(trim(student_name)) > 0),
  school                text,
  grade                 text,
  parent_phone          text,
  source                text,                              -- 문의 경로 (지인소개, 블로그, 전단지 등)
  content               text,                              -- 상담 내용/메모
  status                text not null default '상담대기'
                          check (status in ('상담대기', '상담완료', '등록확정', '보류')),
  consulted_at          date not null default current_date,
  converted_student_id  uuid references public.students (id) on delete set null,
  converted_at          timestamptz,
  created_by            uuid default auth.uid() references auth.users (id) on delete set null,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

comment on table public.consultations is '상담 관리';

-- students.consultation_id → consultations.id (순환 참조이므로 나중에 추가)
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'students_consultation_id_fkey'
  ) then
    alter table public.students
      add constraint students_consultation_id_fkey
      foreign key (consultation_id) references public.consultations (id) on delete set null;
  end if;
end $$;

-- =====================================================================
-- 3. 반 (classes)
-- =====================================================================
create table if not exists public.classes (
  id             uuid primary key default gen_random_uuid(),
  name           text not null check (length(trim(name)) > 0),  -- 예: 중2-2 정규반
  days_of_week   smallint[] not null default '{}'               -- 0=일 ~ 6=토
                   check (days_of_week <@ array[0,1,2,3,4,5,6]::smallint[]),
  start_time     time not null,
  end_time       time not null,
  teacher_name   text,                                          -- 담당 강사
  capacity       smallint check (capacity is null or capacity > 0),  -- 정원
  color          text default '#3b82f6',                        -- 시간표 표시 색상
  memo           text,
  is_active      boolean not null default true,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint classes_time_order check (end_time > start_time)
);

comment on table public.classes is '반 및 시간표';

-- =====================================================================
-- 4. 반 배정 (enrollments) : 학생 ↔ 반 N:M
-- =====================================================================
create table if not exists public.enrollments (
  id           uuid primary key default gen_random_uuid(),
  class_id     uuid not null references public.classes (id) on delete cascade,
  student_id   uuid not null references public.students (id) on delete cascade,
  joined_at    date not null default current_date,
  created_at   timestamptz not null default now(),
  constraint enrollments_unique unique (class_id, student_id)
);

comment on table public.enrollments is '반별 소속 학생 (배정 해제 = 행 삭제)';

-- =====================================================================
-- 5. 출결 (attendance)
-- =====================================================================
create table if not exists public.attendance (
  id            uuid primary key default gen_random_uuid(),
  class_id      uuid not null references public.classes (id) on delete cascade,
  student_id    uuid not null references public.students (id) on delete cascade,
  attend_date   date not null default current_date,
  status        text not null check (status in ('출석', '지각', '결석', '보강')),
  memo          text,
  notified_at   timestamptz,                               -- 등·하원 알림톡 발송 시각
  checked_by    uuid default auth.uid() references auth.users (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  -- 같은 날 같은 반에서 학생당 1건 → upsert(onConflict) 로 원클릭 토글
  constraint attendance_unique unique (class_id, student_id, attend_date)
);

comment on table public.attendance is '출결';

-- =====================================================================
-- 6-1. 수업 기록 - 반 공통 (daily_logs)
-- =====================================================================
create table if not exists public.daily_logs (
  id           uuid primary key default gen_random_uuid(),
  class_id     uuid not null references public.classes (id) on delete cascade,
  log_date     date not null default current_date,
  progress     text,                                       -- 공통 진도 (예: 이차방정식 근의 공식)
  homework     text,                                       -- 공통 과제 안내
  created_by   uuid default auth.uid() references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint daily_logs_unique unique (class_id, log_date)
);

comment on table public.daily_logs is '수업 기록 (반·날짜별 공통 진도)';

-- =====================================================================
-- 6-2. 수업 기록 - 학생별 (daily_log_entries)
-- =====================================================================
create table if not exists public.daily_log_entries (
  id               uuid primary key default gen_random_uuid(),
  daily_log_id     uuid not null references public.daily_logs (id) on delete cascade,
  student_id       uuid not null references public.students (id) on delete cascade,
  homework_status  text check (homework_status in ('완료', '미흡', '미제출')),
  test_score       numeric(6,1) check (test_score is null or test_score >= 0),
  test_total       numeric(6,1) default 100 check (test_total is null or test_total > 0),
  comment          text,                                   -- 강사 한 줄 코멘트
  report_sent_at   timestamptz,                            -- 학부모 보고서 알림톡 발송 시각
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint daily_log_entries_unique unique (daily_log_id, student_id),
  constraint daily_log_entries_score check (
    test_score is null or test_total is null or test_score <= test_total
  )
);

comment on table public.daily_log_entries is '학생별 학습 기록 (과제/테스트/코멘트)';

-- =====================================================================
-- 7. 수강료 수납 (payments)
-- =====================================================================
create table if not exists public.payments (
  id              uuid primary key default gen_random_uuid(),
  student_id      uuid not null references public.students (id) on delete cascade,
  billing_year    smallint not null check (billing_year between 2000 and 2100),
  billing_month   smallint not null check (billing_month between 1 and 12),
  amount          integer not null default 0 check (amount >= 0),   -- 청구 금액
  status          text not null default '미납' check (status in ('미납', '완납')),
  paid_at         date,                                              -- 납부일
  method          text check (method in ('계좌이체', '카드', '현금')),
  memo            text,
  notified_at     timestamptz,                                       -- 미납 안내 알림톡 최근 발송
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  -- 학생당 월 1건 → 월별 자동 생성 시 중복 방지
  constraint payments_unique unique (student_id, billing_year, billing_month),
  constraint payments_paid_consistency check (
    (status = '완납' and paid_at is not null) or (status = '미납')
  )
);

comment on table public.payments is '월별 수강료 청구 및 납부';

-- =====================================================================
-- 8. 알림톡 발송 이력 (alimtalk_logs) - Phase 4 Edge Function이 기록
-- =====================================================================
create table if not exists public.alimtalk_logs (
  id                   uuid primary key default gen_random_uuid(),
  type                 text not null check (type in ('attendance', 'report', 'payment', 'etc')),
  student_id           uuid references public.students (id) on delete set null,
  recipient_phone      text not null,
  template_id          text,
  message              text not null,
  status               text not null check (status in ('success', 'failed', 'simulated')),
  provider_message_id  text,                              -- Solapi messageId / groupId
  error_message        text,
  -- 어떤 레코드에서 발송했는지 추적 (attendance.id / daily_log_entries.id / payments.id)
  ref_table            text,
  ref_id               uuid,
  sent_by              uuid default auth.uid() references auth.users (id) on delete set null,
  created_at           timestamptz not null default now()
);

comment on table public.alimtalk_logs is '카카오 알림톡 발송 이력';

-- =====================================================================
-- 인덱스 (FK 컬럼 + 자주 쓰는 필터/정렬 컬럼)
-- =====================================================================
create index if not exists idx_students_status         on public.students (status);
create index if not exists idx_students_name           on public.students (name);
create index if not exists idx_students_school         on public.students (school);
create index if not exists idx_students_consultation   on public.students (consultation_id);

create index if not exists idx_consultations_status    on public.consultations (status);
create index if not exists idx_consultations_date      on public.consultations (consulted_at desc);
create index if not exists idx_consultations_student   on public.consultations (converted_student_id);

create index if not exists idx_classes_active          on public.classes (is_active);

create index if not exists idx_enrollments_student     on public.enrollments (student_id);
-- (class_id 는 unique(class_id, student_id) 인덱스가 커버)

create index if not exists idx_attendance_date_class   on public.attendance (attend_date, class_id);
create index if not exists idx_attendance_student_date on public.attendance (student_id, attend_date desc);

create index if not exists idx_daily_logs_date         on public.daily_logs (log_date desc);
create index if not exists idx_dle_student             on public.daily_log_entries (student_id);

create index if not exists idx_payments_period_status  on public.payments (billing_year, billing_month, status);

create index if not exists idx_alimtalk_created        on public.alimtalk_logs (created_at desc);
create index if not exists idx_alimtalk_student        on public.alimtalk_logs (student_id);
create index if not exists idx_alimtalk_ref            on public.alimtalk_logs (ref_table, ref_id);

-- =====================================================================
-- updated_at 트리거 연결
-- =====================================================================
do $$
declare
  t text;
begin
  foreach t in array array[
    'students', 'consultations', 'classes', 'attendance',
    'daily_logs', 'daily_log_entries', 'payments'
  ]
  loop
    execute format('drop trigger if exists trg_%1$s_updated_at on public.%1$I', t);
    execute format(
      'create trigger trg_%1$s_updated_at before update on public.%1$I
         for each row execute function public.set_updated_at()', t);
  end loop;
end $$;

-- =====================================================================
-- RLS (Row Level Security)
--   - 모든 테이블 RLS 활성화
--   - 로그인한 사용자(authenticated)만 조회/추가/수정/삭제 가능
--   - 비로그인(anon)은 정책이 없으므로 모든 접근 차단 + 권한도 회수
--   ※ Supabase Auth 설정에서 "Allow new users to sign up"을 반드시 끄고,
--     원장/강사 계정은 대시보드(Authentication → Users → Add user)에서만 만드세요.
-- =====================================================================
do $$
declare
  t text;
begin
  foreach t in array array[
    'students', 'consultations', 'classes', 'enrollments', 'attendance',
    'daily_logs', 'daily_log_entries', 'payments', 'alimtalk_logs'
  ]
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);

    execute format('drop policy if exists "authenticated_all" on public.%I', t);
    execute format(
      'create policy "authenticated_all" on public.%I
         for all to authenticated
         using (auth.uid() is not null)
         with check (auth.uid() is not null)', t);
  end loop;
end $$;

-- 발송 이력은 감사 기록이므로 클라이언트에서 수정/삭제 불가 (조회·추가만)
revoke update, delete on public.alimtalk_logs from authenticated;

-- =====================================================================
-- RPC 1: 상담 → 학생 등록 전환 (원자적 처리)
--   프론트: supabase.rpc('convert_consultation_to_student', { p_consultation_id, p_monthly_fee, ... })
--   - 상담 정보를 students로 복사
--   - 상담 상태를 '등록확정'으로 변경하고 converted_student_id 기록
--   - 이미 전환된 상담이면 기존 학생 id 반환 (중복 등록 방지)
-- =====================================================================
create or replace function public.convert_consultation_to_student(
  p_consultation_id uuid,
  p_monthly_fee     integer  default 0,
  p_payment_day     integer  default null,
  p_student_phone   text     default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  c public.consultations%rowtype;
  v_student_id uuid;
begin
  if auth.uid() is null then
    raise exception '로그인이 필요합니다.' using errcode = '42501';
  end if;

  select * into c
    from public.consultations
   where id = p_consultation_id
   for update;

  if not found then
    raise exception '상담 정보를 찾을 수 없습니다.';
  end if;

  if c.converted_student_id is not null then
    return c.converted_student_id;
  end if;

  if coalesce(trim(c.parent_phone), '') = '' then
    raise exception '학부모 연락처가 없어 학생으로 등록할 수 없습니다. 상담 정보에 연락처를 먼저 입력하세요.';
  end if;

  insert into public.students (
    name, school, grade, student_phone, parent_phone,
    monthly_fee, payment_day, notes, consultation_id
  ) values (
    c.student_name, c.school, c.grade, p_student_phone, c.parent_phone,
    coalesce(p_monthly_fee, 0), p_payment_day,
    case when nullif(trim(c.content), '') is not null then '[상담 메모] ' || c.content end,
    c.id
  )
  returning id into v_student_id;

  update public.consultations
     set status = '등록확정',
         converted_student_id = v_student_id,
         converted_at = now()
   where id = c.id;

  return v_student_id;
end;
$$;

revoke all on function public.convert_consultation_to_student(uuid, integer, integer, text) from public, anon;
grant execute on function public.convert_consultation_to_student(uuid, integer, integer, text) to authenticated;

-- =====================================================================
-- RPC 2: 월별 수납 목록 자동 생성 (중복 생성 방지)
--   프론트: supabase.rpc('generate_monthly_payments', { p_year: 2026, p_month: 12 })
--   - 상태가 '재원'인 학생 전원에 대해 해당 월 청구 건 생성
--   - 이미 있는 학생은 건너뜀 (unique 제약 + on conflict do nothing)
--   - 새로 생성된 건수 반환
-- =====================================================================
create or replace function public.generate_monthly_payments(
  p_year  integer,
  p_month integer
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_count integer;
begin
  if auth.uid() is null then
    raise exception '로그인이 필요합니다.' using errcode = '42501';
  end if;

  insert into public.payments (student_id, billing_year, billing_month, amount)
  select s.id, p_year, p_month, s.monthly_fee
    from public.students s
   where s.status = '재원'
  on conflict (student_id, billing_year, billing_month) do nothing;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.generate_monthly_payments(integer, integer) from public, anon;
grant execute on function public.generate_monthly_payments(integer, integer) to authenticated;

-- =====================================================================
-- 끝. 실행 후 확인:
--   select tablename, rowsecurity from pg_tables where schemaname = 'public';
--   → 9개 테이블 모두 rowsecurity = true 이어야 합니다.
-- =====================================================================
