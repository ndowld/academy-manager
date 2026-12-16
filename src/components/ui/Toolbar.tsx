import { Search } from 'lucide-react'
import { cn } from '@/lib/utils'

/** 상태 필터 칩 */
export function FilterChips<T extends string>({ options, value, onChange, counts }: {
  options: readonly T[]
  value: T | '전체'
  onChange: (v: T | '전체') => void
  counts?: Partial<Record<T | '전체', number>>
}) {
  const all = ['전체', ...options] as (T | '전체')[]
  return (
    <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
      {all.map((o) => (
        <button
          key={o}
          onClick={() => onChange(o)}
          className={cn(
            'shrink-0 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors',
            value === o ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50',
          )}
        >
          {o}
          {counts?.[o] !== undefined && <span className="ml-1 opacity-70">{counts[o]}</span>}
        </button>
      ))}
    </div>
  )
}

export function SearchInput({ value, onChange, placeholder }: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
}) {
  return (
    <div className="relative w-full sm:w-64">
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="h-10 w-full rounded-lg border border-slate-200 bg-white pr-3 pl-9 text-sm focus:border-brand-500 focus:ring-2 focus:ring-brand-100 focus:outline-none"
      />
    </div>
  )
}
