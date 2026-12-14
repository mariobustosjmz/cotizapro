/**
 * Recorrido de evidencia de las funciones de IA, solo por la interfaz y contra la IA falsa local.
 * Uso (desde apps/web): WALK_BASE=http://localhost:3200 pnpm exec tsx scripts/walkthrough/ia/capturas.ts
 * Consume créditos de IA de la cuenta demo MEGAGLASS en la base local; no crea clientes ni cotizaciones.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { chromium, type Locator, type Page } from '@playwright/test'
import { BASE, MEGAGLASS, go, log, login, newContext, settle } from '../d1-d2/kit'

const OUT_DIR = path.resolve(__dirname, '../../../../../docs/handoff/ia-cierre')
const AI_TIMEOUT = 90_000
const WHATSAPP_MESSAGE =
  'Hola buenas tardes, soy Laura Treviño, vivo en San Nicolás. Quiero cotizar un cancel de baño templado de 9mm corredizo de 90 x 1.80 y dos mosquiteros de fibra de 120 x 150 cm. Mi cel 81 2345 6789. Me lo pueden instalar el sábado?'

interface Shot {
  readonly file: string
  readonly title: string
  readonly url: string
}

const shots: Shot[] = []

/** "Usar" aparece deshabilitado mientras llega el texto; la sugerencia está completa cuando se habilita. */
async function untilEnabled(button: Locator): Promise<void> {
  await button.and(button.page().locator(':enabled')).waitFor({ timeout: AI_TIMEOUT })
}

async function capture(page: Page, file: string, title: string, target?: Locator): Promise<void> {
  const out = path.join(OUT_DIR, file)
  if (target) await target.screenshot({ path: out })
  else await page.screenshot({ path: out, fullPage: false })
  shots.push({ file, title, url: page.url().replace(BASE, '') })
  log(`captura ${file}: ${title}`)
}

async function usageCardAt(page: Page, file: string, title: string): Promise<void> {
  await go(page, '/dashboard/billing')
  const card = page.getByTestId('ai-usage-card')
  await card.scrollIntoViewIfNeeded()
  await capture(page, file, title, card)
}

const usageCard = (page: Page): Promise<void> => usageCardAt(page, '01-uso-ia-facturacion.png', 'Medidor de créditos de IA en Facturación')

async function describeItem(page: Page): Promise<void> {
  await go(page, '/dashboard/quotes/new')
  await page.getByTestId('item-description-0').first().fill('cancel 9mm corredizo')
  await page.getByTestId('ai-describe-0').click()
  const suggestion = page.getByTestId('ai-describe-0-suggestion')
  await suggestion.waitFor({ timeout: AI_TIMEOUT })
  await untilEnabled(page.getByTestId('ai-describe-0-accept'))
  await suggestion.scrollIntoViewIfNeeded()
  await capture(page, '02-describir-partida-sugerencia.png', 'Sugerencia de descripción antes de "Usar" (el campo no cambia)')
}

async function rewriteTerms(page: Page): Promise<void> {
  await go(page, '/dashboard/quotes/new')
  await page.getByTestId('quote-notes-toggle').click()
  await page.getByTestId('quote-terms').fill('anticipo 50% y resto al final')
  await page.getByTestId('ai-rewrite-terms').click()
  await capture(page, '03-reescribir-menu.png', 'Menú de reescritura de términos')
  await page.getByTestId('ai-rewrite-terms-polish').click()
  await untilEnabled(page.getByTestId('ai-rewrite-terms-accept'))
  await page.getByTestId('ai-rewrite-terms-suggestion').scrollIntoViewIfNeeded()
  await capture(page, '04-reescribir-terminos-sugerencia.png', 'Términos reescritos como sugerencia')
}

async function whatsappDraft(page: Page): Promise<void> {
  await go(page, '/dashboard/quotes/new')
  await page.getByTestId('whatsapp-draft-toggle').click()
  await page.getByTestId('whatsapp-draft-message').fill(WHATSAPP_MESSAGE)
  await capture(page, '05-whatsapp-mensaje.png', 'Mensaje de WhatsApp pegado en el panel', page.getByTestId('whatsapp-draft-panel'))
  await page.getByTestId('whatsapp-draft-submit').click()
  await page.getByTestId('whatsapp-draft-summary').waitFor({ timeout: AI_TIMEOUT })
  await settle(page)
  await page.getByTestId('whatsapp-draft-summary').scrollIntoViewIfNeeded()
  await capture(page, '06-whatsapp-borrador.png', 'Borrador armado: resumen, cliente propuesto y partidas')
  await page.mouse.wheel(0, 700)
  await settle(page, 400)
  await capture(page, '07-whatsapp-partidas.png', 'Partidas del borrador con precios del catálogo y avisos de revisión')
}

async function followUp(page: Page): Promise<void> {
  await go(page, '/dashboard')
  const pending = page.getByTestId('follow-up-pending')
  if ((await pending.count()) === 0) {
    log('sin cotizaciones pendientes de seguimiento en la cuenta demo; se omite la escena')
    return
  }
  await capture(page, '08-seguimientos-pendientes.png', 'Inicio: cotizaciones que esperan seguimiento', pending)
  await pending.locator('a').first().click()
  await page.getByTestId('follow-up-card').waitFor({ timeout: AI_TIMEOUT })
  await page.getByTestId('follow-up-generate').click()
  await page.getByTestId('follow-up-whatsapp').waitFor({ timeout: AI_TIMEOUT })
  await capture(page, '09-seguimiento-redactado.png', 'Mensaje de seguimiento redactado con liga a WhatsApp', page.getByTestId('follow-up-card'))
}

async function showcase(page: Page): Promise<void> {
  await go(page, '/dashboard/vitrina')
  await page.getByTestId('vitrina-ai-generate').click()
  const proposal = page.getByTestId('vitrina-ai-proposal')
  await proposal.waitFor({ timeout: AI_TIMEOUT })
  await settle(page)
  await capture(page, '10-vitrina-textos.png', 'Propuesta de encabezado y descripción para la vitrina', proposal)
  await page.getByTestId('vitrina-ai-discard').click()
  const reply = page.locator('textarea[data-testid^="review-reply-"]').first()
  if ((await reply.count()) === 0) return
  const reviewId = ((await reply.getAttribute('data-testid')) ?? '').replace('review-reply-', '')
  const original = await reply.inputValue()
  await reply.fill('gracias por confiar en nosotros, el anticipo 50%')
  await page.getByTestId(`ai-rewrite-review-${reviewId}`).click()
  await page.getByTestId(`ai-rewrite-review-${reviewId}-polish`).click()
  await untilEnabled(page.getByTestId(`ai-rewrite-review-${reviewId}-accept`))
  await page.getByTestId(`ai-rewrite-review-${reviewId}-suggestion`).scrollIntoViewIfNeeded()
  await capture(page, '11-respuesta-resena.png', 'Respuesta a reseña reescrita (sin guardar)')
  await page.getByTestId(`ai-rewrite-review-${reviewId}-discard`).click()
  await reply.fill(original)
}

async function mobileDraft(): Promise<void> {
  const browser = await chromium.launch()
  try {
    const page = await (await newContext(browser, 'celular')).newPage()
    await login(page, MEGAGLASS)
    await go(page, '/dashboard/quotes/new')
    await page.getByTestId('whatsapp-draft-toggle').click()
    await page.getByTestId('whatsapp-draft-message').fill(WHATSAPP_MESSAGE)
    await page.getByTestId('whatsapp-draft-submit').click()
    await page.getByTestId('whatsapp-draft-summary').waitFor({ timeout: AI_TIMEOUT })
    await settle(page)
    await page.getByTestId('whatsapp-draft-summary').scrollIntoViewIfNeeded()
    await capture(page, '13-celular-borrador.png', 'Celular: borrador de WhatsApp')
  } finally {
    await browser.close()
  }
}

async function main(): Promise<void> {
  mkdirSync(OUT_DIR, { recursive: true })
  const browser = await chromium.launch()
  try {
    const page = await (await newContext(browser, 'escritorio')).newPage()
    await login(page, MEGAGLASS)
    for (const scene of [usageCard, describeItem, rewriteTerms, whatsappDraft, followUp, showcase]) {
      await scene(page)
    }
    await usageCardAt(page, '14-uso-ia-despues.png', 'Medidor después del recorrido')
  } finally {
    await browser.close()
  }
  await mobileDraft()
  writeFileSync(path.join(OUT_DIR, 'capturas.json'), JSON.stringify({ base: BASE, at: new Date().toISOString(), shots }, null, 2))
  log(`listo: ${shots.length} capturas en ${OUT_DIR}`)
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`)
  process.exitCode = 1
})
