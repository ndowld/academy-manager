/** 조건부 className 결합 */
export function cn(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(' ')
}

/** 12000 → "12,000원" */
export function formatWon(value: number | null | undefined) {
  return `${(value ?? 0).toLocaleString('ko-KR')}원`
}

/** 01012345678 → 010-1234-5678 */
export function formatPhone(value: string | null | undefined) {
  if (!value) return ''
  const d = value.replace(/\D/g, '')
  if (d.length === 11) return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`
  if (d.length === 10) return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`
  return value
}

/** Date → 'YYYY-MM-DD' (로컬 시간 기준) */
export function toDateString(date: Date = new Date()) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/** 숫자만 남기기 (전화번호 저장용) */
export function onlyDigits(value: string) {
  return value.replace(/\D/g, '')
}

/** 한국 전화번호 자릿수 검증 (숫자 9~11자리) */
export function isValidPhone(value: string) {
  const len = onlyDigits(value).length
  return len >= 9 && len <= 11
}

/** Supabase/일반 에러 → 사용자에게 보여줄 한국어 메시지 */
export function errorMessage(error: unknown): string {
  if (!error) return '알 수 없는 오류가 발생했습니다.'
  const e = error as { message?: string; code?: string }
  const msg = e.message ?? String(error)
  if (msg.includes('Invalid login credentials')) return '이메일 또는 비밀번호가 올바르지 않습니다.'
  if (msg.includes('Email not confirmed')) return '이메일 인증이 완료되지 않은 계정입니다.'
  if (msg.includes('Failed to fetch')) return '서버에 연결할 수 없습니다. 인터넷 연결을 확인하세요.'
  if (e.code === '23505') return '이미 등록된 항목입니다.'
  if (e.code === '23503') return '연결된 데이터가 있어 처리할 수 없습니다.'
  if (e.code === '23514') return '입력값이 허용 범위를 벗어났습니다.'
  if (e.code === '42501' || msg.includes('permission denied')) return '권한이 없습니다. 다시 로그인해 주세요.'
  return msg
}

/** 'HH:MM:SS' → 'HH:MM' */
export function hhmm(time: string | null | undefined) {
  return time ? time.slice(0, 5) : ''
}

/** 검색어가 값들 중 하나에 포함되는지 (전화번호는 숫자만 비교) */
export function matchesQuery(query: string, ...values: Array<string | null | undefined>) {
  const q = query.trim().toLowerCase()
  if (!q) return true
  const qDigits = onlyDigits(q)
  return values.some((v) => {
    if (!v) return false
    if (v.toLowerCase().includes(q)) return true
    return qDigits.length >= 3 && onlyDigits(v).includes(qDigits)
  })
}

/** 입력 중인 금액 문자열에 천 단위 콤마 적용 ('350000' → '350,000') */
export function formatAmountInput(value: string) {
  const d = onlyDigits(value)
  return d ? Number(d).toLocaleString('ko-KR') : ''
}
