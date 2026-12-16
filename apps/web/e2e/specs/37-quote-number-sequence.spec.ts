import { test, expect, type APIRequestContext } from '@playwright/test'
import { demoAccessToken } from '../helpers/demo-auth'
import { aiAdmin, MEGAGLASS_ORG_ID, MEGAGLASS_OWNER } from '../helpers/ai-usage'

// Requiere el seed demo. Borrar una cotización no bloquea la siguiente y su folio no se reusa.
const MARK = 'E2E folio sin reusar'

function sequenceOf(quoteNumber: string): number {
  return Number(quoteNumber.split('-')[2])
}

async function cleanup(): Promise<void> {
  const db = aiAdmin()
  const { data, error } = await db.from('quote_items').select('quote_id').eq('description', MARK).limit(50)
  if (error) throw new Error(`cleanup: ${error.message}`)
  const ids = [...new Set((data ?? []).map((row) => String(row.quote_id)))]
  if (ids.length === 0) return
  await db.from('quote_items').delete().in('quote_id', ids)
  const quotes = await db.from('quotes').delete().in('id', ids)
  if (quotes.error) throw new Error(`cleanup quotes: ${quotes.error.message}`)
}

test.describe('Folios de cotización', () => {
  let headers: Readonly<Record<string, string>>
  let clientId: string

  test.beforeAll(async () => {
    await cleanup()
    headers = { Authorization: `Bearer ${await demoAccessToken(MEGAGLASS_OWNER)}` }
    const { data, error } = await aiAdmin().from('clients').select('id').eq('organization_id', MEGAGLASS_ORG_ID).order('created_at').limit(1).single()
    if (error || !data) throw new Error(`Sin cliente: ${error?.message ?? 'vacío'}`)
    clientId = String(data.id)
  })

  test.afterAll(async () => {
    await cleanup()
  })

  async function create(request: APIRequestContext): Promise<{ id: string; quoteNumber: string }> {
    const res = await request.post('/api/quotes', {
      headers,
      data: {
        client_id: clientId,
        valid_until: new Date(Date.now() + 30 * 86_400_000).toISOString(),
        items: [{ description: MARK, quantity: 1, unit_price: 100, unit_type: 'fixed' }],
      },
    })
    expect(res.status()).toBe(201)
    const { data } = await res.json()
    return { id: String(data.id), quoteNumber: String(data.quote_number) }
  }

  test('después de borrar una cotización la siguiente se crea con un folio nuevo', async ({ request }) => {
    const first = await create(request)
    const second = await create(request)
    const deleted = await request.delete(`/api/quotes/${first.id}`, { headers })
    expect(deleted.ok()).toBe(true)

    const third = await create(request)
    expect(sequenceOf(third.quoteNumber)).toBeGreaterThan(sequenceOf(second.quoteNumber))
    expect(third.quoteNumber).not.toBe(first.quoteNumber)
  })
})
