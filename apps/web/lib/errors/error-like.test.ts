import { describe, expect, it } from 'vitest'
import { asErrorLike } from './error-like'

describe('asErrorLike', () => {
  it('lee un Error', () => {
    const e = new TypeError('falló')
    expect(asErrorLike(e)).toMatchObject({ name: 'TypeError', message: 'falló' })
  })

  it('lee un error de PostgREST con código', () => {
    expect(asErrorLike({ code: 'PGRST116', message: 'sin filas' })).toEqual({ name: undefined, message: 'sin filas', code: 'PGRST116', stack: undefined })
  })

  it('ignora campos que no son texto', () => {
    expect(asErrorLike({ code: 42, message: null })).toEqual({ name: undefined, message: undefined, code: undefined, stack: undefined })
  })

  it('acepta texto suelto, null y undefined', () => {
    expect(asErrorLike('boom')).toEqual({ message: 'boom' })
    expect(asErrorLike(null)).toEqual({ message: undefined })
    expect(asErrorLike(undefined)).toEqual({ message: undefined })
  })
})
