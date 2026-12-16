// DB의 CHECK 제약조건과 반드시 일치해야 하는 값들입니다. (supabase/schema.sql 참고)

export const CONSULTATION_STATUSES = ['상담대기', '상담완료', '등록확정', '보류'] as const
export const STUDENT_STATUSES = ['재원', '휴원', '퇴원'] as const
export const ATTENDANCE_STATUSES = ['출석', '지각', '결석', '보강'] as const
export const HOMEWORK_STATUSES = ['완료', '미흡', '미제출'] as const
export const PAYMENT_STATUSES = ['미납', '완납'] as const
export const PAYMENT_METHODS = ['계좌이체', '카드', '현금'] as const
export const ALIMTALK_TYPES = ['attendance', 'report', 'payment', 'etc'] as const
export const ALIMTALK_STATUSES = ['success', 'failed', 'simulated'] as const

/** 0=일 ~ 6=토 (JS Date.getDay() 와 동일) */
export const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'] as const

export const GRADES = ['초5', '초6', '중1', '중2', '중3', '고1', '고2', '고3', 'N수'] as const

export type ConsultationStatus = (typeof CONSULTATION_STATUSES)[number]
export type StudentStatus = (typeof STUDENT_STATUSES)[number]
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number]
export type HomeworkStatus = (typeof HOMEWORK_STATUSES)[number]
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number]
export type PaymentMethod = (typeof PAYMENT_METHODS)[number]
export type AlimtalkType = (typeof ALIMTALK_TYPES)[number]
export type AlimtalkStatus = (typeof ALIMTALK_STATUSES)[number]
