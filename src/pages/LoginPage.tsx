import { useState, type FormEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { GraduationCap } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth'
import { isSupabaseConfigured } from '@/lib/supabase'
import { errorMessage } from '@/lib/utils'
import { ACADEMY_NAME } from '@/lib/alimtalk'
import { Button, Field, Input } from '@/components/ui'

export default function LoginPage() {
  const { session, signIn } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const from = (location.state as { from?: string } | null)?.from ?? '/'

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  if (session) return <Navigate to={from} replace />

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      await signIn(email.trim(), password)
      navigate(from, { replace: true })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-gradient-to-b from-brand-50 to-slate-50 p-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="mb-3 flex size-12 items-center justify-center rounded-2xl bg-brand-600 text-white shadow-lg shadow-brand-600/20">
            <GraduationCap className="size-6" />
          </div>
          <h1 className="text-xl font-bold">{ACADEMY_NAME}</h1>
          <p className="mt-1 text-sm text-slate-500">원장·강사 계정으로 로그인하세요</p>
        </div>

        <form onSubmit={onSubmit} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          {!isSupabaseConfigured && (
            <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
              Supabase 설정(.env.local)이 없습니다. 관리자에게 문의하세요.
            </p>
          )}
          <Field label="이메일">
            <Input
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
          </Field>
          <Field label="비밀번호">
            <Input
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
          {error && <p className="text-sm text-rose-600">{error}</p>}
          <Button type="submit" className="w-full" loading={submitting}>
            로그인
          </Button>
        </form>
        <p className="mt-4 text-center text-xs text-slate-400">
          계정은 원장님이 Supabase 대시보드에서 발급합니다.
        </p>
      </div>
    </main>
  )
}
