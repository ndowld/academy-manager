// supabase/schema.sql 과 1:1로 대응하는 타입입니다.
// ※ supabase-js 제네릭이 인덱스 시그니처를 요구하므로 interface 대신 type 별칭을 사용합니다.
// (Supabase CLI 사용 시 `supabase gen types typescript` 결과로 교체해도 됩니다.)
import type {
  AlimtalkStatus,
  AlimtalkType,
  AttendanceStatus,
  ConsultationStatus,
  HomeworkStatus,
  PaymentMethod,
  PaymentStatus,
  StudentStatus,
} from '@/lib/constants'

type Timestamps = { created_at: string; updated_at: string }

export type Student = Timestamps & {
  id: string
  name: string
  school: string | null
  grade: string | null
  student_phone: string | null
  parent_phone: string
  enrolled_at: string // YYYY-MM-DD
  status: StudentStatus
  monthly_fee: number
  payment_day: number | null
  notes: string | null
  consultation_id: string | null
  created_by: string | null
}

export type Consultation = Timestamps & {
  id: string
  student_name: string
  school: string | null
  grade: string | null
  parent_phone: string | null
  source: string | null
  content: string | null
  status: ConsultationStatus
  consulted_at: string
  converted_student_id: string | null
  converted_at: string | null
  created_by: string | null
}

export type ClassRoom = Timestamps & {
  id: string
  name: string
  days_of_week: number[] // 0=일 ~ 6=토
  start_time: string // HH:MM:SS
  end_time: string
  teacher_name: string | null
  capacity: number | null
  color: string | null
  memo: string | null
  is_active: boolean
}

export type Enrollment = {
  id: string
  class_id: string
  student_id: string
  joined_at: string
  created_at: string
}

export type Attendance = Timestamps & {
  id: string
  class_id: string
  student_id: string
  attend_date: string
  status: AttendanceStatus
  memo: string | null
  notified_at: string | null
  checked_by: string | null
}

export type DailyLog = Timestamps & {
  id: string
  class_id: string
  log_date: string
  progress: string | null
  homework: string | null
  created_by: string | null
}

export type DailyLogEntry = Timestamps & {
  id: string
  daily_log_id: string
  student_id: string
  homework_status: HomeworkStatus | null
  test_score: number | null
  test_total: number | null
  comment: string | null
  report_sent_at: string | null
}

export type Payment = Timestamps & {
  id: string
  student_id: string
  billing_year: number
  billing_month: number
  amount: number
  status: PaymentStatus
  paid_at: string | null
  method: PaymentMethod | null
  memo: string | null
  notified_at: string | null
}

export type AlimtalkLog = {
  id: string
  type: AlimtalkType
  student_id: string | null
  recipient_phone: string
  template_id: string | null
  message: string
  status: AlimtalkStatus
  provider_message_id: string | null
  error_message: string | null
  ref_table: string | null
  ref_id: string | null
  sent_by: string | null
  created_at: string
}

/** 서버 기본값이 있는 컬럼은 Insert 시 생략 가능 */
type AutoCols = 'id' | 'created_at' | 'updated_at' | 'created_by' | 'checked_by' | 'sent_by'
type InsertOf<T> = Omit<T, Extract<keyof T, AutoCols>> & Partial<Pick<T, Extract<keyof T, AutoCols>>>

type Table<Row, Required extends keyof Row> = {
  Row: Row
  Insert: Partial<InsertOf<Row>> & Pick<Row, Required>
  Update: Partial<Row>
  Relationships: []
}

export type Database = {
  public: {
    Tables: {
      students: Table<Student, 'name' | 'parent_phone'>
      consultations: Table<Consultation, 'student_name'>
      classes: Table<ClassRoom, 'name' | 'start_time' | 'end_time'>
      enrollments: Table<Enrollment, 'class_id' | 'student_id'>
      attendance: Table<Attendance, 'class_id' | 'student_id' | 'status'>
      daily_logs: Table<DailyLog, 'class_id'>
      daily_log_entries: Table<DailyLogEntry, 'daily_log_id' | 'student_id'>
      payments: Table<Payment, 'student_id' | 'billing_year' | 'billing_month'>
      alimtalk_logs: Table<AlimtalkLog, 'type' | 'recipient_phone' | 'message' | 'status'>
    }
    Views: { [_ in never]: never }
    Functions: {
      convert_consultation_to_student: {
        Args: {
          p_consultation_id: string
          p_monthly_fee?: number
          p_payment_day?: number | null
          p_student_phone?: string | null
        }
        Returns: string
      }
      generate_monthly_payments: {
        Args: { p_year: number; p_month: number }
        Returns: number
      }
    }
    Enums: { [_ in never]: never }
    CompositeTypes: { [_ in never]: never }
  }
}
