import { supabase } from './supabase'
import type { AlimtalkType } from './constants'

/**
 * 카카오 알림톡 발송 모듈
 *
 * - Supabase Edge Function `send-alimtalk` 이 배포되어 있으면 그 함수를 호출합니다.
 *   (Solapi API 키는 Edge Function 시크릿에만 저장 → 브라우저에 노출되지 않음)
 * - 함수가 아직 없거나(Phase 4 이전) 연결에 실패하면 "시뮬레이션 모드"로 동작합니다.
 *   실제 문자는 나가지 않고, 발송 이력(alimtalk_logs)에 status='simulated' 로만 기록됩니다.
 */

export const ACADEMY_NAME = import.meta.env.VITE_ACADEMY_NAME?.trim() || '범수학과학학원'

export interface AlimtalkMessage {
  type: AlimtalkType
  studentId: string
  to: string // 수신 번호 (숫자만)
  text: string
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

export async function sendAlimtalk(messages: AlimtalkMessage[]): Promise<AlimtalkResult> {
  if (messages.length === 0) return { okIds: [], failed: [], simulated: false }

  const { data, error } = await supabase.functions.invoke<AlimtalkResult>('send-alimtalk', {
    body: { messages },
  })
  if (!error && data) return data
  if (!isFunctionMissing(error)) throw error ?? new Error('알림톡 발송 결과를 받지 못했습니다.')

  // Edge Function 미배포(404)/연결 불가 → 시뮬레이션 모드
  console.info('[alimtalk] Edge Function 이 없어 시뮬레이션 모드로 기록합니다.', error)
  const { error: logError } = await supabase.from('alimtalk_logs').insert(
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
  if (logError) throw logError
  return { okIds: messages.map((m) => m.refId), failed: [], simulated: true }
}

/** 함수가 배포되지 않았거나(404) 네트워크/CORS 로 아예 닿지 않은 경우 */
function isFunctionMissing(error: unknown) {
  const e = error as { name?: string; context?: { status?: number } } | null
  if (!e) return false
  if (e.name === 'FunctionsFetchError' || e.name === 'FunctionsRelayError') return true
  return e.name === 'FunctionsHttpError' && e.context?.status === 404
}

// ─────────────────────────────────────────────────────────────
// 메시지 템플릿
// ※ 실제 알림톡은 카카오에 사전 승인된 템플릿과 문구가 정확히 일치해야 합니다.
//   Phase 4에서 승인 템플릿에 맞춰 이 문구를 조정하세요.
// ─────────────────────────────────────────────────────────────

const header = () => `[${ACADEMY_NAME}]`

export function attendanceText(p: { studentName: string; status: string; date: string; time?: string; memo?: string | null }) {
  const when = p.time ? `${p.date} ${p.time}` : p.date
  const body: Record<string, string> = {
    출석: `${p.studentName} 학생이 학원에 등원했습니다.`,
    지각: `${p.studentName} 학생이 지각 등원했습니다.`,
    결석: `${p.studentName} 학생이 오늘 수업에 결석했습니다.`,
    보강: `${p.studentName} 학생이 보강 수업에 출석했습니다.`,
  }
  return [header(), body[p.status] ?? `${p.studentName} 학생 출결: ${p.status}`, `일시: ${when}`, p.memo ? `메모: ${p.memo}` : '']
    .filter(Boolean)
    .join('\n')
}

export function reportText(p: {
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
  const lines = [
    `${header()} ${p.studentName} 학생 수업 보고서`,
    `■ 날짜: ${p.date} (${p.className})`,
    p.attendance ? `■ 출결: ${p.attendance}` : '',
    p.progress ? `■ 오늘 진도: ${p.progress}` : '',
    p.homeworkStatus ? `■ 과제 수행: ${p.homeworkStatus}` : '',
    p.score != null ? `■ 데일리 테스트: ${p.score}/${p.total ?? 100}` : '',
    p.homework ? `■ 다음 과제: ${p.homework}` : '',
    p.comment ? `■ 선생님 코멘트: ${p.comment}` : '',
  ]
  return lines.filter(Boolean).join('\n')
}

export function paymentText(p: { studentName: string; year: number; month: number; amount: number; payDay?: number | null }) {
  return [
    `${header()} ${p.month}월 수강료 안내`,
    `${p.studentName} 학생의 ${p.year}년 ${p.month}월 수강료 ${p.amount.toLocaleString('ko-KR')}원이 아직 확인되지 않았습니다.`,
    p.payDay ? `결제일: 매월 ${p.payDay}일` : '',
    '이미 납부하셨다면 이 메시지는 무시해 주세요. 감사합니다.',
  ]
    .filter(Boolean)
    .join('\n')
}
