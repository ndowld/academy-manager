import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { MessageSquareText, Pencil, Phone, Plus, Trash2, UserPlus } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { CONSULTATION_STATUSES, GRADES, type ConsultationStatus } from '@/lib/constants'
import { errorMessage, formatAmountInput, formatPhone, isValidPhone, matchesQuery, onlyDigits, toDateString } from '@/lib/utils'
import type { Consultation } from '@/types/database'
import {
  Button, Card, ConfirmDialog, EmptyState, Field, FilterChips, Input, Modal, PageHeader,
  SearchInput, Select, Spinner, StatusBadge, Textarea, useToast,
} from '@/components/ui'

const SOURCES = ['지인소개', '재원생 형제', '블로그/검색', '전단지', '현수막', '기타']

type Form = Pick<Consultation, 'student_name' | 'school' | 'grade' | 'parent_phone' | 'source' | 'content' | 'status' | 'consulted_at'>
const emptyForm = (): Form => ({
  student_name: '', school: '', grade: '', parent_phone: '', source: '', content: '',
  status: '상담대기', consulted_at: toDateString(),
})

export default function ConsultationsPage() {
  const toast = useToast()
  const navigate = useNavigate()
  const [rows, setRows] = useState<Consultation[]>([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState<ConsultationStatus | '전체'>('전체')
  const [query, setQuery] = useState('')

  const [editing, setEditing] = useState<Consultation | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [form, setForm] = useState<Form>(emptyForm())
  const [saving, setSaving] = useState(false)

  const [converting, setConverting] = useState<Consultation | null>(null)
  const [deleting, setDeleting] = useState<Consultation | null>(null)

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('consultations').select('*').order('consulted_at', { ascending: false }).order('created_at', { ascending: false })
    if (error) toast(errorMessage(error), 'error')
    setRows(data ?? [])
    setLoading(false)
  }, [toast])

  useEffect(() => { load() }, [load])

  const counts = useMemo(() => {
    const c: Partial<Record<ConsultationStatus | '전체', number>> = { 전체: rows.length }
    for (const r of rows) c[r.status] = (c[r.status] ?? 0) + 1
    return c
  }, [rows])

  const visible = rows.filter((r) => {
    if (filter !== '전체' && r.status !== filter) return false
    return matchesQuery(query, r.student_name, r.school, r.parent_phone)
  })

  function openCreate() {
    setEditing(null)
    setForm(emptyForm())
    setFormOpen(true)
  }
  function openEdit(c: Consultation) {
    setEditing(c)
    setForm({
      student_name: c.student_name, school: c.school ?? '', grade: c.grade ?? '', parent_phone: formatPhone(c.parent_phone),
      source: c.source ?? '', content: c.content ?? '', status: c.status, consulted_at: c.consulted_at,
    })
    setFormOpen(true)
  }

  async function onSave(e: FormEvent) {
    e.preventDefault()
    if (!form.student_name.trim()) return toast('학생 이름을 입력하세요.', 'error')
    if (form.parent_phone?.trim() && !isValidPhone(form.parent_phone)) {
      return toast('학부모 연락처를 올바르게 입력하세요. (숫자 9~11자리)', 'error')
    }
    setSaving(true)
    const payload = {
      ...form,
      student_name: form.student_name.trim(),
      school: form.school?.trim() || null,
      grade: form.grade || null,
      parent_phone: form.parent_phone?.trim() ? onlyDigits(form.parent_phone) : null,
      source: form.source || null,
      content: form.content?.trim() || null,
    }
    const { error } = editing
      ? await supabase.from('consultations').update(payload).eq('id', editing.id)
      : await supabase.from('consultations').insert(payload)
    setSaving(false)
    if (error) return toast(errorMessage(error), 'error')
    toast(editing ? '상담 정보를 수정했습니다.' : '상담을 등록했습니다.')
    setFormOpen(false)
    load()
  }

  async function changeStatus(c: Consultation, status: ConsultationStatus) {
    setRows((prev) => prev.map((r) => (r.id === c.id ? { ...r, status } : r)))
    const { error } = await supabase.from('consultations').update({ status }).eq('id', c.id)
    if (error) {
      toast(errorMessage(error), 'error')
      load()
    }
  }

  async function onDelete() {
    if (!deleting) return
    const { error } = await supabase.from('consultations').delete().eq('id', deleting.id)
    if (error) toast(errorMessage(error), 'error')
    else toast('상담을 삭제했습니다.')
    setDeleting(null)
    load()
  }

  return (
    <>
      <PageHeader
        title="상담 관리"
        description="상담 기록 후 [학생으로 등록]을 누르면 학생 정보가 자동으로 만들어집니다."
        actions={<Button icon={<Plus className="size-4" />} onClick={openCreate}>상담 등록</Button>}
      />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <FilterChips options={CONSULTATION_STATUSES} value={filter} onChange={setFilter} counts={counts} />
        <SearchInput value={query} onChange={setQuery} placeholder="이름, 학교, 연락처 검색" />
      </div>

      <Card>
        {loading ? (
          <Spinner />
        ) : visible.length === 0 ? (
          <EmptyState
            icon={<MessageSquareText className="size-10" />}
            title={rows.length === 0 ? '아직 등록된 상담이 없습니다' : '조건에 맞는 상담이 없습니다'}
            action={rows.length === 0 && <Button onClick={openCreate}>첫 상담 등록하기</Button>}
          />
        ) : (
          <ul className="divide-y divide-slate-100">
            {visible.map((c) => (
              <li key={c.id} className="flex flex-col gap-3 px-4 py-4 sm:px-5 lg:flex-row lg:items-center">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{c.student_name}</span>
                    <span className="text-sm text-slate-500">{[c.school, c.grade].filter(Boolean).join(' · ')}</span>
                    <StatusBadge status={c.status} />
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm text-slate-500">
                    <span>{c.consulted_at}</span>
                    {c.parent_phone && (
                      <a href={`tel:${c.parent_phone}`} className="flex items-center gap-1 hover:text-brand-600">
                        <Phone className="size-3.5" /> {formatPhone(c.parent_phone)}
                      </a>
                    )}
                    {c.source && <span>경로: {c.source}</span>}
                  </div>
                  {c.content && <p className="mt-2 line-clamp-2 text-sm whitespace-pre-line text-slate-600">{c.content}</p>}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {c.converted_student_id ? (
                    <Button size="sm" variant="secondary" onClick={() => navigate(`/students?id=${c.converted_student_id}`)}>
                      학생 보기
                    </Button>
                  ) : (
                    <>
                      <Select
                        value={c.status}
                        onChange={(e) => changeStatus(c, e.target.value as ConsultationStatus)}
                        className="h-8 w-28 text-xs"
                        aria-label="상태 변경"
                      >
                        {c.status === '등록확정' && <option value="등록확정" disabled>등록확정</option>}
                        {CONSULTATION_STATUSES.filter((s) => s !== '등록확정').map((s) => <option key={s}>{s}</option>)}
                      </Select>
                      <Button size="sm" icon={<UserPlus className="size-4" />} onClick={() => setConverting(c)}>
                        학생으로 등록
                      </Button>
                    </>
                  )}
                  <Button size="sm" variant="ghost" onClick={() => openEdit(c)} aria-label="수정"><Pencil className="size-4" /></Button>
                  <Button size="sm" variant="ghost" onClick={() => setDeleting(c)} aria-label="삭제"><Trash2 className="size-4" /></Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* 등록/수정 모달 */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? '상담 수정' : '상담 등록'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)}>취소</Button>
            <Button type="submit" form="consultation-form" loading={saving}>저장</Button>
          </>
        }
      >
        <form id="consultation-form" onSubmit={onSave} className="grid grid-cols-2 gap-4">
          <Field label="학생 이름" required className="col-span-2 sm:col-span-1">
            <Input required value={form.student_name} onChange={(e) => setForm({ ...form, student_name: e.target.value })} />
          </Field>
          <Field label="상담일" className="col-span-2 sm:col-span-1">
            <Input type="date" value={form.consulted_at} onChange={(e) => setForm({ ...form, consulted_at: e.target.value })} />
          </Field>
          <Field label="학교">
            <Input value={form.school ?? ''} onChange={(e) => setForm({ ...form, school: e.target.value })} placeholder="OO중" />
          </Field>
          <Field label="학년">
            <Select value={form.grade ?? ''} onChange={(e) => setForm({ ...form, grade: e.target.value })}>
              <option value="">선택</option>
              {GRADES.map((g) => <option key={g}>{g}</option>)}
            </Select>
          </Field>
          <Field label="학부모 연락처" hint="학생 등록 시 알림톡 수신 번호가 됩니다." className="col-span-2 sm:col-span-1">
            <Input type="tel" inputMode="numeric" value={form.parent_phone ?? ''} onChange={(e) => setForm({ ...form, parent_phone: e.target.value })} placeholder="010-0000-0000" />
          </Field>
          <Field label="문의 경로" className="col-span-2 sm:col-span-1">
            <Select value={form.source ?? ''} onChange={(e) => setForm({ ...form, source: e.target.value })}>
              <option value="">선택</option>
              {SOURCES.map((s) => <option key={s}>{s}</option>)}
            </Select>
          </Field>
          {!editing?.converted_student_id && (
            <Field label="상태" className="col-span-2">
              <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as ConsultationStatus })}>
                {form.status === '등록확정' && <option value="등록확정" disabled>등록확정</option>}
                {CONSULTATION_STATUSES.filter((s) => s !== '등록확정').map((s) => <option key={s}>{s}</option>)}
              </Select>
            </Field>
          )}
          <Field label="상담 내용 / 메모" className="col-span-2">
            <Textarea value={form.content ?? ''} onChange={(e) => setForm({ ...form, content: e.target.value })} placeholder="현재 성적, 희망 반, 특이사항 등" />
          </Field>
        </form>
      </Modal>

      <ConvertModal
        consultation={converting}
        onClose={() => setConverting(null)}
        onDone={() => {
          setConverting(null)
          load()
        }}
      />

      <ConfirmDialog
        open={!!deleting}
        title="상담 삭제"
        message={`${deleting?.student_name} 상담 기록을 삭제할까요?\n삭제하면 되돌릴 수 없습니다.`}
        confirmText="삭제"
        danger
        onConfirm={onDelete}
        onClose={() => setDeleting(null)}
      />
    </>
  )
}

/** [학생으로 등록] – 상담 정보는 그대로 복사하고, 수강료 등 추가 정보만 입력 */
function ConvertModal({ consultation: c, onClose, onDone }: {
  consultation: Consultation | null
  onClose: () => void
  onDone: () => void
}) {
  const toast = useToast()
  const navigate = useNavigate()
  const [fee, setFee] = useState('')
  const [payDay, setPayDay] = useState('')
  const [studentPhone, setStudentPhone] = useState('')
  const [parentPhone, setParentPhone] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (c) {
      setFee('')
      setPayDay('')
      setStudentPhone('')
      setParentPhone(formatPhone(c.parent_phone))
    }
  }, [c])

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!c) return
    if (!c.parent_phone && !isValidPhone(parentPhone)) {
      return toast('학부모 연락처를 올바르게 입력하세요. (숫자 9~11자리)', 'error')
    }
    if (studentPhone.trim() && !isValidPhone(studentPhone)) {
      return toast('학생 연락처를 올바르게 입력하세요. (숫자 9~11자리)', 'error')
    }
    setSaving(true)
    try {
      // 상담에 학부모 연락처가 없었다면 먼저 채워 넣음
      if (!c.parent_phone && parentPhone) {
        const { error } = await supabase.from('consultations').update({ parent_phone: onlyDigits(parentPhone) }).eq('id', c.id)
        if (error) throw error
      }
      const { data: studentId, error } = await supabase.rpc('convert_consultation_to_student', {
        p_consultation_id: c.id,
        p_monthly_fee: Number(onlyDigits(fee) || 0),
        p_payment_day: payDay ? Number(payDay) : null,
        p_student_phone: studentPhone.trim() ? onlyDigits(studentPhone) : null,
      })
      if (error) throw error
      toast(`${c.student_name} 학생을 등록했습니다.`)
      onDone()
      navigate(`/students?id=${studentId}`)
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={!!c}
      onClose={onClose}
      title="학생으로 등록"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>취소</Button>
          <Button type="submit" form="convert-form" loading={saving}>등록 확정</Button>
        </>
      }
    >
      {c && (
        <form id="convert-form" onSubmit={onSubmit} className="space-y-4">
          <div className="rounded-xl bg-slate-50 p-4 text-sm">
            <p className="font-semibold">{c.student_name}</p>
            <p className="text-slate-500">{[c.school, c.grade].filter(Boolean).join(' · ') || '학교/학년 미입력'}</p>
            <p className="mt-2 text-xs text-slate-500">이름·학교·학년·연락처·상담 메모가 학생 정보로 자동 복사되고, 상담 상태는 ‘등록확정’으로 바뀝니다.</p>
          </div>
          {!c.parent_phone && (
            <Field label="학부모 연락처" required hint="알림톡 수신 번호입니다.">
              <Input required type="tel" inputMode="numeric" value={parentPhone} onChange={(e) => setParentPhone(e.target.value)} placeholder="010-0000-0000" />
            </Field>
          )}
          <div className="grid grid-cols-2 gap-4">
            <Field label="월 수강료 (원)">
              <Input inputMode="numeric" value={fee} onChange={(e) => setFee(formatAmountInput(e.target.value))} placeholder="350,000" />
            </Field>
            <Field label="결제일 (매월)">
              <Select value={payDay} onChange={(e) => setPayDay(e.target.value)}>
                <option value="">선택</option>
                {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => <option key={d} value={d}>{d}일</option>)}
              </Select>
            </Field>
          </div>
          <Field label="학생 연락처 (선택)">
            <Input type="tel" inputMode="numeric" value={studentPhone} onChange={(e) => setStudentPhone(e.target.value)} placeholder="010-0000-0000" />
          </Field>
        </form>
      )}
    </Modal>
  )
}
