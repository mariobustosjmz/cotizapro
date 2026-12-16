import { describe, expect, it, vi } from 'vitest'
import { firstForeignRef, type OrgRefsDb } from './org-refs'

const ORG = '00000000-0000-0000-00c0-000000000001'
const CLIENT = '00000000-0000-0000-0000-0000000000c1'
const QUOTE = '00000000-0000-0000-0000-0000000000a1'
const USER = '00000000-0000-0000-0000-0000000000b1'

type Row = { id: string } | null
type Result = { data: Row; error: { code: string } | null }

/** Responde por tabla; registra qué tablas se consultaron. */
function fakeDb(byTable: Readonly<Record<string, Result>>) {
  const tables: string[] = []
  const db = {
    from: vi.fn((table: string) => {
      tables.push(table)
      const chain = {
        select: vi.fn(() => chain),
        eq: vi.fn(() => chain),
        limit: vi.fn(() => chain),
        maybeSingle: vi.fn(async () => byTable[table] ?? { data: null, error: null }),
      }
      return chain
    }),
  }
  return { db: db as unknown as OrgRefsDb, tables }
}

const found = (id: string): Result => ({ data: { id }, error: null })
const missing: Result = { data: null, error: null }

describe('firstForeignRef', () => {
  it('devuelve null cuando todas las referencias son de la empresa', async () => {
    const { db, tables } = fakeDb({ clients: found(CLIENT), quotes: found(QUOTE), profiles: found(USER) })
    await expect(firstForeignRef(db, ORG, { client_id: CLIENT, quote_id: QUOTE, assigned_to: USER })).resolves.toBeNull()
    expect(tables).toEqual(['clients', 'quotes', 'profiles'])
  })

  it('no consulta nada si no hay referencias', async () => {
    const { db, tables } = fakeDb({})
    await expect(firstForeignRef(db, ORG, { quote_id: null, assigned_to: undefined })).resolves.toBeNull()
    expect(tables).toEqual([])
  })

  it('señala la cotización ajena', async () => {
    const { db } = fakeDb({ clients: found(CLIENT), quotes: missing })
    await expect(firstForeignRef(db, ORG, { client_id: CLIENT, quote_id: QUOTE })).resolves.toBe('quote_id')
  })

  it('señala el usuario asignado de otra empresa', async () => {
    const { db } = fakeDb({ profiles: missing })
    await expect(firstForeignRef(db, ORG, { assigned_to: USER })).resolves.toBe('assigned_to')
  })

  it('valida related_quote_id contra cotizaciones', async () => {
    const { db, tables } = fakeDb({ quotes: missing })
    await expect(firstForeignRef(db, ORG, { related_quote_id: QUOTE })).resolves.toBe('related_quote_id')
    expect(tables).toEqual(['quotes'])
  })

  it('trata un error de consulta como referencia ajena', async () => {
    const { db } = fakeDb({ clients: { data: null, error: { code: '500' } } })
    await expect(firstForeignRef(db, ORG, { client_id: CLIENT })).resolves.toBe('client_id')
  })
})
