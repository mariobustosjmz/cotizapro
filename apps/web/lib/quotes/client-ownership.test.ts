import { describe, expect, it, vi } from 'vitest'
import { clientBelongsToOrg, type ClientLookupDb } from './client-ownership'

const ORG = '00000000-0000-0000-00c0-000000000001'
const CLIENT = '00000000-0000-0000-0000-0000000000c1'

function fakeDb(result: { data: { id: string } | null; error: { message: string } | null }) {
  const calls: Array<[string, unknown]> = []
  const chain = {
    select: vi.fn((columns: string) => { calls.push(['select', columns]); return chain }),
    eq: vi.fn((column: string, value: unknown) => { calls.push([`eq:${column}`, value]); return chain }),
    limit: vi.fn((n: number) => { calls.push(['limit', n]); return chain }),
    maybeSingle: vi.fn(async () => result),
  }
  const db = { from: vi.fn((table: string) => { calls.push(['from', table]); return chain }) }
  return { db: db as unknown as ClientLookupDb, calls }
}

describe('clientBelongsToOrg', () => {
  it('es verdadero cuando el cliente existe en la empresa', async () => {
    const { db, calls } = fakeDb({ data: { id: CLIENT }, error: null })
    await expect(clientBelongsToOrg(db, CLIENT, ORG)).resolves.toBe(true)
    expect(calls).toEqual([
      ['from', 'clients'],
      ['select', 'id'],
      ['eq:id', CLIENT],
      ['eq:organization_id', ORG],
      ['limit', 1],
    ])
  })

  it('es falso cuando el cliente es de otra empresa o no existe', async () => {
    const { db } = fakeDb({ data: null, error: null })
    await expect(clientBelongsToOrg(db, CLIENT, ORG)).resolves.toBe(false)
  })

  it('es falso si la consulta falla, para no dejar pasar una referencia sin verificar', async () => {
    const { db } = fakeDb({ data: null, error: { message: 'boom' } })
    await expect(clientBelongsToOrg(db, CLIENT, ORG)).resolves.toBe(false)
  })
})
