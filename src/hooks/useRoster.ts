import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import type { Student } from '@/types/database'

/** 반에 배정된 학생 목록 (퇴원생 제외, 이름순) */
export function useRoster(classId: string) {
  const [students, setStudents] = useState<Student[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const reqIdRef = useRef(0)

  const load = useCallback(async () => {
    const reqId = ++reqIdRef.current
    if (!classId) {
      setStudents([])
      setError(null)
      setLoading(false)
      return
    }
    setLoading(true)
    const enr = await supabase.from('enrollments').select('student_id').eq('class_id', classId)
    if (reqId !== reqIdRef.current) return
    if (enr.error) {
      setError(enr.error)
      setLoading(false)
      return
    }
    const ids = (enr.data ?? []).map((e) => e.student_id)
    const st = ids.length
      ? await supabase.from('students').select('*').in('id', ids).neq('status', '퇴원').order('name')
      : { data: [] as Student[], error: null }
    if (reqId !== reqIdRef.current) return
    setError(st.error)
    setStudents(st.data ?? [])
    setLoading(false)
  }, [classId])

  useEffect(() => { load() }, [load])

  return { students, loading, error, reload: load }
}
