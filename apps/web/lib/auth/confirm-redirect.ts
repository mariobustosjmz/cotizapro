import { safeNextPath } from './safe-next'

const DEFAULT_NEXT = '/onboarding'

/**
 * Destino tras abrir la liga del correo. GoTrue ya confirmó el correo antes de redirigir;
 * el canje del código solo funciona en el navegador donde se registró (PKCE), así que en otro
 * dispositivo se pide iniciar sesión.
 */
export function confirmRedirectPath(next: string | null, exchanged: boolean): string {
  const target = safeNextPath(next) ?? DEFAULT_NEXT
  return exchanged ? target : `/login?success=email-confirmed&next=${encodeURIComponent(target)}`
}

/** Liga a la que GoTrue regresa después de confirmar; sin URL de la app se deja la de GoTrue. */
export function signupConfirmUrl(appUrl: string | undefined, next: string): string | undefined {
  if (!appUrl) return undefined
  return `${appUrl.replace(/\/$/, '')}/auth/confirm?next=${encodeURIComponent(next)}`
}
