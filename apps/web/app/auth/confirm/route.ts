import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase/server'
import { confirmRedirectPath } from '@/lib/auth/confirm-redirect'
import { logger } from '@/lib/logger'

export const dynamic = 'force-dynamic'

/** Regreso de la liga de confirmación de correo: canjea el código por sesión y sigue al siguiente paso. */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl
  const code = searchParams.get('code')
  let exchanged = false
  if (code) {
    const supabase = await createServerClient()
    const { error } = await supabase.auth.exchangeCodeForSession(code)
    exchanged = !error
    if (error) logger.warn('Email confirmation code exchange failed', { code: error.code })
  }
  return NextResponse.redirect(new URL(confirmRedirectPath(searchParams.get('next'), exchanged), origin))
}
