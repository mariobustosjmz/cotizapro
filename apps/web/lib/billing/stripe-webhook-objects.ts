/** Campos que el webhook de Stripe lee de `event.data.object`; la ruta de Stripe es opcional (ADR-008). */
export interface StripeInvoiceObject {
  readonly id: string
  readonly customer: string | null
  readonly payment_intent?: string | null
  readonly amount_paid?: number | null
  readonly amount_due?: number | null
  readonly currency?: string | null
  readonly billing_reason?: string | null
  readonly description?: string | null
  readonly hosted_invoice_url?: string | null
  readonly invoice_pdf?: string | null
  readonly period_start?: number | null
  readonly period_end?: number | null
  readonly due_date?: number | null
  readonly status_transitions?: { readonly paid_at?: number | null } | null
}

export interface StripeChargeObject {
  readonly id: string
  readonly customer: string | null
  readonly invoice?: string | null
}
