import { Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from '@/hooks/useAuth'
import { ToastProvider } from '@/components/ui'
import { AppLayout } from '@/components/layout/AppLayout'
import { RequireAuth } from '@/components/layout/RequireAuth'
import LoginPage from '@/pages/LoginPage'
import DashboardPage from '@/pages/DashboardPage'
import ConsultationsPage from '@/pages/ConsultationsPage'
import StudentsPage from '@/pages/StudentsPage'
import ClassesPage from '@/pages/ClassesPage'
import ComingSoonPage from '@/pages/ComingSoonPage'

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route element={<RequireAuth />}>
            <Route element={<AppLayout />}>
              <Route index element={<DashboardPage />} />
              <Route path="consultations" element={<ConsultationsPage />} />
              <Route path="students" element={<StudentsPage />} />
              <Route path="classes" element={<ClassesPage />} />
              <Route path="attendance" element={<ComingSoonPage title="출결 관리" />} />
              <Route path="daily-logs" element={<ComingSoonPage title="수업 기록" />} />
              <Route path="payments" element={<ComingSoonPage title="수강료 관리" />} />
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </ToastProvider>
    </AuthProvider>
  )
}
