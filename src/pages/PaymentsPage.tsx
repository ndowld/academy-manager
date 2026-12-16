import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { BellRing, ChevronLeft, ChevronRight, ListPlus, Pencil, Send, Trash2, Wallet } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { PAYMENT_METHODS, PAYMENT_STATUSES, type PaymentMethod, type PaymentStatus } from '@/lib/constants'
import { paymentMessage, sendAlimtalk } from '@/lib/alimtalk'
import { cn, errorMessage, formatAmountInput, formatPhone, formatWon, matchesQuery, onlyDigits, toDateString } from '@/lib/utils'
import type { Payment, Student } from '@/types/database'
import {
  Button, Card, ConfirmDialog, CopyButton, EmptyState, Field, FilterChips, Input, Modal, PageHeader, SearchInput,
  Select, Spinner, StatusBadge, Textarea, useToast,
} from '@/components/ui'

type Row = Payment & { student: Student | undefined }

function formatLocalMonthDay(iso: string) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso.slice(5, 10).replace('-', '/')
  return `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`
}

export default function PaymentsPage() {
  const toast = useToast()
  const now = new Date()
  const [year, setYear] = useState(now.getFullYear())
  const [month, setMonth] = useState(now.getMonth() + 1)
  const [rows, setRows] = useState<Row[]>([])
  const [loading, setLoading] = useState(true)
  const [generating, setGenerating] = useState(false)
  const [filter, setFilter] = useState<PaymentStatus | '전체'>('전체')
  const [query, setQuery] = useState('')

  const [paying, setPaying] = useState<Row | null>(null)
  const [reverting, setReverting] = useState<Row | null>(null)
  const [editing, setEditing] = useState<Row | null>(null)
  const [noticeOpen, setNoticeOpen] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    const pays = await supabase.from('payments').select('*').eq('billing_year', year).eq('billing_month', month)
    if (pays.error) {
      toast(errorMessage(pays.error), 'error')
      setLoading(false)
      return
    }
    const ids = [...new Set((pays.data ?? []).map((p) => p.student_id))]
    const st = ids.length ? await supabase.from('students').select('*').in('id', ids) : { data: [] as Student[], error: null }
    if (st.error) toast(errorMessage(st.error), 'error')
    const byId = new Map((st.data ?? []).map((s) => [s.id, s]))
    setRows(
      (pays.data ?? [])
        .map((p) => ({ ...p, student: byId.get(p.student_id) }))
        .sort((a, b) => (a.student?.name ?? '').localeCompare(b.student?.name ?? '', 'ko')),
    )
    setLoading(false)
  }, [year, month, toast])

  useEffect(() => { load() }, [load])

  function shiftMonth(delta: number) {
    const d = new Date(year, month - 1 + delta, 1)
    setYear(d.getFullYear())
    setMonth(d.getMonth() + 1)
  }

  async function generate() {
    setGenerating(true)
    const { data, error } = await supabase.rpc('generate_monthly_payments', { p_year: year, p_month: month })
    setGenerating(false)
    if (error) return toast(errorMessage(error), 'error')
    toast(data ? `재원생 ${data}명의 ${month}월 수납 목록을 만들었습니다.` : '새로 만들 항목이 없습니다. (이미 모두 생성됨)')
    load()
  }

  async function markUnpaid() {
    if (!reverting) return
    const target = reverting
    const { error } = await supabase.from('payments').update({ status: '미납', paid_at: null, method: null }).eq('id', target.id)
    setReverting(null)
    if (error) return toast(errorMessage(error), 'error')
    toast(`${target.student?.name} 학생을 미납으로 되돌렸습니다.`)
    load()
  }

  const summary = useMemo(() => {
    const total = rows.reduce((s, r) => s + r.amount, 0)
    const paid = rows.filter((r) => r.status === '완납').reduce((s, r) => s + r.amount, 0)
    const unpaidRows = rows.filter((r) => r.status === '미납')
    return { total, paid, unpaid: total - paid, unpaidCount: unpaidRows.length }
  }, [rows])

  const counts = useMemo(() => {
    const c: Partial<Record<PaymentStatus | '전체', number>> = { 전체: rows.length }
    for (const r of rows) c[r.status] = (c[r.status] ?? 0) + 1
    return c
  }, [rows])

  const visible = rows.filter(
    (r) => (filter === '전체' || r.status === filter) && matchesQuery(query, r.student?.name, r.student?.school, r.student?.parent_phone),
  )
  const unpaidRows = rows.filter((r) => r.status === '미납' && r.student)

  return (
    <>
      <PageHeader
        title="수강료 관리"
        actions={
          <>
            <Button variant="secondary" icon={<ListPlus className="size-4" />} loading={generating} onClick={generate}>
              {month}월 수납 목록 생성
            </Button>
            <Button icon={<BellRing className="size-4" />} disabled={unpaidRows.length === 0} onClick={() => setNoticeOpen(true)}>
              미납 안내 알림톡
            </Button>
          </>
        }
      />

      <div className="mb-4 flex items-center gap-1">
        <button onClick={() => shiftMonth(-1)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label="이전 달">
          <ChevronLeft className="size-5" />
        </button>
        <span className="min-w-32 text-center text-lg font-bold">{year}년 {month}월</span>
        <button onClick={() => shiftMonth(1)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label="다음 달">
          <ChevronRight className="size-5" />
        </button>
      </div>

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Summary label="청구 합계 (예상 매출)" value={formatWon(summary.total)} />
        <Summary label="완납 (확정 매출)" value={formatWon(summary.paid)} tone="green" />
        <Summary label="미납 금액" value={formatWon(summary.unpaid)} tone="rose" />
        <Summary label="미납 인원" value={`${summary.unpaidCount}명`} tone="rose" />
      </div>

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <FilterChips options={PAYMENT_STATUSES} value={filter} onChange={setFilter} counts={counts} />
        <SearchInput value={query} onChange={setQuery} placeholder="이름, 학교, 연락처 검색" />
      </div>

      <Card>
        {loading ? (
          <Spinner />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={<Wallet className="size-10" />}
            title={`${year}년 ${month}월 수납 목록이 없습니다`}
            description="버튼을 누르면 재원생 전원의 청구 내역이 월 수강료 기준으로 만들어집니다."
            action={<Button loading={generating} onClick={generate}>{month}월 수납 목록 생성</Button>}
          />
        ) : visible.length === 0 ? (
          <EmptyState title="조건에 맞는 항목이 없습니다" />
        ) : (
          <ul className="divide-y divide-slate-100">
            {visible.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{r.student?.name ?? '(삭제된 학생)'}</span>
                    <span className="truncate text-xs text-slate-500">{[r.student?.school, r.student?.grade].filter(Boolean).join(' ')}</span>
                    {r.notified_at && r.status === '미납' && <Send className="size-3.5 text-amber-500" aria-label="안내 발송됨" />}
                  </div>
                  <p className="mt-0.5 text-sm text-slate-500">
                    {r.status === '완납'
                      ? `${r.paid_at} · ${r.method ?? '결제수단 미입력'}`
                      : r.student?.payment_day
                        ? `결제일 매월 ${r.student.payment_day}일`
                        : '결제일 미지정'}
                    {r.memo && ` · ${r.memo}`}
                  </p>
                </div>
                <span className="text-right font-semibold tabular-nums">{formatWon(r.amount)}</span>
                <StatusBadge status={r.status} />
                <div className="flex gap-1">
                  {r.status === '미납' ? (
                    <Button size="sm" onClick={() => setPaying(r)}>완납 처리</Button>
                  ) : (
                    <Button size="sm" variant="secondary" onClick={() => setReverting(r)}>미납으로</Button>
                  )}
                  <Button size="sm" variant="ghost" onClick={() => setEditing(r)} aria-label="수정"><Pencil className="size-4" /></Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <PayModal row={paying} onClose={() => setPaying(null)} onDone={() => { setPaying(null); load() }} />
      <ConfirmDialog
        open={!!reverting}
        title="미납으로 되돌리기"
        message={`${reverting?.student?.name} 학생의 ${reverting?.billing_month}월 수납 상태를 미납으로 되돌릴까요?\n저장된 납부일과 결제 수단 기록이 초기화됩니다.`}
        confirmText="미납으로 변경"
        danger
        onConfirm={markUnpaid}
        onClose={() => setReverting(null)}
      />
      <EditModal row={editing} onClose={() => setEditing(null)} onDone={() => { setEditing(null); load() }} />
      <NoticeModal
        open={noticeOpen}
        rows={unpaidRows}
        year={year}
        month={month}
        onClose={() => setNoticeOpen(false)}
        onDone={() => { setNoticeOpen(false); load() }}
      />
    </>
  )
}

function Summary({ label, value, tone }: { label: string; value: string; tone?: 'green' | 'rose' }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4">
      <p className="text-xs text-slate-500">{label}</p>
      <p className={cn('mt-1 text-lg font-bold tabular-nums', tone === 'green' && 'text-emerald-600', tone === 'rose' && 'text-rose-600')}>{value}</p>
    </div>
  )
}

/** 완납 처리: 납부일 + 결제 수단 */
function PayModal({ row, onClose, onDone }: { row: Row | null; onClose: () => void; onDone: () => void }) {
  const toast = useToast()
  const [paidAt, setPaidAt] = useState(toDateString())
  const [method, setMethod] = useState<PaymentMethod>('계좌이체')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (row) {
      setPaidAt(toDateString())
      setMethod('계좌이체')
    }
  }, [row])

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!row) return
    setSaving(true)
    const { error } = await supabase.from('payments').update({ status: '완납', paid_at: paidAt, method }).eq('id', row.id)
    setSaving(false)
    if (error) return toast(errorMessage(error), 'error')
    toast(`${row.student?.name} 학생 완납 처리했습니다.`)
    onDone()
  }

  return (
    <Modal
      open={!!row}
      onClose={onClose}
      title="완납 처리"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>취소</Button>
          <Button type="submit" form="pay-form" loading={saving}>완납 처리</Button>
        </>
      }
    >
      {row && (
        <form id="pay-form" onSubmit={onSubmit} className="space-y-4">
          <p className="rounded-xl bg-slate-50 p-4 text-sm">
            <span className="font-semibold">{row.student?.name}</span> · {row.billing_year}년 {row.billing_month}월 ·{' '}
            <span className="font-semibold">{formatWon(row.amount)}</span>
          </p>
          <Field label="납부일" required>
            <Input type="date" required value={paidAt} onChange={(e) => setPaidAt(e.target.value)} />
          </Field>
          <Field label="결제 수단" required>
            <div className="grid grid-cols-3 gap-2">
              {PAYMENT_METHODS.map((m) => (
                <button
                  type="button"
                  key={m}
                  onClick={() => setMethod(m)}
                  className={cn(
                    'h-10 rounded-lg border text-sm font-medium',
                    method === m ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-200 text-slate-600',
                  )}
                >
                  {m}
                </button>
              ))}
            </div>
          </Field>
        </form>
      )}
    </Modal>
  )
}

/** 청구 금액·메모 수정, 청구 삭제 */
function EditModal({ row, onClose, onDone }: { row: Row | null; onClose: () => void; onDone: () => void }) {
  const toast = useToast()
  const [amount, setAmount] = useState('')
  const [memo, setMemo] = useState('')
  const [method, setMethod] = useState<PaymentMethod | ''>('')
  const [paidAt, setPaidAt] = useState('')
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    if (row) {
      setAmount(row.amount.toLocaleString('ko-KR'))
      setMemo(row.memo ?? '')
      setMethod(row.method ?? '')
      setPaidAt(row.paid_at ?? '')
    }
  }, [row])

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!row) return
    setSaving(true)
    const paid = row.status === '완납'
    const { error } = await supabase
      .from('payments')
      .update({
        amount: Number(onlyDigits(amount) || 0),
        memo: memo.trim() || null,
        ...(paid ? { method: method || null, paid_at: paidAt || row.paid_at } : {}),
      })
      .eq('id', row.id)
    setSaving(false)
    if (error) return toast(errorMessage(error), 'error')
    toast('수납 정보를 수정했습니다.')
    onDone()
  }

  async function onDelete() {
    if (!row) return
    const { error } = await supabase.from('payments').delete().eq('id', row.id)
    if (error) return toast(errorMessage(error), 'error')
    toast('청구 내역을 삭제했습니다.')
    setDeleting(false)
    onDone()
  }

  return (
    <>
      <Modal
        open={!!row}
        onClose={onClose}
        title={`${row?.student?.name ?? ''} ${row?.billing_month ?? ''}월 수납 정보`}
        footer={
          <>
            <Button variant="ghost" className="mr-auto text-rose-600" icon={<Trash2 className="size-4" />} onClick={() => setDeleting(true)}>
              청구 삭제
            </Button>
            <Button variant="secondary" onClick={onClose}>취소</Button>
            <Button type="submit" form="payment-edit-form" loading={saving}>저장</Button>
          </>
        }
      >
        {row && (
          <form id="payment-edit-form" onSubmit={onSubmit} className="grid grid-cols-2 gap-4">
            <Field label="청구 금액 (원)" className="col-span-2" hint="할인·추가 수업 등으로 이번 달만 금액이 다를 때 수정하세요.">
              <Input inputMode="numeric" value={amount} onChange={(e) => setAmount(formatAmountInput(e.target.value))} />
            </Field>
            {row.status === '완납' && (
              <>
                <Field label="납부일">
                  <Input type="date" value={paidAt} onChange={(e) => setPaidAt(e.target.value)} />
                </Field>
                <Field label="결제 수단">
                  <Select value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
                    <option value="">선택</option>
                    {PAYMENT_METHODS.map((m) => <option key={m}>{m}</option>)}
                  </Select>
                </Field>
              </>
            )}
            <Field label="메모" className="col-span-2">
              <Textarea value={memo} onChange={(e) => setMemo(e.target.value)} className="min-h-16" placeholder="예: 형제 할인 10%" />
            </Field>
          </form>
        )}
      </Modal>
      <ConfirmDialog
        open={deleting}
        title="청구 삭제"
        message={`${row?.student?.name} 학생의 ${row?.billing_month}월 청구 내역을 삭제할까요?\n(이번 달 수강하지 않는 경우 등)`}
        confirmText="삭제"
        danger
        onConfirm={onDelete}
        onClose={() => setDeleting(false)}
      />
    </>
  )
}

/** 미납자 수강료 안내 알림톡 */
function NoticeModal({ open, rows, year, month, onClose, onDone }: {
  open: boolean
  rows: Row[]
  year: number
  month: number
  onClose: () => void
  onDone: () => void
}) {
  const toast = useToast()
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [sending, setSending] = useState(false)

  useEffect(() => {
    if (open) setSelected(new Set(rows.map((r) => r.id)))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const contentOf = (r: Row) =>
    paymentMessage({ studentName: r.student!.name, year, month, amount: r.amount, payDay: r.student!.payment_day })

  async function send() {
    setSending(true)
    try {
      const targets = rows.filter((r) => selected.has(r.id))
      const res = await sendAlimtalk(
        targets.map((r) => ({
          type: 'payment' as const,
          studentId: r.student_id,
          to: r.student!.parent_phone,
          ...contentOf(r),
          refTable: 'payments' as const,
          refId: r.id,
        })),
      )
      if (res.okIds.length) {
        const { error } = await supabase.from('payments').update({ notified_at: new Date().toISOString() }).in('id', res.okIds)
        if (error) throw error
      }
      toast(`수강료 안내 ${res.okIds.length}건 발송${res.failed.length ? `, 실패 ${res.failed.length}건` : ''}${res.simulated ? ' (시뮬레이션)' : ''}`)
      onDone()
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
      title={`${month}월 수강료 미납 안내`}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>취소</Button>
          <Button icon={<Send className="size-4" />} loading={sending} disabled={selected.size === 0} onClick={send}>
            {selected.size}건 발송
          </Button>
        </>
      }
    >
      <ul className="space-y-2">
        {rows.map((r) => {
          const on = selected.has(r.id)
          const text = contentOf(r).text
          return (
            <li key={r.id} className={cn('rounded-xl border p-3', on ? 'border-brand-200 bg-brand-50/40' : 'border-slate-200 opacity-60')}>
              <div className="mb-2 flex items-center gap-2 text-sm">
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() =>
                      setSelected((prev) => {
                        const next = new Set(prev)
                        if (next.has(r.id)) next.delete(r.id)
                        else next.add(r.id)
                        return next
                      })
                    }
                    className="size-4 accent-brand-600"
                  />
                  <span className="font-medium">{r.student?.name}</span>
                  <span className="truncate text-xs text-slate-500">{formatPhone(r.student?.parent_phone)}</span>
                  {r.notified_at && (
                    <span className="ml-auto text-xs text-amber-600">이전 발송 {formatLocalMonthDay(r.notified_at)}</span>
                  )}
                </label>
                <CopyButton text={text} label={r.student?.name} />
              </div>
              <p className="rounded-lg bg-white p-3 text-sm whitespace-pre-line shadow-sm">{text}</p>
            </li>
          )
        })}
      </ul>
    </Modal>
  )
}
