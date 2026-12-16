import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { FileText, NotebookPen, Save, Send } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { HOMEWORK_STATUSES, type AttendanceStatus, type HomeworkStatus } from '@/lib/constants'
import { reportMessage, sendAlimtalk, type AlimtalkMessage } from '@/lib/alimtalk'
import { cn, errorMessage, formatPhone, toDateString } from '@/lib/utils'
import { useRoster } from '@/hooks/useRoster'
import type { ClassRoom, DailyLog, DailyLogEntry, Student } from '@/types/database'
import { ClassDatePicker } from '@/components/ClassDatePicker'
import { Button, Card, CopyButton, EmptyState, Field, Input, Modal, PageHeader, Spinner, StatusBadge, Textarea, useToast } from '@/components/ui'

type EntryDraft = {
  id?: string
  homework_status: HomeworkStatus | null
  test_score: string
  test_total: string
  comment: string
  report_sent_at: string | null
}
const emptyEntry = (): EntryDraft => ({ homework_status: null, test_score: '', test_total: '100', comment: '', report_sent_at: null })

const HW_STYLE: Record<HomeworkStatus, string> = {
  완료: 'border-emerald-500 bg-emerald-500 text-white',
  미흡: 'border-amber-500 bg-amber-500 text-white',
  미제출: 'border-rose-500 bg-rose-500 text-white',
}

/** "85/100", "85" 모두 허용 */
function parseScore(score: string, total: string) {
  const [a, b] = score.includes('/') ? score.split('/') : [score, total]
  const s = a.trim() === '' ? null : Number(a)
  const t = (b ?? '').trim() === '' ? 100 : Number(b)
  return { score: s != null && Number.isFinite(s) ? s : null, total: Number.isFinite(t) && t > 0 ? t : 100 }
}

export default function DailyLogsPage() {
  const toast = useToast()
  const [date, setDate] = useState(toDateString())
  const [classId, setClassId] = useState('')
  const [cls, setCls] = useState<ClassRoom | null>(null)
  const { students, loading: rosterLoading, error: rosterError } = useRoster(classId)

  const [log, setLog] = useState<DailyLog | null>(null)
  const [progress, setProgress] = useState('')
  const [homework, setHomework] = useState('')
  const [entries, setEntries] = useState<Record<string, EntryDraft>>({})
  const [attendance, setAttendance] = useState<Record<string, AttendanceStatus>>({})
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [reportOpen, setReportOpen] = useState(false)
  const reqIdRef = useRef(0)

  useEffect(() => {
    if (rosterError) toast(errorMessage(rosterError), 'error')
  }, [rosterError, toast])

  const load = useCallback(async () => {
    const reqId = ++reqIdRef.current
    setLog(null)
    setProgress('')
    setHomework('')
    setEntries({})
    setAttendance({})
    setDirty(false)
    if (!classId) {
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      const [lg, att] = await Promise.all([
        supabase.from('daily_logs').select('*').eq('class_id', classId).eq('log_date', date).maybeSingle(),
        supabase.from('attendance').select('student_id, status').eq('class_id', classId).eq('attend_date', date),
      ])
      if (reqId !== reqIdRef.current) return
      if (lg.error) throw lg.error
      if (att.error) throw att.error
      setAttendance(Object.fromEntries((att.data ?? []).map((a) => [a.student_id, a.status])))
      if (lg.data) {
        const ent = await supabase.from('daily_log_entries').select('*').eq('daily_log_id', lg.data.id)
        if (reqId !== reqIdRef.current) return
        if (ent.error) throw ent.error
        setLog(lg.data)
        setProgress(lg.data.progress ?? '')
        setHomework(lg.data.homework ?? '')
        setEntries(
          Object.fromEntries(
            (ent.data ?? []).map((e: DailyLogEntry) => [
              e.student_id,
              {
                id: e.id,
                homework_status: e.homework_status,
                test_score: e.test_score != null ? String(e.test_score) : '',
                test_total: e.test_total != null ? String(e.test_total) : '100',
                comment: e.comment ?? '',
                report_sent_at: e.report_sent_at,
              },
            ]),
          ),
        )
      }
    } catch (e) {
      if (reqId === reqIdRef.current) toast(errorMessage(e), 'error')
    } finally {
      if (reqId === reqIdRef.current) setLoading(false)
    }
  }, [classId, date, toast])

  useEffect(() => { load() }, [load])

  const entryOf = (id: string) => entries[id] ?? emptyEntry()
  function patch(id: string, p: Partial<EntryDraft>) {
    setEntries((prev) => ({ ...prev, [id]: { ...(prev[id] ?? emptyEntry()), ...p } }))
    setDirty(true)
  }

  /** 저장 후 최신 엔트리(id 포함)를 반환 */
  async function save(): Promise<{ log: DailyLog; saved: DailyLogEntry[] } | null> {
    setSaving(true)
    try {
      const { data: lg, error } = await supabase
        .from('daily_logs')
        .upsert(
          { class_id: classId, log_date: date, progress: progress.trim() || null, homework: homework.trim() || null },
          { onConflict: 'class_id,log_date' },
        )
        .select()
        .single()
      if (error) throw error

      const rows = students
        .filter((s) => entries[s.id])
        .map((s) => {
          const e = entries[s.id]
          const { score, total } = parseScore(e.test_score, e.test_total)
          if (score != null && score < 0) throw new Error(`${s.name}: 점수는 0 이상이어야 합니다.`)
          if (score != null && score > total) throw new Error(`${s.name}: 점수가 만점(${total})보다 큽니다.`)
          return {
            daily_log_id: lg.id,
            student_id: s.id,
            homework_status: e.homework_status,
            test_score: score,
            test_total: total,
            comment: e.comment.trim() || null,
          }
        })
      let saved: DailyLogEntry[] = []
      if (rows.length) {
        const res = await supabase.from('daily_log_entries').upsert(rows, { onConflict: 'daily_log_id,student_id' }).select()
        if (res.error) throw res.error
        saved = res.data ?? []
        setEntries((prev) => {
          const next = { ...prev }
          for (const e of saved) next[e.student_id] = { ...next[e.student_id], id: e.id, report_sent_at: e.report_sent_at }
          return next
        })
      }
      setLog(lg)
      setDirty(false)
      return { log: lg, saved }
    } catch (e) {
      toast(errorMessage(e), 'error')
      return null
    } finally {
      setSaving(false)
    }
  }

  async function onSave() {
    if (await save()) toast('수업 기록을 저장했습니다.')
  }

  async function openReport() {
    // 미리보기 전에 항상 저장 (발송 기록을 엔트리 id에 연결하기 위해)
    if (dirty || !log) {
      if (!(await save())) return
    }
    setReportOpen(true)
  }

  const reportTargets = useMemo(() => students.filter((s) => entries[s.id]?.id), [students, entries])

  function buildReport(s: Student): AlimtalkMessage {
    const e = entryOf(s.id)
    const { score, total } = parseScore(e.test_score, e.test_total)
    return {
      type: 'report',
      studentId: s.id,
      to: s.parent_phone,
      ...reportMessage({
        studentName: s.name,
        date,
        className: cls?.name ?? '',
        attendance: attendance[s.id],
        progress: progress.trim() || null,
        homework: homework.trim() || null,
        homeworkStatus: e.homework_status,
        score,
        total,
        comment: e.comment.trim() || null,
      }),
      refTable: 'daily_log_entries',
      refId: e.id!,
    }
  }

  const isLoading = rosterLoading || loading

  return (
    <>
      <PageHeader
        title="수업 기록"
        description="반 공통 진도를 적고 학생별 과제·테스트·코멘트를 입력하면 학부모 보고서가 자동으로 만들어집니다."
      />
      <div className="mb-4">
        <ClassDatePicker
          date={date}
          onDateChange={setDate}
          classId={classId}
          onClassChange={(id, c) => {
            setClassId(id)
            setCls(c)
          }}
        />
      </div>

      {!classId ? (
        <Card><EmptyState icon={<NotebookPen className="size-10" />} title="반을 선택하세요" /></Card>
      ) : isLoading ? (
        <Spinner />
      ) : (
        <div className="space-y-4">
          <Card className="grid gap-4 p-4 sm:grid-cols-2 sm:p-5">
            <Field label="오늘 공통 진도">
              <Textarea value={progress} onChange={(e) => { setProgress(e.target.value); setDirty(true) }} className="min-h-20" placeholder="예: 이차방정식 근의 공식 (교재 p.42~48)" />
            </Field>
            <Field label="다음 과제">
              <Textarea value={homework} onChange={(e) => { setHomework(e.target.value); setDirty(true) }} className="min-h-20" placeholder="예: 쎈 B단계 p.50~53" />
            </Field>
          </Card>

          {students.length === 0 ? (
            <Card><EmptyState title={`${cls?.name ?? '이 반'}에 배정된 학생이 없습니다`} /></Card>
          ) : (
            <Card>
              <ul className="divide-y divide-slate-100">
                {students.map((s) => {
                  const e = entryOf(s.id)
                  return (
                    <li key={s.id} className="grid gap-2 px-4 py-3 sm:px-5 lg:grid-cols-[160px_auto_140px_1fr] lg:items-center lg:gap-3">
                      <div className="flex items-center gap-2">
                        <span className="font-medium">{s.name}</span>
                        {attendance[s.id] && <StatusBadge status={attendance[s.id]} />}
                        {e.report_sent_at && <Send className="size-3.5 text-emerald-500" aria-label="보고서 발송됨" />}
                      </div>
                      <div className="grid grid-cols-3 gap-1.5 lg:flex">
                        {HOMEWORK_STATUSES.map((h) => (
                          <button
                            key={h}
                            onClick={() => patch(s.id, { homework_status: e.homework_status === h ? null : h })}
                            className={cn(
                              'h-9 rounded-lg border px-3 text-sm font-medium',
                              e.homework_status === h ? HW_STYLE[h] : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50',
                            )}
                          >
                            {h}
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center gap-1">
                        <Input
                          inputMode="decimal"
                          value={e.test_score}
                          onChange={(ev) => patch(s.id, { test_score: ev.target.value })}
                          placeholder="점수"
                          className="h-9 w-16 text-center"
                          aria-label={`${s.name} 테스트 점수`}
                        />
                        <span className="text-slate-400">/</span>
                        <Input
                          inputMode="decimal"
                          value={e.test_total}
                          onChange={(ev) => patch(s.id, { test_total: ev.target.value })}
                          className="h-9 w-16 text-center"
                          aria-label={`${s.name} 만점`}
                        />
                      </div>
                      <Input
                        value={e.comment}
                        onChange={(ev) => patch(s.id, { comment: ev.target.value })}
                        placeholder="강사 한 줄 코멘트"
                        className="h-9"
                      />
                    </li>
                  )
                })}
              </ul>
            </Card>
          )}

          <div className="sticky bottom-20 z-10 flex justify-end gap-2 lg:bottom-4">
            <Button variant="secondary" className="shadow-sm" icon={<Save className="size-4" />} loading={saving} onClick={onSave}>
              {dirty ? '저장' : '저장됨'}
            </Button>
            <Button className="shadow-sm" icon={<FileText className="size-4" />} disabled={students.length === 0} onClick={openReport}>
              보고서 미리보기
            </Button>
          </div>
        </div>
      )}

      <ReportModal
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        students={reportTargets}
        build={buildReport}
        isSent={(s) => !!entries[s.id]?.report_sent_at}
        onSent={(ids, sentAt) =>
          setEntries((prev) => {
            const next = { ...prev }
            for (const [sid, e] of Object.entries(next)) if (e.id && ids.includes(e.id)) next[sid] = { ...e, report_sent_at: sentAt }
            return next
          })
        }
      />
    </>
  )
}

function ReportModal({ open, onClose, students, build, isSent, onSent }: {
  open: boolean
  onClose: () => void
  students: Student[]
  build: (s: Student) => AlimtalkMessage
  isSent: (s: Student) => boolean
  onSent: (entryIds: string[], sentAt: string) => void
}) {
  const toast = useToast()
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [sending, setSending] = useState(false)

  useEffect(() => {
    // 아직 보내지 않은 학생만 기본 선택
    if (open) setSelected(new Set(students.filter((s) => !isSent(s)).map((s) => s.id)))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  async function send() {
    setSending(true)
    try {
      const msgs = students.filter((s) => selected.has(s.id)).map(build)
      const r = await sendAlimtalk(msgs)
      if (r.okIds.length) {
        const sentAt = new Date().toISOString()
        const { error } = await supabase.from('daily_log_entries').update({ report_sent_at: sentAt }).in('id', r.okIds)
        if (error) throw error
        onSent(r.okIds, sentAt)
      }
      toast(`보고서 ${r.okIds.length}건 발송${r.failed.length ? `, 실패 ${r.failed.length}건` : ''}${r.simulated ? ' (시뮬레이션)' : ''}`)
      onClose()
    } catch (e) {
      toast(errorMessage(e), 'error')
    } finally {
      setSending(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="학부모 보고서 미리보기"
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>닫기</Button>
          <Button icon={<Send className="size-4" />} loading={sending} disabled={selected.size === 0} onClick={send}>
            알림톡 일괄 발송 ({selected.size})
          </Button>
        </>
      }
    >
      {students.length === 0 ? (
        <EmptyState title="기록이 입력된 학생이 없습니다" description="과제·점수·코멘트 중 하나 이상 입력 후 저장하세요." />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {students.map((s) => {
            const m = build(s)
            const on = selected.has(s.id)
            return (
              <li key={s.id} className={cn('rounded-xl border p-3', on ? 'border-brand-200 bg-brand-50/40' : 'border-slate-200 opacity-60')}>
                <div className="mb-2 flex items-center gap-2 text-sm">
                  <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={() =>
                        setSelected((prev) => {
                          const next = new Set(prev)
                          if (next.has(s.id)) next.delete(s.id)
                          else next.add(s.id)
                          return next
                        })
                      }
                      className="size-4 accent-brand-600"
                    />
                    <span className="font-medium">{s.name}</span>
                    <span className="truncate text-xs text-slate-500">{formatPhone(s.parent_phone)}</span>
                    {isSent(s) && <span className="ml-auto text-xs text-emerald-600">발송됨</span>}
                  </label>
                  <CopyButton text={m.text} label={s.name} />
                </div>
                <p className="rounded-lg bg-white p-3 text-sm whitespace-pre-line shadow-sm">{m.text}</p>
              </li>
            )
          })}
        </ul>
      )}
    </Modal>
  )
}
