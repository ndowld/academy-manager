import { useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { WEEKDAYS } from '@/lib/constants'
import { errorMessage, hhmm, toDateString } from '@/lib/utils'
import type { ClassRoom } from '@/types/database'
import { Input, Select, useToast } from '@/components/ui'

/** 날짜 + 반 선택 (해당 요일에 수업하는 반을 위쪽에 표시하고 자동 선택) */
export function ClassDatePicker({ date, onDateChange, classId, onClassChange }: {
  date: string
  onDateChange: (d: string) => void
  classId: string
  onClassChange: (id: string, cls: ClassRoom | null) => void
}) {
  const toast = useToast()
  const [classes, setClasses] = useState<ClassRoom[]>([])

  useEffect(() => {
    supabase
      .from('classes')
      .select('*')
      .eq('is_active', true)
      .order('start_time')
      .then(({ data, error }) => {
        if (error) toast(errorMessage(error), 'error')
        setClasses(data ?? [])
      })
  }, [toast])

  const dow = new Date(`${date}T00:00:00`).getDay()
  const todays = useMemo(() => classes.filter((c) => c.days_of_week.includes(dow)), [classes, dow])
  const others = useMemo(() => classes.filter((c) => !c.days_of_week.includes(dow)), [classes, dow])

  // 날짜(요일)가 바뀌었을 때 현재 반이 그날 수업이 아니면 그날 수업하는 첫 반으로 자동 전환
  useEffect(() => {
    if (classes.length === 0) return
    const currentInToday = todays.find((c) => c.id === classId)
    if (currentInToday) {
      onClassChange(currentInToday.id, currentInToday)
    } else {
      const first = todays[0] ?? null
      onClassChange(first?.id ?? '', first)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [classes, todays])

  function shift(days: number) {
    const d = new Date(`${date}T00:00:00`)
    d.setDate(d.getDate() + days)
    onDateChange(toDateString(d))
  }

  const label = (c: ClassRoom) => `${c.name} (${hhmm(c.start_time)}${c.teacher_name ? ` · ${c.teacher_name}` : ''})`

  return (
    <div className="flex flex-col gap-2 sm:flex-row">
      <div className="flex items-center gap-1">
        <button onClick={() => shift(-1)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label="전날">
          <ChevronLeft className="size-4" />
        </button>
        <Input type="date" value={date} onChange={(e) => e.target.value && onDateChange(e.target.value)} className="w-40" />
        <span className="w-6 text-center text-sm text-slate-500">{WEEKDAYS[dow]}</span>
        <button onClick={() => shift(1)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label="다음날">
          <ChevronRight className="size-4" />
        </button>
      </div>
      <Select
        value={classId}
        onChange={(e) => onClassChange(e.target.value, classes.find((c) => c.id === e.target.value) ?? null)}
        className="sm:w-72"
      >
        <option value="">반 선택</option>
        {todays.length > 0 && (
          <optgroup label={`${WEEKDAYS[dow]}요일 수업`}>
            {todays.map((c) => <option key={c.id} value={c.id}>{label(c)}</option>)}
          </optgroup>
        )}
        {others.length > 0 && (
          <optgroup label="다른 요일 반">
            {others.map((c) => <option key={c.id} value={c.id}>{label(c)}</option>)}
          </optgroup>
        )}
      </Select>
    </div>
  )
}
