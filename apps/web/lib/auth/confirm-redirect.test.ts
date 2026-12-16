import { describe, expect, it } from 'vitest'
import { confirmRedirectPath, signupConfirmUrl } from './confirm-redirect'

describe('destino después de confirmar el correo', () => {
  it('con sesión canjeada va a la ruta pedida', () => {
    expect(confirmRedirectPath('/invite/abc', true)).toBe('/invite/abc')
  })

  it('sin ruta pedida va a onboarding', () => {
    expect(confirmRedirectPath(null, true)).toBe('/onboarding')
  })

  it('una ruta externa se ignora', () => {
    expect(confirmRedirectPath('//malicioso.com', true)).toBe('/onboarding')
    expect(confirmRedirectPath('https://malicioso.com', true)).toBe('/onboarding')
  })

  it('si no se pudo canjear (otro navegador o liga vieja) manda a iniciar sesión con aviso', () => {
    expect(confirmRedirectPath('/onboarding', false)).toBe('/login?success=email-confirmed&next=%2Fonboarding')
  })
})

describe('liga de confirmación del registro', () => {
  it('apunta a /auth/confirm con la ruta siguiente codificada', () => {
    expect(signupConfirmUrl('https://cotizapro.mariobustos.io', '/invite/tok')).toBe(
      'https://cotizapro.mariobustos.io/auth/confirm?next=%2Finvite%2Ftok',
    )
  })

  it('sin URL de la app no fija liga (GoTrue usa su SITE_URL)', () => {
    expect(signupConfirmUrl(undefined, '/onboarding')).toBeUndefined()
  })
})
