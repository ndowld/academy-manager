import { supabase } from './supabase'
import type { AlimtalkType } from './constants'

/**
 * 카카오 알림톡 발송 모듈
 *
 * - Supabase Edge Function `send-alimtalk` 을 호출합니다.
 *   (Solapi API 키는 Edge Function 시크릿에만 저장 → 브라우저에 노출되지 않음)
 * - Edge Function 에 Solapi 키/템플릿이 설정되지 않았으면, 함수가 실제 발송 없이
 *   발송 이력(alimtalk_logs)에 status='simulated' 로만 기록합니다. (시뮬레이션 모드)
 * - 함수가 아예 배포되지 않은 경우(404)나 VITE_ALIMTALK_MODE=simulate 인 경우에만
 *   브라우저에서 직접 시뮬레이션 이력을 남깁니다. 네트워크 오류는 성공으로 처리하지 않습니다.
 */

export const ACADEMY_NAME = import.meta.env.VITE_ACADEMY_NAME?.trim() || '범수학과학학원'

/** 템플릿 변수(#{변수명} → 값)와 미리보기용 완성 문구 */
export interface AlimtalkContent {
  text: string
  variables: Record<string, string>
}

export interface AlimtalkMessage extends AlimtalkContent {
  type: AlimtalkType
  studentId: string
  to: string // 수신 번호 (숫자만)
  /** 어떤 레코드에서 발송했는지 (attendance / daily_log_entries / payments) */
  refTable: 'attendance' | 'daily_log_entries' | 'payments'
  refId: string
}

export interface AlimtalkResult {
  /** 성공(또는 시뮬레이션)한 메시지의 refId 목록 */
  okIds: string[]
  failed: { refId: string; error: string }[]
  simulated: boolean
}

const FORCE_SIMULATE = import.meta.env.VITE_ALIMTALK_MODE === 'simulate'

export async function sendAlimtalk(messages: AlimtalkMessage[]): Promise<AlimtalkResult> {
  if (messages.length === 0) return { okIds: [], failed: [], simulated: false }
  if (FORCE_SIMULATE) return simulateInBrowser(messages)

  const { data, error } = await supabase.functions.invoke<AlimtalkResult>('send-alimtalk', {
    body: { messages },
  })
  if (!error && data) return data
  if (isFunctionNotDeployed(error)) {
    console.info('[alimtalk] send-alimtalk 함수가 배포되지 않아 시뮬레이션으로 기록합니다.')
    return simulateInBrowser(messages)
  }
  throw new Error(await describeFunctionError(error))
}

async function simulateInBrowser(messages: AlimtalkMessage[]): Promise<AlimtalkResult> {
  const { error } = await supabase.from('alimtalk_logs').insert(
    messages.map((m) => ({
      type: m.type,
      student_id: m.studentId,
      recipient_phone: m.to,
      message: m.text,
      status: 'simulated' as const,
      ref_table: m.refTable,
      ref_id: m.refId,
    })),
  )
  if (error) throw error
  return { okIds: messages.map((m) => m.refId), failed: [], simulated: true }
}

/** 함수 자체가 없는 경우(404)만 해당. 네트워크 끊김·5xx 는 여기 포함되지 않음 */
function isFunctionNotDeployed(error: unknown) {
  const e = error as { name?: string; context?: { status?: number } } | null
  return e?.name === 'FunctionsHttpError' && e.context?.status === 404
}

async function describeFunctionError(error: unknown) {
  const e = error as { name?: string; message?: string; context?: Response } | null
  if (e?.name === 'FunctionsFetchError') return '알림톡 서버에 연결할 수 없습니다. 인터넷 연결을 확인하세요.'
  try {
    const body = (await e?.context?.json()) as { error?: string } | undefined
    if (body?.error) return `알림톡 발송 실패: ${body.error}`
  } catch {
    /* 응답 본문이 JSON 이 아님 */
  }
  return `알림톡 발송 실패: ${e?.message ?? '알 수 없는 오류'}`
}

// ─────────────────────────────────────────────────────────────
// 알림톡 템플릿
//
// 아래 TEMPLATES 문구를 그대로 Solapi(카카오)에 템플릿으로 등록하세요.
// 실제 발송 시에는 카카오에 승인된 템플릿 + variables 값으로 문자가 만들어지고,
// 여기 text 는 앱 화면의 미리보기와 발송 이력 기록용입니다.
// 템플릿 문구를 바꾸면 카카오 재검수가 필요합니다.
// ─────────────────────────────────────────────────────────────

export const TEMPLATES: Record<Exclude<AlimtalkType, 'etc'>, string> = {
  attendance: `[#{학원명}] 출결 안내

#{학생명} 학생 #{출결내용}

■ 일시: #{일시}
■ 메모: #{메모}`,

  report: `[#{학원명}] #{학생명} 학생 수업 보고서

■ 날짜: #{날짜} (#{반이름})
■ 출결: #{출결}
■ 오늘 진도: #{진도}
■ 과제 수행: #{과제수행}
■ 데일리 테스트: #{테스트}
■ 다음 과제: #{다음과제}
■ 선생님 코멘트: #{코멘트}`,

  payment: `[#{학원명}] #{월}월 수강료 안내

#{학생명} 학생의 #{년}년 #{월}월 수강료 #{금액}원이 아직 확인되지 않았습니다.

■ 결제일: #{결제일}

이미 납부하셨다면 이 메시지는 무시해 주세요. 감사합니다.`,
}

/** 빈 값은 '-' 로 채워 템플릿 줄이 비지 않게 함 */
function render(type: Exclude<AlimtalkType, 'etc'>, values: Record<string, string | number | null | undefined>): AlimtalkContent {
  const variables: Record<string, string> = { '#{학원명}': ACADEMY_NAME }
  for (const [k, v] of Object.entries(values)) {
    const str = v == null ? '' : String(v).trim()
    variables[`#{${k}}`] = str === '' ? '-' : str
  }
  const text = TEMPLATES[type].replace(/#\{[^}]+\}/g, (key) => variables[key] ?? '-')
  return { text, variables }
}

const ATTENDANCE_PHRASE: Record<string, string> = {
  출석: '학원에 등원했습니다.',
  지각: '지각 등원했습니다.',
  결석: '오늘 수업에 결석했습니다.',
  보강: '보강 수업에 출석했습니다.',
}

export function attendanceMessage(p: { studentName: string; status: string; date: string; time?: string; memo?: string | null }) {
  return render('attendance', {
    학생명: p.studentName,
    출결내용: ATTENDANCE_PHRASE[p.status] ?? `출결: ${p.status}`,
    일시: p.time ? `${p.date} ${p.time}` : p.date,
    메모: p.memo,
  })
}

export function reportMessage(p: {
  studentName: string
  date: string
  className: string
  attendance?: string | null
  progress?: string | null
  homework?: string | null
  homeworkStatus?: string | null
  score?: number | null
  total?: number | null
  comment?: string | null
}) {
  return render('report', {
    학생명: p.studentName,
    날짜: p.date,
    반이름: p.className,
    출결: p.attendance,
    진도: p.progress,
    과제수행: p.homeworkStatus,
    테스트: p.score != null ? `${p.score}/${p.total ?? 100}` : null,
    다음과제: p.homework,
    코멘트: p.comment,
  })
}

export function paymentMessage(p: { studentName: string; year: number; month: number; amount: number; payDay?: number | null }) {
  return render('payment', {
    학생명: p.studentName,
    년: p.year,
    월: p.month,
    금액: p.amount.toLocaleString('ko-KR'),
    결제일: p.payDay ? `매월 ${p.payDay}일` : null,
  })
}
