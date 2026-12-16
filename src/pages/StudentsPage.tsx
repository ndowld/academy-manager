import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Pencil, Phone, Plus, Trash2, Users } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { GRADES, STUDENT_STATUSES, type StudentStatus } from '@/lib/constants'
import {
  errorMessage, formatAmountInput, formatPhone, formatWon, isValidPhone, matchesQuery, onlyDigits, toDateString,
} from '@/lib/utils'
import type { ClassRoom, Student } from '@/types/database'
import {
  Badge, Button, Card, ConfirmDialog, EmptyState, Field, FilterChips, Input, Modal, PageHeader,
  SearchInput, Select, Spinner, StatusBadge, Textarea, useToast,
} from '@/components/ui'

type Form = {
  name: string; school: string; grade: string; student_phone: string; parent_phone: string
  enrolled_at: string; status: StudentStatus; monthly_fee: string; payment_day: string; notes: string
}
const emptyForm = (): Form => ({
  name: '', school: '', grade: '', student_phone: '', parent_phone: '', enrolled_at: toDateString(),
  status: '재원', monthly_fee: '', payment_day: '', notes: '',
})
const toForm = (s: Student): Form => ({
  name: s.name, school: s.school ?? '', grade: s.grade ?? '', student_phone: formatPhone(s.student_phone),
  parent_phone: formatPhone(s.parent_phone), enrolled_at: s.enrolled_at, status: s.status,
  monthly_fee: s.monthly_fee ? s.monthly_fee.toLocaleString('ko-KR') : '', payment_day: s.payment_day ? String(s.payment_day) : '',
  notes: s.notes ?? '',
})

export default function StudentsPage() {
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const [rows, setRows] = useState<Student[]>([])
  const [classMap, setClassMap] = useState<Record<string, Pick<ClassRoom, 'id' | 'name' | 'color'>[]>>({})
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState<StudentStatus | '전체'>('재원')
  const [query, setQuery] = useState('')

  const [editing, setEditing] = useState<Student | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [form, setForm] = useState<Form>(emptyForm())
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState<Student | null>(null)

  const load = useCallback(async () => {
    const [st, cls, enr] = await Promise.all([
      supabase.from('students').select('*').order('name'),
      supabase.from('classes').select('id, name, color'),
      supabase.from('enrollments').select('class_id, student_id'),
    ])
    const err = st.error ?? cls.error ?? enr.error
    if (err) toast(errorMessage(err), 'error')
    const byId = new Map((cls.data ?? []).map((c) => [c.id, c]))
    const map: typeof classMap = {}
    for (const e of enr.data ?? []) {
      const c = byId.get(e.class_id)
      if (c) (map[e.student_id] ??= []).push(c)
    }
    setRows(st.data ?? [])
    setClassMap(map)
    setLoading(false)
  }, [toast])

  useEffect(() => { load() }, [load])

  // ?id=... 로 들어오면 해당 학생 수정창 열기 (상담 → 학생 등록 직후 등)
  useEffect(() => {
    const id = params.get('id')
    if (!id || rows.length === 0) return
    const s = rows.find((r) => r.id === id)
    if (s) {
      setFilter('전체')
      openEdit(s)
    }
    setParams({}, { replace: true })
  }, [params, rows, setParams])

  const counts = useMemo(() => {
    const c: Partial<Record<StudentStatus | '전체', number>> = { 전체: rows.length }
    for (const r of rows) c[r.status] = (c[r.status] ?? 0) + 1
    return c
  }, [rows])

  const visible = rows.filter(
    (r) => (filter === '전체' || r.status === filter) && matchesQuery(query, r.name, r.school, r.parent_phone, r.student_phone),
  )

  function openCreate() {
    setEditing(null)
    setForm(emptyForm())
    setFormOpen(true)
  }
  function openEdit(s: Student) {
    setEditing(s)
    setForm(toForm(s))
    setFormOpen(true)
  }

  async function onSave(e: FormEvent) {
    e.preventDefault()
    if (!form.name.trim()) return toast('학생 이름을 입력하세요.', 'error')
    if (!isValidPhone(form.parent_phone)) return toast('학부모 연락처를 올바르게 입력하세요. (숫자 9~11자리)', 'error')
    if (form.student_phone.trim() && !isValidPhone(form.student_phone)) {
      return toast('학생 연락처를 올바르게 입력하세요. (숫자 9~11자리)', 'error')
    }
    setSaving(true)
    const payload = {
      name: form.name.trim(),
      school: form.school.trim() || null,
      grade: form.grade || null,
      student_phone: form.student_phone.trim() ? onlyDigits(form.student_phone) : null,
      parent_phone: onlyDigits(form.parent_phone),
      enrolled_at: form.enrolled_at,
      status: form.status,
      monthly_fee: Number(onlyDigits(form.monthly_fee) || 0),
      payment_day: form.payment_day ? Number(form.payment_day) : null,
      notes: form.notes.trim() || null,
    }
    const { error } = editing
      ? await supabase.from('students').update(payload).eq('id', editing.id)
      : await supabase.from('students').insert(payload)
    if (error) {
      setSaving(false)
      return toast(errorMessage(error), 'error')
    }
    if (editing && form.status === '퇴원' && (classMap[editing.id]?.length ?? 0) > 0) {
      const { error: enrErr } = await supabase.from('enrollments').delete().eq('student_id', editing.id)
      if (enrErr) {
        setSaving(false)
        return toast(errorMessage(enrErr), 'error')
      }
    }
    setSaving(false)
    toast(editing ? '학생 정보를 수정했습니다.' : '학생을 등록했습니다.')
    setFormOpen(false)
    load()
  }

  async function onDelete() {
    if (!deleting) return
    const { error } = await supabase.from('students').delete().eq('id', deleting.id)
    if (error) toast(errorMessage(error), 'error')
    else toast('학생을 삭제했습니다.')
    setDeleting(null)
    setFormOpen(false)
    load()
  }

  return (
    <>
      <PageHeader
        title="학생 관리"
        actions={<Button icon={<Plus className="size-4" />} onClick={openCreate}>학생 등록</Button>}
      />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <FilterChips options={STUDENT_STATUSES} value={filter} onChange={setFilter} counts={counts} />
        <SearchInput value={query} onChange={setQuery} placeholder="이름, 학교, 연락처 검색" />
      </div>

      <Card>
        {loading ? (
          <Spinner />
        ) : visible.length === 0 ? (
          <EmptyState
            icon={<Users className="size-10" />}
            title={rows.length === 0 ? '아직 등록된 학생이 없습니다' : '조건에 맞는 학생이 없습니다'}
            description={rows.length === 0 ? '상담 관리에서 [학생으로 등록]을 누르거나 직접 등록하세요.' : undefined}
          />
        ) : (
          <>
            {/* PC: 표 */}
            <table className="hidden w-full text-sm md:table">
              <thead className="border-b border-slate-100 text-left text-xs text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">이름</th>
                  <th className="px-3 py-3 font-medium">학교/학년</th>
                  <th className="px-3 py-3 font-medium">학부모 연락처</th>
                  <th className="px-3 py-3 font-medium">소속 반</th>
                  <th className="px-3 py-3 text-right font-medium">월 수강료</th>
                  <th className="px-3 py-3 font-medium">상태</th>
                  <th className="w-12" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visible.map((s) => (
                  <tr key={s.id} className="cursor-pointer hover:bg-slate-50" onClick={() => openEdit(s)}>
                    <td className="px-5 py-3 font-medium">{s.name}</td>
                    <td className="px-3 py-3 text-slate-600">{[s.school, s.grade].filter(Boolean).join(' · ')}</td>
                    <td className="px-3 py-3 text-slate-600">{formatPhone(s.parent_phone)}</td>
                    <td className="px-3 py-3"><ClassTags classes={classMap[s.id]} /></td>
                    <td className="px-3 py-3 text-right tabular-nums">
                      {formatWon(s.monthly_fee)}
                      {s.payment_day && <span className="ml-1 text-xs text-slate-400">({s.payment_day}일)</span>}
                    </td>
                    <td className="px-3 py-3"><StatusBadge status={s.status} /></td>
                    <td className="px-3 py-3 text-slate-400"><Pencil className="size-4" /></td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* 모바일: 카드 */}
            <ul className="divide-y divide-slate-100 md:hidden">
              {visible.map((s) => (
                <li key={s.id} className="px-4 py-4" onClick={() => openEdit(s)}>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">{s.name}</span>
                    <span className="text-sm text-slate-500">{[s.school, s.grade].filter(Boolean).join(' · ')}</span>
                    <span className="ml-auto"><StatusBadge status={s.status} /></span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-500">
                    <a href={`tel:${s.parent_phone}`} onClick={(e) => e.stopPropagation()} className="flex items-center gap-1">
                      <Phone className="size-3.5" /> {formatPhone(s.parent_phone)}
                    </a>
                    <span>{formatWon(s.monthly_fee)}</span>
                  </div>
                  <div className="mt-2"><ClassTags classes={classMap[s.id]} /></div>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `${editing.name} 학생 정보` : '학생 등록'}
        size="lg"
        footer={
          <>
            {editing && (
              <Button variant="ghost" className="mr-auto text-rose-600" icon={<Trash2 className="size-4" />} onClick={() => setDeleting(editing)}>
                삭제
              </Button>
            )}
            <Button variant="secondary" onClick={() => setFormOpen(false)}>취소</Button>
            <Button type="submit" form="student-form" loading={saving}>저장</Button>
          </>
        }
      >
        <form id="student-form" onSubmit={onSave} className="grid grid-cols-2 gap-4">
          <Field label="이름" required>
            <Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
          <Field
            label="상태"
            hint={
              editing && form.status === '퇴원' && (classMap[editing.id]?.length ?? 0) > 0
                ? '저장 시 소속 반 배정이 자동으로 해제됩니다.'
                : undefined
            }
          >
            <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as StudentStatus })}>
              {STUDENT_STATUSES.map((s) => <option key={s}>{s}</option>)}
            </Select>
          </Field>
          <Field label="학교">
            <Input value={form.school} onChange={(e) => setForm({ ...form, school: e.target.value })} />
          </Field>
          <Field label="학년">
            <Select value={form.grade} onChange={(e) => setForm({ ...form, grade: e.target.value })}>
              <option value="">선택</option>
              {GRADES.map((g) => <option key={g}>{g}</option>)}
            </Select>
          </Field>
          <Field label="학부모 연락처" required hint="알림톡 수신 번호">
            <Input required type="tel" inputMode="numeric" value={form.parent_phone} onChange={(e) => setForm({ ...form, parent_phone: e.target.value })} placeholder="010-0000-0000" />
          </Field>
          <Field label="학생 연락처">
            <Input type="tel" inputMode="numeric" value={form.student_phone} onChange={(e) => setForm({ ...form, student_phone: e.target.value })} />
          </Field>
          <Field label="월 수강료 (원)">
            <Input inputMode="numeric" value={form.monthly_fee} onChange={(e) => setForm({ ...form, monthly_fee: formatAmountInput(e.target.value) })} placeholder="350,000" />
          </Field>
          <Field label="결제일 (매월)">
            <Select value={form.payment_day} onChange={(e) => setForm({ ...form, payment_day: e.target.value })}>
              <option value="">선택</option>
              {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => <option key={d} value={d}>{d}일</option>)}
            </Select>
          </Field>
          <Field label="등록일">
            <Input type="date" value={form.enrolled_at} onChange={(e) => setForm({ ...form, enrolled_at: e.target.value })} />
          </Field>
          {editing && (
            <Field label="소속 반" hint="반 배정은 [반·시간표] 메뉴에서 합니다.">
              <div className="flex min-h-10 items-center"><ClassTags classes={classMap[editing.id]} /></div>
            </Field>
          )}
          <Field label="특이사항" className="col-span-2">
            <Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </Field>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!deleting}
        title="학생 삭제"
        message={`${deleting?.name} 학생을 삭제할까요?\n출결·수업기록·수납 내역도 함께 삭제되며 되돌릴 수 없습니다.\n그만둔 학생은 삭제 대신 상태를 ‘퇴원’으로 바꾸는 것을 권장합니다.`}
        confirmText="삭제"
        danger
        onConfirm={onDelete}
        onClose={() => setDeleting(null)}
      />
    </>
  )
}

function ClassTags({ classes }: { classes?: Pick<ClassRoom, 'id' | 'name' | 'color'>[] }) {
  if (!classes?.length) return <span className="text-xs text-slate-400">미배정</span>
  return (
    <div className="flex flex-wrap gap-1">
      {classes.map((c) => (
        <Badge key={c.id}>
          <span className="mr-1 size-1.5 rounded-full" style={{ background: c.color ?? '#3b82f6' }} />
          {c.name}
        </Badge>
      ))}
    </div>
  )
}
