// Supabase Edge Function: send-alimtalk
// ---------------------------------------------------------------
// 프론트엔드에서 supabase.functions.invoke('send-alimtalk', { body: { messages } }) 로 호출합니다.
//
// 1) 로그인한 사용자(원장/강사)인지 확인
// 2) Solapi 키·템플릿이 설정돼 있으면 카카오 알림톡(ATA) 발송, 없으면 시뮬레이션
// 3) 결과를 alimtalk_logs 테이블에 기록
//
// 필요한 시크릿 (Supabase 대시보드 → Edge Functions → Secrets)
//   SOLAPI_API_KEY, SOLAPI_API_SECRET   Solapi 콘솔 → API Key 관리
//   SOLAPI_SENDER                        등록된 발신번호 (대체 문자 발송용, 숫자만)
//   SOLAPI_PFID                          연동된 카카오 채널의 pfId (KA01PF...)
//   SOLAPI_TEMPLATE_ATTENDANCE           승인된 템플릿 ID (KA01TP...)
//   SOLAPI_TEMPLATE_REPORT
//   SOLAPI_TEMPLATE_PAYMENT
// 하나라도 없으면 해당 메시지는 실제 발송 없이 status='simulated' 로 기록됩니다.
// ---------------------------------------------------------------
import { createClient } from 'npm:@supabase/supabase-js@2'

type MessageType = 'attendance' | 'report' | 'payment' | 'etc'

interface InMessage {
  type: MessageType
  studentId: string
  to: string
  text: string
  variables: Record<string, string>
  refTable: 'attendance' | 'daily_log_entries' | 'payments'
  refId: string
}

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

const env = (k: string) => Deno.env.get(k)?.trim() || ''

const MAX_MESSAGES = 300
const CONCURRENCY = 5
const REF_TABLES = new Set(['attendance', 'daily_log_entries', 'payments'])
const TYPES = new Set(['attendance', 'report', 'payment', 'etc'])

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'POST 만 허용됩니다.' }, 405)

  const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false },
  })

  // ── 1. 로그인 사용자 확인 ───────────────────────────────
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? ''
  const { data: userData, error: userError } = await admin.auth.getUser(token)
  if (userError || !userData.user) return json({ error: '로그인이 필요합니다.' }, 401)
  const userId = userData.user.id

  // ── 2. 입력 검증 ────────────────────────────────────────
  let messages: InMessage[]
  try {
    const body = await req.json()
    messages = body?.messages
  } catch {
    return json({ error: '요청 본문이 올바른 JSON 이 아닙니다.' }, 400)
  }
  if (!Array.isArray(messages) || messages.length === 0) return json({ error: 'messages 가 비어 있습니다.' }, 400)
  if (messages.length > MAX_MESSAGES) return json({ error: `한 번에 최대 ${MAX_MESSAGES}건까지 보낼 수 있습니다.` }, 400)
  for (const m of messages) {
    if (
      !m || !TYPES.has(m.type) || !REF_TABLES.has(m.refTable) || typeof m.refId !== 'string' ||
      typeof m.to !== 'string' || !/^\d{9,11}$/.test(m.to.replace(/\D/g, '')) || typeof m.text !== 'string'
    ) {
      return json({ error: '메시지 형식이 올바르지 않습니다.' }, 400)
    }
  }

  // ── 3. 발송 (또는 시뮬레이션) ───────────────────────────
  const config = {
    apiKey: env('SOLAPI_API_KEY'),
    apiSecret: env('SOLAPI_API_SECRET'),
    sender: env('SOLAPI_SENDER').replace(/\D/g, ''),
    pfId: env('SOLAPI_PFID'),
    templates: {
      attendance: env('SOLAPI_TEMPLATE_ATTENDANCE'),
      report: env('SOLAPI_TEMPLATE_REPORT'),
      payment: env('SOLAPI_TEMPLATE_PAYMENT'),
      etc: '',
    } as Record<MessageType, string>,
  }
  const solapiReady = Boolean(config.apiKey && config.apiSecret && config.sender && config.pfId)

  type Outcome = { m: InMessage; status: 'success' | 'failed' | 'simulated'; providerId?: string; error?: string; templateId?: string }
  const outcomes: Outcome[] = []

  await runPool(messages, CONCURRENCY, async (m) => {
    const templateId = config.templates[m.type]
    if (!solapiReady || !templateId) {
      outcomes.push({ m, status: 'simulated' })
      return
    }
    try {
      const res = await sendSolapi(config, m, templateId)
      outcomes.push({ m, templateId, ...res })
    } catch (e) {
      outcomes.push({ m, templateId, status: 'failed', error: e instanceof Error ? e.message : String(e) })
    }
  })

  // ── 4. 발송 이력 기록 ───────────────────────────────────
  const { error: logError } = await admin.from('alimtalk_logs').insert(
    outcomes.map((o) => ({
      type: o.m.type,
      student_id: o.m.studentId || null,
      recipient_phone: o.m.to.replace(/\D/g, ''),
      template_id: o.templateId ?? null,
      message: o.m.text,
      status: o.status,
      provider_message_id: o.providerId ?? null,
      error_message: o.error ?? null,
      ref_table: o.m.refTable,
      ref_id: o.m.refId,
      sent_by: userId,
    })),
  )
  if (logError) console.error('[send-alimtalk] 이력 기록 실패', logError)

  return json({
    okIds: outcomes.filter((o) => o.status !== 'failed').map((o) => o.m.refId),
    failed: outcomes.filter((o) => o.status === 'failed').map((o) => ({ refId: o.m.refId, error: o.error ?? '발송 실패' })),
    simulated: outcomes.some((o) => o.status === 'simulated'),
  })
})

// ─────────────────────────────────────────────────────────────
// Solapi
// ─────────────────────────────────────────────────────────────

/** Solapi 인증 헤더: HMAC-SHA256(apiSecret, date + salt) */
async function solapiAuthHeader(apiKey: string, apiSecret: string) {
  const date = new Date().toISOString()
  const salt = toHex(crypto.getRandomValues(new Uint8Array(32)))
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(apiSecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(date + salt))
  return `HMAC-SHA256 apiKey=${apiKey}, date=${date}, salt=${salt}, signature=${toHex(new Uint8Array(sig))}`
}

async function sendSolapi(
  config: { apiKey: string; apiSecret: string; sender: string; pfId: string },
  m: InMessage,
  templateId: string,
): Promise<{ status: 'success' | 'failed'; providerId?: string; error?: string }> {
  const res = await fetch('https://api.solapi.com/messages/v4/send-many/detail', {
    method: 'POST',
    headers: {
      Authorization: await solapiAuthHeader(config.apiKey, config.apiSecret),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messages: [
        {
          to: m.to.replace(/\D/g, ''),
          from: config.sender,
          type: 'ATA',
          kakaoOptions: {
            pfId: config.pfId,
            templateId,
            variables: m.variables ?? {},
            disableSms: false, // 알림톡 실패 시 문자 대체 발송
          },
        },
      ],
    }),
  })

  const body = await res.json().catch(() => ({}))
  if (!res.ok) {
    return { status: 'failed', error: `${body?.errorCode ?? res.status}: ${body?.errorMessage ?? 'Solapi 요청 실패'}` }
  }
  const failed = body?.failedMessageList?.[0]
  if (failed) return { status: 'failed', error: `${failed.statusCode ?? ''} ${failed.statusMessage ?? '접수 실패'}`.trim() }
  const ok = body?.messageList?.[0]
  return { status: 'success', providerId: ok?.messageId ?? body?.groupInfo?.groupId }
}

// ─────────────────────────────────────────────────────────────

function toHex(bytes: Uint8Array) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

async function runPool<T>(items: T[], size: number, fn: (item: T) => Promise<void>) {
  let i = 0
  const workers = Array.from({ length: Math.min(size, items.length) }, async () => {
    while (i < items.length) await fn(items[i++])
  })
  await Promise.all(workers)
}
