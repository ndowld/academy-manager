import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BellRing, CheckCheck, ClipboardCheck, MessageSquare, Send } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { ATTENDANCE_STATUSES, type AttendanceStatus } from '@/lib/constants'
import { attendanceMessage, sendAlimtalk, type AlimtalkMessage } from '@/lib/alimtalk'
import { cn, errorMessage, formatPhone, toDateString } from '@/lib/utils'
import { useRoster } from '@/hooks/useRoster'
import type { Attendance, ClassRoom, Student } from '@/types/database'
import { ClassDatePicker } from '@/components/ClassDatePicker'
import { Button, Card, CopyButton, EmptyState, Modal, PageHeader, Spinner, StatusBadge, useToast } from '@/components/ui'

const STATUS_STYLE: Record<AttendanceStatus, string> = {
  출석: 'border-emerald-500 bg-emerald-500 text-white',
  지각: 'border-amber-500 bg-amber-500 text-white',
  결석: 'border-rose-500 bg-rose-500 text-white',
  보강: 'border-violet-500 bg-violet-500 text-white',
}

const nowHHMM = () => new Date().toTimeString().slice(0, 5)

export default function AttendancePage() {
  const toast = useToast()
  const [date, setDate] = useState(toDateString())
  const [classId, setClassId] = useState('')
  const [cls, setCls] = useState<ClassRoom | null>(null)
  const { students, loading: rosterLoading, error: rosterError } = useRoster(classId)
  const [records, setRecords] = useState<Record<string, Attendance>>({})
  const [loading, setLoading] = useState(false)
  const [autoNotify, setAutoNotify] = useState(false)
  const [bulkOpen, setBulkOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const reqIdRef = useRef(0)

  useEffect(() => {
    if (rosterError) toast(errorMessage(rosterError), 'error')
  }, [rosterError, toast])

  const loadRecords = useCallback(async () => {
    const reqId = ++reqIdRef.current
    if (!classId) {
      setRecords({})
      setLoading(false)
      return
    }
    setLoading(true)
    const { data, error } = await supabase.from('attendance').select('*').eq('class_id', classId).eq('attend_date', date)
    if (reqId !== reqIdRef.current) return
    if (error) toast(errorMessage(error), 'error')
    setRecords(Object.fromEntries((data ?? []).map((a) => [a.student_id, a])))
    setLoading(false)
  }, [classId, date, toast])

  useEffect(() => { loadRecords() }, [loadRecords])

  const counts = useMemo(() => {
    const c: Partial<Record<AttendanceStatus, number>> = {}
    for (const r of Object.values(records)) c[r.status] = (c[r.status] ?? 0) + 1
    return c
  }, [records])
  const unchecked = students.filter((s) => !records[s.id])
  const pendingNotify = students.filter((s) => records[s.id] && !records[s.id].notified_at)

  function buildMessage(s: Student, a: Attendance): AlimtalkMessage {
    return {
      type: 'attendance',
      studentId: s.id,
      to: s.parent_phone,
      ...attendanceMessage({
        studentName: s.name,
        status: a.status,
        date: a.attend_date,
        time: a.attend_date === toDateString() ? nowHHMM() : undefined,
        memo: a.memo,
      }),
      refTable: 'attendance',
      refId: a.id,
    }
  }

  async function notify(pairs: [Student, Attendance][]) {
    const result = await sendAlimtalk(pairs.map(([s, a]) => buildMessage(s, a)))
    if (result.okIds.length) {
      const sentAt = new Date().toISOString()
      const { error } = await supabase.from('attendance').update({ notified_at: sentAt }).in('id', result.okIds)
      if (error) throw error
      setRecords((prev) => {
        const next = { ...prev }
        for (const [s, a] of pairs) if (result.okIds.includes(a.id)) next[s.id] = { ...next[s.id], notified_at: sentAt }
        return next
      })
    }
    return result
  }

  /** 상태 버튼 클릭: 같은 상태를 다시 누르면 체크 취소 */
  async function toggle(s: Student, status: AttendanceStatus) {
    const current = records[s.id]
    try {
      if (current?.status === status) {
        const { error } = await supabase.from('attendance').delete().eq('id', current.id)
        if (error) throw error
        setRecords(({ [s.id]: _removed, ...rest }) => rest)
        return
      }
      const { data, error } = await supabase
        .from('attendance')
        .upsert(
          { class_id: classId, student_id: s.id, attend_date: date, status, memo: current?.memo ?? null, notified_at: null },
          { onConflict: 'class_id,student_id,attend_date' },
        )
        .select()
        .single()
      if (error) throw error
      setRecords((prev) => ({ ...prev, [s.id]: data }))
      if (autoNotify) {
        const r = await notify([[s, data]])
        toast(`${s.name} 학부모님께 알림톡을 보냈습니다.${r.simulated ? ' (시뮬레이션)' : ''}`)
      }
    } catch (e) {
      toast(errorMessage(e), 'error')
    }
  }

  async function saveMemo(s: Student, memo: string) {
    const current = records[s.id]
    if (!current || (current.memo ?? '') === memo) return
    const { error } = await supabase.from('attendance').update({ memo: memo || null }).eq('id', current.id)
    if (error) return toast(errorMessage(error), 'error')
    setRecords((prev) => ({ ...prev, [s.id]: { ...current, memo: memo || null } }))
  }

  async function markAllPresent() {
    if (unchecked.length === 0) return
    setBusy(true)
    const { data, error } = await supabase
      .from('attendance')
      .upsert(
        unchecked.map((s) => ({ class_id: classId, student_id: s.id, attend_date: date, status: '출석' as const })),
        { onConflict: 'class_id,student_id,attend_date' },
      )
      .select()
    setBusy(false)
    if (error) return toast(errorMessage(error), 'error')
    setRecords((prev) => ({ ...prev, ...Object.fromEntries((data ?? []).map((a) => [a.student_id, a])) }))
    toast(`${data?.length ?? 0}명을 출석 처리했습니다.`)
  }

  async function sendBulk() {
    setBusy(true)
    try {
      const r = await notify(pendingNotify.map((s) => [s, records[s.id]]))
      toast(`알림톡 ${r.okIds.length}건 발송${r.failed.length ? `, 실패 ${r.failed.length}건` : ''}${r.simulated ? ' (시뮬레이션)' : ''}`)
      setBulkOpen(false)
    } catch (e) {
      toast(errorMessage(e), 'error')
    } finally {
      setBusy(false)
    }
  }

  const isLoading = rosterLoading || loading

  return (
    <>
      <PageHeader title="출결 관리" description="상태 버튼을 한 번 누르면 저장되고, 같은 버튼을 다시 누르면 취소됩니다." />

      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <ClassDatePicker
          date={date}
          onDateChange={setDate}
          classId={classId}
          onClassChange={(id, c) => {
            setClassId(id)
            setCls(c)
          }}
        />
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={autoNotify} onChange={(e) => setAutoNotify(e.target.checked)} className="size-4 accent-brand-600" />
          체크할 때마다 학부모 알림톡 바로 발송
        </label>
      </div>

      {!classId ? (
        <Card><EmptyState icon={<ClipboardCheck className="size-10" />} title="반을 선택하세요" description="이 날 수업하는 반이 목록 위쪽에 표시됩니다." /></Card>
      ) : isLoading ? (
        <Spinner />
      ) : students.length === 0 ? (
        <Card><EmptyState title={`${cls?.name ?? '이 반'}에 배정된 학생이 없습니다`} description="반·시간표 메뉴에서 학생을 배정하세요." /></Card>
      ) : (
        <Card>
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-3 sm:px-5">
            <span className="text-sm text-slate-500">
              {students.length}명 중 {students.length - unchecked.length}명 체크
            </span>
            {ATTENDANCE_STATUSES.map((st) =>
              counts[st] ? (
                <span key={st} className="flex items-center gap-1"><StatusBadge status={st} /><span className="text-xs text-slate-500">{counts[st]}</span></span>
              ) : null,
            )}
            <div className="ml-auto flex gap-2">
              <Button size="sm" variant="secondary" icon={<CheckCheck className="size-4" />} disabled={unchecked.length === 0} loading={busy && !bulkOpen} onClick={markAllPresent}>
                나머지 전원 출석
              </Button>
              <Button size="sm" icon={<BellRing className="size-4" />} disabled={pendingNotify.length === 0} onClick={() => setBulkOpen(true)}>
                알림톡 일괄 발송 {pendingNotify.length > 0 && `(${pendingNotify.length})`}
              </Button>
            </div>
          </div>
          <ul className="divide-y divide-slate-100">
            {students.map((s) => {
              const rec = records[s.id]
              return (
                <li key={s.id} className="flex flex-col gap-2 px-4 py-3 sm:px-5 md:flex-row md:items-center">
                  <div className="flex min-w-0 items-center gap-2 md:w-48">
                    <span className="font-medium">{s.name}</span>
                    <span className="truncate text-xs text-slate-500">{[s.school, s.grade].filter(Boolean).join(' ')}</span>
                    {rec?.notified_at && <Send className="size-3.5 shrink-0 text-emerald-500" aria-label="알림톡 발송됨" />}
                  </div>
                  <div className="grid grid-cols-4 gap-1.5 md:flex">
                    {ATTENDANCE_STATUSES.map((st) => (
                      <button
                        key={st}
                        onClick={() => toggle(s, st)}
                        className={cn(
                          'h-9 rounded-lg border text-sm font-medium transition-colors md:w-16',
                          rec?.status === st ? STATUS_STYLE[st] : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50',
                        )}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                  <div className="relative flex-1">
                    <MessageSquare className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-slate-300" />
                    <input
                      key={`${s.id}-${rec?.id ?? 'none'}`}
                      defaultValue={rec?.memo ?? ''}
                      disabled={!rec}
                      onBlur={(e) => saveMemo(s, e.target.value.trim())}
                      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                      placeholder={rec ? '메모 (예: 10분 지각, 병원)' : '출결 체크 후 메모 입력'}
                      className="h-9 w-full rounded-lg border border-slate-200 pr-3 pl-8 text-sm focus:border-brand-500 focus:outline-none disabled:bg-slate-50"
                    />
                  </div>
                </li>
              )
            })}
          </ul>
        </Card>
      )}

      <Modal
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        title="등·하원 알림톡 일괄 발송"
        footer={
          <>
            <Button variant="secondary" onClick={() => setBulkOpen(false)}>취소</Button>
            <Button icon={<Send className="size-4" />} loading={busy} onClick={sendBulk}>{pendingNotify.length}건 발송</Button>
          </>
        }
      >
        <p className="mb-3 text-sm text-slate-500">아직 알림톡을 보내지 않은 학생만 발송합니다.</p>
        <ul className="space-y-2">
          {pendingNotify.map((s) => {
            const text = buildMessage(s, records[s.id]).text
            return (
              <li key={s.id} className="rounded-xl bg-slate-50 p-3">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <p className="text-xs text-slate-500">{s.name} 학부모 · {formatPhone(s.parent_phone)}</p>
                  <CopyButton text={text} label={s.name} />
                </div>
                <p className="text-sm whitespace-pre-line">{text}</p>
              </li>
            )
          })}
        </ul>
      </Modal>
    </>
  )
}
