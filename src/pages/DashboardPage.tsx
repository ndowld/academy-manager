import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarDays, ChevronRight, MessageSquareText, Users, Wallet } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { WEEKDAYS, type AttendanceStatus } from '@/lib/constants'
import { errorMessage, formatWon, hhmm, toDateString } from '@/lib/utils'
import type { ClassRoom } from '@/types/database'
import { Badge, Card, EmptyState, PageHeader, Spinner, StatusBadge, useToast } from '@/components/ui'

interface TodayClass extends ClassRoom {
  enrolled: number
  counts: Partial<Record<AttendanceStatus, number>>
}

interface Stats {
  activeStudents: number
  pendingConsultations: number
  unpaidCount: number
  expected: number
  confirmed: number
  paymentsGenerated: boolean
}

export default function DashboardPage() {
  const toast = useToast()
  const [loading, setLoading] = useState(true)
  const [classes, setClasses] = useState<TodayClass[]>([])
  const [stats, setStats] = useState<Stats | null>(null)

  const now = new Date()
  const today = toDateString(now)
  const dow = now.getDay()
  const year = now.getFullYear()
  const month = now.getMonth() + 1

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const [cls, pending, students, pays, att] = await Promise.all([
          supabase.from('classes').select('*').eq('is_active', true).contains('days_of_week', [dow]).order('start_time'),
          supabase.from('consultations').select('id', { count: 'exact', head: true }).eq('status', '상담대기'),
          supabase.from('students').select('id, monthly_fee').eq('status', '재원'),
          supabase.from('payments').select('amount, status').eq('billing_year', year).eq('billing_month', month),
          supabase.from('attendance').select('class_id, status').eq('attend_date', today),
        ])
        for (const r of [cls, pending, students, pays, att]) if (r.error) throw r.error

        const classIds = (cls.data ?? []).map((c) => c.id)
        const enr = classIds.length
          ? await supabase.from('enrollments').select('class_id').in('class_id', classIds)
          : { data: [] as { class_id: string }[], error: null }
        if (enr.error) throw enr.error

        const todayClasses: TodayClass[] = (cls.data ?? []).map((c) => {
          const counts: TodayClass['counts'] = {}
          for (const a of att.data ?? []) if (a.class_id === c.id) counts[a.status] = (counts[a.status] ?? 0) + 1
          return { ...c, enrolled: (enr.data ?? []).filter((e) => e.class_id === c.id).length, counts }
        })

        const payRows = pays.data ?? []
        const generated = payRows.length > 0
        const s: Stats = {
          activeStudents: students.data?.length ?? 0,
          pendingConsultations: pending.count ?? 0,
          unpaidCount: payRows.filter((p) => p.status === '미납').length,
          expected: generated
            ? payRows.reduce((sum, p) => sum + p.amount, 0)
            : (students.data ?? []).reduce((sum, st) => sum + st.monthly_fee, 0),
          confirmed: payRows.filter((p) => p.status === '완납').reduce((sum, p) => sum + p.amount, 0),
          paymentsGenerated: generated,
        }
        if (!cancelled) {
          setClasses(todayClasses)
          setStats(s)
        }
      } catch (e) {
        toast(errorMessage(e), 'error')
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [dow, month, today, toast, year])

  if (loading) return <Spinner />

  return (
    <>
      <PageHeader
        title="대시보드"
        description={`${month}월 ${now.getDate()}일 (${WEEKDAYS[dow]}) 오늘의 학원 현황`}
      />

      {stats && (
        <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard to="/students" icon={<Users className="size-5" />} label="재원생" value={`${stats.activeStudents}명`} />
          <StatCard
            to="/consultations"
            icon={<MessageSquareText className="size-5" />}
            label="미처리 상담"
            value={`${stats.pendingConsultations}건`}
            highlight={stats.pendingConsultations > 0}
          />
          <StatCard
            to="/payments"
            icon={<Wallet className="size-5" />}
            label={`${month}월 미납`}
            value={stats.paymentsGenerated ? `${stats.unpaidCount}명` : '-'}
            sub={stats.paymentsGenerated ? undefined : '수납 목록 미생성'}
            highlight={stats.unpaidCount > 0}
          />
          <StatCard
            to="/payments"
            icon={<Wallet className="size-5" />}
            label={`${month}월 매출`}
            value={formatWon(stats.confirmed)}
            sub={`예상 ${formatWon(stats.expected)}`}
          />
        </div>
      )}

      <Card>
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h2 className="font-semibold">오늘 수업</h2>
          <Link to="/attendance" className="flex items-center text-sm text-brand-600">
            출결 체크 <ChevronRight className="size-4" />
          </Link>
        </div>
        {classes.length === 0 ? (
          <EmptyState icon={<CalendarDays className="size-10" />} title="오늘 예정된 수업이 없습니다" />
        ) : (
          <ul className="divide-y divide-slate-100">
            {classes.map((c) => {
              const checked = Object.values(c.counts).reduce((a, b) => a + (b ?? 0), 0)
              return (
                <li key={c.id} className="flex flex-wrap items-center gap-3 px-5 py-4">
                  <span className="h-10 w-1 rounded-full" style={{ background: c.color ?? '#3b82f6' }} />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{c.name}</p>
                    <p className="text-sm text-slate-500">
                      {hhmm(c.start_time)}–{hhmm(c.end_time)}
                      {c.teacher_name && ` · ${c.teacher_name}`} · {c.enrolled}명
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {checked === 0 ? (
                      <Badge>출결 미체크</Badge>
                    ) : (
                      (Object.entries(c.counts) as [AttendanceStatus, number][]).map(([st, n]) => (
                        <span key={st} className="flex items-center gap-1">
                          <StatusBadge status={st} />
                          <span className="text-xs text-slate-500">{n}</span>
                        </span>
                      ))
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </Card>
    </>
  )
}

function StatCard({ to, icon, label, value, sub, highlight }: {
  to: string
  icon: React.ReactNode
  label: string
  value: string
  sub?: string
  highlight?: boolean
}) {
  return (
    <Link to={to} className="rounded-2xl border border-slate-200 bg-white p-4 transition-colors hover:border-brand-200">
      <div className={highlight ? 'text-rose-500' : 'text-slate-400'}>{icon}</div>
      <p className="mt-3 text-sm text-slate-500">{label}</p>
      <p className="mt-0.5 text-lg font-bold sm:text-xl">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-slate-400">{sub}</p>}
    </Link>
  )
}
