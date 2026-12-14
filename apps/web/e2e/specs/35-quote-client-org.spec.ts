import { test, expect, type APIRequestContext } from '@playwright/test'
import { demoAccessToken } from '../helpers/demo-auth'
import { aiAdmin, MEGAGLASS_ORG_ID, MEGAGLASS_OWNER } from '../helpers/ai-usage'

// Requiere el seed demo. Una cotización solo puede usar clientes de su propia empresa (POST y PATCH).
const MARK = 'E2E cliente de otra empresa'
const MISSING_CLIENT = '00000000-0000-0000-0000-0000000dead1'

interface Fixture {
  readonly token: string
  readonly ownClient: string
  readonly foreignClient: string
}

async function clientIn(orgFilter: 'own' | 'foreign'): Promise<string> {
  const query = aiAdmin().from('clients').select('id').order('created_at').limit(1)
  const { data, error } = await (orgFilter === 'own' ? query.eq('organization_id', MEGAGLASS_ORG_ID) : query.neq('organization_id', MEGAGLASS_ORG_ID)).single()
  if (error || !data) throw new Error(`No hay cliente ${orgFilter}: ${error?.message ?? 'sin filas'}`)
  return String(data.id)
}

function quoteBody(clientId: string) {
  return {
    client_id: clientId,
    valid_until: new Date(Date.now() + 30 * 86_400_000).toISOString(),
    items: [{ description: MARK, quantity: 1, unit_price: 100, unit_type: 'fixed' }],
  }
}

async function createQuote(request: APIRequestContext, fx: Fixture, clientId: string) {
  return request.post('/api/quotes', { headers: { Authorization: `Bearer ${fx.token}` }, data: quoteBody(clientId) })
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

test.describe('Cotizaciones: cliente de la propia empresa', () => {
  let fx: Fixture

  test.beforeAll(async () => {
    await cleanup()
    fx = { token: await demoAccessToken(MEGAGLASS_OWNER), ownClient: await clientIn('own'), foreignClient: await clientIn('foreign') }
  })

  test.afterAll(async () => {
    await cleanup()
  })

  test('POST con un cliente de otra empresa responde 404 y no crea la cotización', async ({ request }) => {
    const res = await createQuote(request, fx, fx.foreignClient)
    expect(res.status()).toBe(404)
    expect(await res.json()).toEqual({ error: 'Cliente no encontrado' })
    const { count } = await aiAdmin().from('quote_items').select('quote_id', { count: 'exact', head: true }).eq('description', MARK)
    expect(count).toBe(0)
  })

  test('POST con un cliente inexistente responde 404 sin el error de la base', async ({ request }) => {
    const res = await createQuote(request, fx, MISSING_CLIENT)
    expect(res.status()).toBe(404)
    expect(JSON.stringify(await res.json())).not.toContain('foreign key')
  })

  test('PATCH no puede cambiar a un cliente de otra empresa; con cliente propio sí', async ({ request }) => {
    const created = await createQuote(request, fx, fx.ownClient)
    expect(created.status()).toBe(201)
    const quoteId = String((await created.json()).data.id)
    const headers = { Authorization: `Bearer ${fx.token}` }

    const foreign = await request.patch(`/api/quotes/${quoteId}`, { headers, data: { client_id: fx.foreignClient } })
    expect(foreign.status()).toBe(404)
    const { data: stored } = await aiAdmin().from('quotes').select('client_id').eq('id', quoteId).single()
    expect(stored?.client_id).toBe(fx.ownClient)

    const own = await request.patch(`/api/quotes/${quoteId}`, { headers, data: { client_id: fx.ownClient } })
    expect(own.status()).toBe(200)
  })
})
