/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string
  readonly VITE_SUPABASE_ANON_KEY?: string
  readonly VITE_ACADEMY_NAME?: string
  /** 'simulate' 이면 Edge Function 을 부르지 않고 항상 시뮬레이션 */
  readonly VITE_ALIMTALK_MODE?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
