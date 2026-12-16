import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { CalendarDays, Clock, LayoutGrid, Pencil, Plus, Trash2, User, UserPlus, Users } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { WEEKDAYS } from '@/lib/constants'
import { cn, errorMessage, hhmm, matchesQuery } from '@/lib/utils'
import type { ClassRoom, Student } from '@/types/database'
import {
  Badge, Button, Card, ConfirmDialog, EmptyState, Field, Input, Modal, PageHeader, SearchInput,
  Spinner, StatusBadge, Textarea, useToast,
} from '@/components/ui'

/** 월요일부터 표시 (0=일 은 맨 뒤) */
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0]
const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#14b8a6', '#64748b']

type Form = {
  name: string; days_of_week: number[]; start_time: string; end_time: string
  teacher_name: string; capacity: string; color: string; memo: string; is_active: boolean
}
const emptyForm = (): Form => ({
  name: '', days_of_week: [], start_time: '18:00', end_time: '20:00', teacher_name: '', capacity: '',
  color: COLORS[0], memo: '', is_active: true,
})

const daysLabel = (days: number[]) => DAY_ORDER.filter((d) => days.includes(d)).map((d) => WEEKDAYS[d]).join('·')

export default function ClassesPage() {
  const toast = useToast()
  const [view, setView] = useState<'list' | 'timetable'>('list')
  const [classes, setClasses] = useState<ClassRoom[]>([])
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [loading, setLoading] = useState(true)

  const [editing, setEditing] = useState<ClassRoom | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [form, setForm] = useState<Form>(emptyForm())
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState<ClassRoom | null>(null)
  const [assigning, setAssigning] = useState<ClassRoom | null>(null)

  const load = useCallback(async () => {
    const [cls, enr] = await Promise.all([
      supabase.from('classes').select('*').order('is_active', { ascending: false }).order('start_time'),
      supabase.from('enrollments').select('class_id'),
    ])
    const err = cls.error ?? enr.error
    if (err) toast(errorMessage(err), 'error')
    const c: Record<string, number> = {}
    for (const e of enr.data ?? []) c[e.class_id] = (c[e.class_id] ?? 0) + 1
    setClasses(cls.data ?? [])
    setCounts(c)
    setLoading(false)
  }, [toast])

  useEffect(() => { load() }, [load])

  function openCreate() {
    setEditing(null)
    setForm(emptyForm())
    setFormOpen(true)
  }
  function openEdit(c: ClassRoom) {
    setEditing(c)
    setForm({
      name: c.name, days_of_week: c.days_of_week, start_time: hhmm(c.start_time), end_time: hhmm(c.end_time),
      teacher_name: c.teacher_name ?? '', capacity: c.capacity ? String(c.capacity) : '', color: c.color ?? COLORS[0],
      memo: c.memo ?? '', is_active: c.is_active,
    })
    setFormOpen(true)
  }

  async function onSave(e: FormEvent) {
    e.preventDefault()
    if (form.days_of_week.length === 0) return toast('수업 요일을 하나 이상 선택하세요.', 'error')
    if (form.end_time <= form.start_time) return toast('종료 시간이 시작 시간보다 늦어야 합니다.', 'error')
    setSaving(true)
    const payload = {
      name: form.name.trim(),
      days_of_week: [...form.days_of_week].sort(),
      start_time: form.start_time,
      end_time: form.end_time,
      teacher_name: form.teacher_name.trim() || null,
      capacity: form.capacity ? Number(form.capacity) : null,
      color: form.color,
      memo: form.memo.trim() || null,
      is_active: form.is_active,
    }
    const { error } = editing
      ? await supabase.from('classes').update(payload).eq('id', editing.id)
      : await supabase.from('classes').insert(payload)
    setSaving(false)
    if (error) return toast(errorMessage(error), 'error')
    toast(editing ? '반 정보를 수정했습니다.' : '반을 만들었습니다.')
    setFormOpen(false)
    load()
  }

  async function onDelete() {
    if (!deleting) return
    const { error } = await supabase.from('classes').delete().eq('id', deleting.id)
    if (error) toast(errorMessage(error), 'error')
    else toast('반을 삭제했습니다.')
    setDeleting(null)
    setFormOpen(false)
    load()
  }

  const toggleDay = (d: number) =>
    setForm((f) => ({
      ...f,
      days_of_week: f.days_of_week.includes(d) ? f.days_of_week.filter((x) => x !== d) : [...f.days_of_week, d],
    }))

  return (
    <>
      <PageHeader
        title="반·시간표"
        actions={
          <>
            <div className="flex rounded-lg border border-slate-200 bg-white p-0.5">
              {([['list', '반 목록', LayoutGrid], ['timetable', '주간 시간표', CalendarDays]] as const).map(([v, label, Icon]) => (
                <button
                  key={v}
                  onClick={() => setView(v)}
                  className={cn(
                    'flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium',
                    view === v ? 'bg-slate-900 text-white' : 'text-slate-600',
                  )}
                >
                  <Icon className="size-4" /> {label}
                </button>
              ))}
            </div>
            <Button icon={<Plus className="size-4" />} onClick={openCreate}>반 만들기</Button>
          </>
        }
      />

      {loading ? (
        <Spinner />
      ) : classes.length === 0 ? (
        <Card>
          <EmptyState
            icon={<CalendarDays className="size-10" />}
            title="아직 만든 반이 없습니다"
            description="예: 중2-2 정규반, 공통수학1 특강반"
            action={<Button onClick={openCreate}>첫 반 만들기</Button>}
          />
        </Card>
      ) : view === 'list' ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {classes.map((c) => {
            const n = counts[c.id] ?? 0
            const full = c.capacity != null && n >= c.capacity
            return (
              <Card key={c.id} className={cn('flex flex-col overflow-hidden', !c.is_active && 'opacity-60')}>
                <div className="h-1.5" style={{ background: c.color ?? COLORS[0] }} />
                <div className="flex-1 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-semibold">{c.name}</h3>
                    {!c.is_active && <Badge>운영 종료</Badge>}
                  </div>
                  <div className="mt-2 space-y-1 text-sm text-slate-600">
                    <p className="flex items-center gap-1.5"><CalendarDays className="size-4 text-slate-400" /> {daysLabel(c.days_of_week)}</p>
                    <p className="flex items-center gap-1.5"><Clock className="size-4 text-slate-400" /> {hhmm(c.start_time)}–{hhmm(c.end_time)}</p>
                    {c.teacher_name && <p className="flex items-center gap-1.5"><User className="size-4 text-slate-400" /> {c.teacher_name}</p>}
                    <p className={cn('flex items-center gap-1.5', full && 'font-medium text-rose-600')}>
                      <Users className="size-4 text-slate-400" /> {n}명{c.capacity ? ` / 정원 ${c.capacity}명` : ''}
                    </p>
                  </div>
                </div>
                <div className="flex border-t border-slate-100">
                  <button onClick={() => setAssigning(c)} className="flex flex-1 items-center justify-center gap-1.5 py-2.5 text-sm font-medium text-brand-600 hover:bg-brand-50">
                    <UserPlus className="size-4" /> 학생 배정
                  </button>
                  <button onClick={() => openEdit(c)} className="flex flex-1 items-center justify-center gap-1.5 border-l border-slate-100 py-2.5 text-sm text-slate-600 hover:bg-slate-50">
                    <Pencil className="size-4" /> 수정
                  </button>
                </div>
              </Card>
            )
          })}
        </div>
      ) : (
        <WeeklyTimetable classes={classes.filter((c) => c.is_active)} counts={counts} onSelect={openEdit} />
      )}

      {/* 반 생성/수정 */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? '반 수정' : '반 만들기'}
        footer={
          <>
            {editing && (
              <Button variant="ghost" className="mr-auto text-rose-600" icon={<Trash2 className="size-4" />} onClick={() => setDeleting(editing)}>
                삭제
              </Button>
            )}
            <Button variant="secondary" onClick={() => setFormOpen(false)}>취소</Button>
            <Button type="submit" form="class-form" loading={saving}>저장</Button>
          </>
        }
      >
        <form id="class-form" onSubmit={onSave} className="grid grid-cols-2 gap-4">
          <Field label="반 이름" required className="col-span-2">
            <Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="중2-2 정규반" />
          </Field>
          <Field label="수업 요일" required className="col-span-2">
            <div className="flex gap-1.5">
              {DAY_ORDER.map((d) => (
                <button
                  type="button"
                  key={d}
                  onClick={() => toggleDay(d)}
                  className={cn(
                    'size-10 rounded-lg border text-sm font-medium',
                    form.days_of_week.includes(d) ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-200 text-slate-600',
                    d === 0 && !form.days_of_week.includes(d) && 'text-rose-500',
                    d === 6 && !form.days_of_week.includes(d) && 'text-blue-500',
                  )}
                >
                  {WEEKDAYS[d]}
                </button>
              ))}
            </div>
          </Field>
          <Field label="시작 시간" required>
            <Input type="time" required value={form.start_time} onChange={(e) => setForm({ ...form, start_time: e.target.value })} />
          </Field>
          <Field label="종료 시간" required>
            <Input type="time" required value={form.end_time} onChange={(e) => setForm({ ...form, end_time: e.target.value })} />
          </Field>
          <Field label="담당 강사">
            <Input value={form.teacher_name} onChange={(e) => setForm({ ...form, teacher_name: e.target.value })} />
          </Field>
          <Field label="정원">
            <Input type="number" min={1} value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} placeholder="제한 없음" />
          </Field>
          <Field label="시간표 색상" className="col-span-2">
            <div className="flex gap-2">
              {COLORS.map((c) => (
                <button
                  type="button"
                  key={c}
                  onClick={() => setForm({ ...form, color: c })}
                  className={cn('size-8 rounded-full ring-offset-2', form.color === c && 'ring-2 ring-slate-900')}
                  style={{ background: c }}
                  aria-label={`색상 ${c}`}
                />
              ))}
            </div>
          </Field>
          <Field label="메모" className="col-span-2">
            <Textarea value={form.memo} onChange={(e) => setForm({ ...form, memo: e.target.value })} className="min-h-16" />
          </Field>
          {editing && (
            <label className="col-span-2 flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} className="size-4 accent-brand-600" />
              운영 중 (해제하면 시간표·출결에서 숨겨집니다)
            </label>
          )}
        </form>
      </Modal>

      <AssignModal
        classRoom={assigning}
        onClose={() => setAssigning(null)}
        onSaved={() => {
          setAssigning(null)
          load()
        }}
      />

      <ConfirmDialog
        open={!!deleting}
        title="반 삭제"
        message={`‘${deleting?.name}’ 반을 삭제할까요?\n이 반의 학생 배정·출결·수업기록도 함께 삭제되며 되돌릴 수 없습니다.\n운영만 멈추려면 수정에서 ‘운영 중’을 해제하세요.`}
        confirmText="삭제"
        danger
        onConfirm={onDelete}
        onClose={() => setDeleting(null)}
      />
    </>
  )
}

/** 반별 학생 배정/해제 */
function AssignModal({ classRoom, onClose, onSaved }: {
  classRoom: ClassRoom | null
  onClose: () => void
  onSaved: () => void
}) {
  const toast = useToast()
  const [students, setStudents] = useState<Student[]>([])
  const [initial, setInitial] = useState<Set<string>>(new Set())
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!classRoom) return
    setLoading(true)
    setQuery('')
    Promise.all([
      supabase.from('students').select('*').order('name'),
      supabase.from('enrollments').select('student_id').eq('class_id', classRoom.id),
    ]).then(([st, enr]) => {
      const err = st.error ?? enr.error
      if (err) toast(errorMessage(err), 'error')
      const ids = new Set((enr.data ?? []).map((e) => e.student_id))
      // 퇴원생은 기본 숨기되, 이미 이 반에 배정돼 있는 경우는 해제할 수 있도록 표시
      setStudents((st.data ?? []).filter((s) => s.status !== '퇴원' || ids.has(s.id)))
      setInitial(ids)
      setSelected(new Set(ids))
      setLoading(false)
    })
  }, [classRoom, toast])

  const visible = useMemo(
    () =>
      students
        .filter((s) => matchesQuery(query, s.name, s.school, s.grade))
        // 배정된 학생을 위로
        .sort((a, b) => Number(selected.has(b.id)) - Number(selected.has(a.id))),
    // selected 변경 시 순서가 튀지 않도록 initial 기준으로만 정렬
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [students, query, initial],
  )

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  async function onSave() {
    if (!classRoom) return
    const toAdd = [...selected].filter((id) => !initial.has(id))
    const toRemove = [...initial].filter((id) => !selected.has(id))
    setSaving(true)
    try {
      if (toAdd.length) {
        const { error } = await supabase.from('enrollments').insert(toAdd.map((student_id) => ({ class_id: classRoom.id, student_id })))
        if (error) throw error
      }
      if (toRemove.length) {
        const { error } = await supabase.from('enrollments').delete().eq('class_id', classRoom.id).in('student_id', toRemove)
        if (error) throw error
      }
      toast(`배정 완료 (추가 ${toAdd.length}명, 해제 ${toRemove.length}명)`)
      onSaved()
    } catch (e) {
      toast(errorMessage(e), 'error')
    } finally {
      setSaving(false)
    }
  }

  const over = classRoom?.capacity != null && selected.size > classRoom.capacity

  return (
    <Modal
      open={!!classRoom}
      onClose={onClose}
      title={`${classRoom?.name ?? ''} 학생 배정`}
      footer={
        <>
          <span className={cn('mr-auto self-center text-sm', over ? 'font-medium text-rose-600' : 'text-slate-500')}>
            {selected.size}명 선택{classRoom?.capacity ? ` / 정원 ${classRoom.capacity}명` : ''}
            {over && ' (정원 초과)'}
          </span>
          <Button variant="secondary" onClick={onClose}>취소</Button>
          <Button loading={saving} onClick={onSave}>저장</Button>
        </>
      }
    >
      <div className="mb-3">
        <SearchInput value={query} onChange={setQuery} placeholder="이름, 학교, 학년 검색" />
      </div>
      {loading ? (
        <Spinner />
      ) : students.length === 0 ? (
        <EmptyState title="등록된 학생이 없습니다" description="학생 관리에서 먼저 학생을 등록하세요." />
      ) : (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {visible.map((s) => (
            <li key={s.id}>
              <label className="flex cursor-pointer items-center gap-3 px-4 py-3 hover:bg-slate-50">
                <input type="checkbox" checked={selected.has(s.id)} onChange={() => toggle(s.id)} className="size-4 accent-brand-600" />
                <span className="font-medium">{s.name}</span>
                <span className="text-sm text-slate-500">{[s.school, s.grade].filter(Boolean).join(' · ')}</span>
                {s.status !== '재원' && <span className="ml-auto"><StatusBadge status={s.status} /></span>}
              </label>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  )
}

/** 주간 시간표 (월~일 × 시간) */
function WeeklyTimetable({ classes, counts, onSelect }: {
  classes: ClassRoom[]
  counts: Record<string, number>
  onSelect: (c: ClassRoom) => void
}) {
  const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
  const startHour = Math.min(14, ...classes.map((c) => Math.floor(toMin(c.start_time) / 60)))
  const endHour = Math.max(22, ...classes.map((c) => Math.ceil(toMin(c.end_time) / 60)))
  const HOUR_PX = 56
  const hours = Array.from({ length: endHour - startHour }, (_, i) => startHour + i)
  const today = new Date().getDay()

  if (classes.length === 0) {
    return <Card><EmptyState title="운영 중인 반이 없습니다" /></Card>
  }

  return (
    <Card className="overflow-x-auto">
      <div className="min-w-[720px]">
        <div className="grid grid-cols-[48px_repeat(7,1fr)] border-b border-slate-100 text-center text-sm font-medium">
          <div />
          {DAY_ORDER.map((d) => (
            <div key={d} className={cn('py-3', d === today && 'text-brand-600', d === 0 && 'text-rose-500')}>
              {WEEKDAYS[d]}
              {d === today && <span className="ml-1 text-xs">(오늘)</span>}
            </div>
          ))}
        </div>
        <div className="relative grid grid-cols-[48px_repeat(7,1fr)]" style={{ height: hours.length * HOUR_PX }}>
          <div>
            {hours.map((h) => (
              <div key={h} className="pr-2 text-right text-xs text-slate-400" style={{ height: HOUR_PX }}>
                {h}:00
              </div>
            ))}
          </div>
          {DAY_ORDER.map((d) => (
            <div key={d} className={cn('relative border-l border-slate-100', d === today && 'bg-brand-50/40')}>
              {hours.map((h) => (
                <div key={h} className="border-t border-dashed border-slate-100" style={{ height: HOUR_PX }} />
              ))}
              {layoutDay(classes.filter((c) => c.days_of_week.includes(d)), toMin).map(({ c, lane, lanes }) => {
                  const top = ((toMin(c.start_time) - startHour * 60) / 60) * HOUR_PX
                  const height = ((toMin(c.end_time) - toMin(c.start_time)) / 60) * HOUR_PX
                  return (
                    <button
                      key={c.id}
                      onClick={() => onSelect(c)}
                      className="absolute overflow-hidden rounded-lg p-1.5 text-left text-xs text-white shadow-sm hover:brightness-110"
                      style={{
                        top,
                        height: Math.max(height - 2, 24),
                        left: `calc(${(lane / lanes) * 100}% + 2px)`,
                        width: `calc(${100 / lanes}% - 4px)`,
                        background: c.color ?? COLORS[0],
                      }}
                    >
                      <p className="truncate font-semibold">{c.name}</p>
                      <p className="truncate opacity-90">{hhmm(c.start_time)}–{hhmm(c.end_time)}</p>
                      <p className="truncate opacity-90">{[c.teacher_name, `${counts[c.id] ?? 0}명`].filter(Boolean).join(' · ')}</p>
                    </button>
                  )
                })}
            </div>
          ))}
        </div>
      </div>
    </Card>
  )
}

/** 같은 요일에 시간이 겹치는 반은 나란히 배치 */
function layoutDay(items: ClassRoom[], toMin: (t: string) => number) {
  const sorted = [...items].sort((a, b) => toMin(a.start_time) - toMin(b.start_time))
  const laneEnds: number[] = []
  const placed = sorted.map((c) => {
    let lane = laneEnds.findIndex((end) => end <= toMin(c.start_time))
    if (lane === -1) lane = laneEnds.length
    laneEnds[lane] = toMin(c.end_time)
    return { c, lane }
  })
  return placed.map((p) => ({ ...p, lanes: Math.max(laneEnds.length, 1) }))
}
