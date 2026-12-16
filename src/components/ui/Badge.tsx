import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export type Tone = 'slate' | 'blue' | 'green' | 'amber' | 'rose' | 'violet'

const tones: Record<Tone, string> = {
  slate: 'bg-slate-100 text-slate-600',
  blue: 'bg-blue-50 text-blue-700',
  green: 'bg-emerald-50 text-emerald-700',
  amber: 'bg-amber-50 text-amber-700',
  rose: 'bg-rose-50 text-rose-700',
  violet: 'bg-violet-50 text-violet-700',
}

export function Badge({ tone = 'slate', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span className={cn('inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap', tones[tone])}>
      {children}
    </span>
  )
}

/** 상태값 → 배지 색상 */
export const STATUS_TONE: Record<string, Tone> = {
  상담대기: 'amber',
  상담완료: 'blue',
  등록확정: 'green',
  보류: 'slate',
  재원: 'green',
  휴원: 'amber',
  퇴원: 'slate',
  출석: 'green',
  지각: 'amber',
  결석: 'rose',
  보강: 'violet',
  미납: 'rose',
  완납: 'green',
}

export function StatusBadge({ status }: { status: string }) {
  return <Badge tone={STATUS_TONE[status] ?? 'slate'}>{status}</Badge>
}
