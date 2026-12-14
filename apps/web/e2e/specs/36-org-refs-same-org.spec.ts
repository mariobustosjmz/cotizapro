import { test, expect } from '@playwright/test'
import { demoAccessToken } from '../helpers/demo-auth'
import { aiAdmin, MEGAGLASS_ORG_ID, MEGAGLASS_OWNER } from '../helpers/ai-usage'

// Requiere el seed demo. Agenda y recordatorios solo aceptan clientes, cotizaciones y usuarios de la propia empresa.
const MARK = 'E2E referencia de otra empresa'

interface Fixture {
  readonly headers: Readonly<Record<string, string>>
  readonly ownClient: string
  readonly ownQuote: string
  readonly foreignClient: string
  readonly foreignQuote: string
  readonly foreignUser: string
}

async function firstId(table: 'clients' | 'quotes' | 'profiles', own: boolean): Promise<string> {
  const query = aiAdmin().from(table).select('id').order('created_at').limit(1)
  const { data, error } = await (own ? query.eq('organization_id', MEGAGLASS_ORG_ID) : query.neq('organization_id', MEGAGLASS_ORG_ID)).single()
  if (error || !data) throw new Error(`Sin fila en ${table}: ${error?.message ?? 'vacío'}`)
  return String(data.id)
}

function eventBody(fx: Fixture, overrides: Readonly<Record<string, string | null>>) {
  const day = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10)
  return {
    title: MARK,
    event_type: 'medicion',
    client_id: fx.ownClient,
    scheduled_start: `${day}T10:00`,
    scheduled_end: `${day}T11:00`,
    ...overrides,
  }
}

function reminderBody(fx: Fixture, relatedQuote: string) {
  const day = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10)
  return { client_id: fx.ownClient, title: MARK, reminder_type: 'follow_up', scheduled_date: day, related_quote_id: relatedQuote }
}

async function cleanup(): Promise<void> {
  const db = aiAdmin()
  const events = await db.from('work_events').delete().eq('title', MARK)
  if (events.error) throw new Error(`cleanup events: ${events.error.message}`)
  const reminders = await db.from('follow_up_reminders').delete().eq('title', MARK)
  if (reminders.error) throw new Error(`cleanup reminders: ${reminders.error.message}`)
}

test.describe('Agenda y recordatorios: referencias de la propia empresa', () => {
  let fx: Fixture

  test.beforeAll(async () => {
    await cleanup()
    fx = {
      headers: { Authorization: `Bearer ${await demoAccessToken(MEGAGLASS_OWNER)}` },
      ownClient: await firstId('clients', true),
      ownQuote: await firstId('quotes', true),
      foreignClient: await firstId('clients', false),
      foreignQuote: await firstId('quotes', false),
      foreignUser: await firstId('profiles', false),
    }
  })

  test.afterAll(async () => {
    await cleanup()
  })

  test('crear evento con cliente, cotización o usuario de otra empresa responde 404', async ({ request }) => {
    const cases: ReadonlyArray<Readonly<Record<string, string>>> = [
      { client_id: fx.foreignClient },
      { quote_id: fx.foreignQuote },
      { assigned_to: fx.foreignUser },
    ]
    for (const overrides of cases) {
      const res = await request.post('/api/calendar/events', { headers: fx.headers, data: eventBody(fx, overrides) })
      expect(res.status(), JSON.stringify(overrides)).toBe(404)
    }
    const { count } = await aiAdmin().from('work_events').select('id', { count: 'exact', head: true }).eq('title', MARK)
    expect(count).toBe(0)
  })

  test('editar evento hacia una cotización ajena responde 404; con referencias propias sí', async ({ request }) => {
    const created = await request.post('/api/calendar/events', { headers: fx.headers, data: eventBody(fx, { quote_id: fx.ownQuote }) })
    expect(created.status()).toBe(201)
    const id = String((await created.json()).data.id)

    const foreign = await request.patch(`/api/calendar/events/${id}`, { headers: fx.headers, data: { quote_id: fx.foreignQuote } })
    expect(foreign.status()).toBe(404)
    const { data: stored } = await aiAdmin().from('work_events').select('quote_id').eq('id', id).single()
    expect(stored?.quote_id).toBe(fx.ownQuote)

    const own = await request.patch(`/api/calendar/events/${id}`, { headers: fx.headers, data: { quote_id: null } })
    expect(own.status()).toBe(200)
  })

  test('recordatorio con cotización ajena responde 404 al crear y al editar', async ({ request }) => {
    const foreign = await request.post('/api/reminders', { headers: fx.headers, data: reminderBody(fx, fx.foreignQuote) })
    expect(foreign.status()).toBe(404)

    const created = await request.post('/api/reminders', { headers: fx.headers, data: reminderBody(fx, fx.ownQuote) })
    expect(created.status()).toBe(201)
    const body = await created.json()
    const id = String((body.reminder ?? body.data).id)

    const patched = await request.patch(`/api/reminders/${id}`, { headers: fx.headers, data: { related_quote_id: fx.foreignQuote } })
    expect(patched.status()).toBe(404)
    const { data: stored } = await aiAdmin().from('follow_up_reminders').select('related_quote_id').eq('id', id).single()
    expect(stored?.related_quote_id).toBe(fx.ownQuote)
  })
})
