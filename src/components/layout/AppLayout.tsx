import { useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { GraduationCap, LogOut, Menu } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth'
import { cn } from '@/lib/utils'
import { Modal } from '@/components/ui'
import { NAV_ITEMS } from './nav'
import { ACADEMY_NAME } from '@/lib/alimtalk'

export function AppLayout() {
  const { user, signOut } = useAuth()
  const [moreOpen, setMoreOpen] = useState(false)
  const { pathname } = useLocation()
  const moreActive = NAV_ITEMS.some((n) => !n.mobile && pathname.startsWith(n.to))

  return (
    <div className="min-h-dvh lg:flex">
      {/* ── PC: 좌측 사이드바 ───────────────────────── */}
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="flex items-center gap-2.5 px-5 py-5">
          <div className="flex size-9 items-center justify-center rounded-xl bg-brand-600 text-white">
            <GraduationCap className="size-5" />
          </div>
          <span className="truncate font-bold">{ACADEMY_NAME}</span>
        </div>
        <nav className="flex-1 space-y-0.5 px-3">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
                  isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-50',
                )
              }
            >
              <Icon className="size-[18px]" />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-slate-100 p-3">
          <p className="truncate px-3 pb-2 text-xs text-slate-400">{user?.email}</p>
          <button
            onClick={signOut}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-slate-600 hover:bg-slate-50"
          >
            <LogOut className="size-[18px]" />
            로그아웃
          </button>
        </div>
      </aside>

      {/* ── 본문 ─────────────────────────────────────── */}
      <main className="min-w-0 flex-1 px-4 pt-5 pb-28 sm:px-6 lg:px-10 lg:pt-8 lg:pb-12">
        <div className="mx-auto max-w-6xl">
          <Outlet />
        </div>
      </main>

      {/* ── 모바일: 하단 탭바 ───────────────────────── */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        <div className="grid grid-cols-5">
          {NAV_ITEMS.filter((n) => n.mobile).map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                cn(
                  'flex flex-col items-center gap-1 py-2 text-[11px] font-medium',
                  isActive ? 'text-brand-600' : 'text-slate-500',
                )
              }
            >
              <Icon className="size-5" />
              {label}
            </NavLink>
          ))}
          <button
            onClick={() => setMoreOpen(true)}
            className={cn(
              'flex flex-col items-center gap-1 py-2 text-[11px] font-medium',
              moreActive ? 'text-brand-600' : 'text-slate-500',
            )}
          >
            <Menu className="size-5" />
            더보기
          </button>
        </div>
      </nav>

      <Modal open={moreOpen} onClose={() => setMoreOpen(false)} title="메뉴">
        <div className="grid grid-cols-3 gap-2">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              onClick={() => setMoreOpen(false)}
              className={({ isActive }) =>
                cn(
                  'flex flex-col items-center gap-2 rounded-xl border p-4 text-sm font-medium',
                  isActive ? 'border-brand-200 bg-brand-50 text-brand-700' : 'border-slate-200 text-slate-600',
                )
              }
            >
              <Icon className="size-5" />
              {label}
            </NavLink>
          ))}
        </div>
        <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-4">
          <span className="truncate text-xs text-slate-400">{user?.email}</span>
          <button onClick={signOut} className="flex items-center gap-1.5 text-sm text-slate-600">
            <LogOut className="size-4" /> 로그아웃
          </button>
        </div>
      </Modal>
    </div>
  )
}
