import {
  CalendarDays,
  ClipboardCheck,
  LayoutDashboard,
  MessageSquareText,
  NotebookPen,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react'

export interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  /** 모바일 하단 탭바에 바로 노출할지 여부 (나머지는 '더보기') */
  mobile?: boolean
}

export const NAV_ITEMS: NavItem[] = [
  { to: '/', label: '대시보드', icon: LayoutDashboard, mobile: true },
  { to: '/consultations', label: '상담', icon: MessageSquareText },
  { to: '/students', label: '학생', icon: Users, mobile: true },
  { to: '/classes', label: '반·시간표', icon: CalendarDays, mobile: true },
  { to: '/attendance', label: '출결', icon: ClipboardCheck, mobile: true },
  { to: '/daily-logs', label: '수업기록', icon: NotebookPen },
  { to: '/payments', label: '수강료', icon: Wallet },
]
