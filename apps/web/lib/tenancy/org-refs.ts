import type { SupabaseClient } from '@supabase/supabase-js'
import { logger } from '@/lib/logger'

export type OrgRefsDb = Pick<SupabaseClient, 'from'>

export type OrgRefField = 'client_id' | 'quote_id' | 'related_quote_id' | 'assigned_to'

export type OrgRefs = Readonly<Partial<Record<OrgRefField, string | null>>>

const TABLE_BY_FIELD: Readonly<Record<OrgRefField, 'clients' | 'quotes' | 'profiles'>> = {
  client_id: 'clients',
  quote_id: 'quotes',
  related_quote_id: 'quotes',
  assigned_to: 'profiles',
}

const FIELDS = Object.keys(TABLE_BY_FIELD) as readonly OrgRefField[]

/** Nombre del recurso para el 404, en el formato de ApiErrors.NOT_FOUND. */
export const ORG_REF_RESOURCE: Readonly<Record<OrgRefField, string>> = {
  client_id: 'Client in organization',
  quote_id: 'Quote in organization',
  related_quote_id: 'Quote in organization',
  assigned_to: 'Assignee in organization',
}

/**
 * Las llaves foráneas se validan sin RLS: una fila podría apuntar a datos de otra empresa.
 * Devuelve el primer campo que no pertenece a la empresa, o null. Un error de consulta cuenta como ajeno.
 */
export async function firstForeignRef(db: OrgRefsDb, organizationId: string, refs: OrgRefs): Promise<OrgRefField | null> {
  for (const field of FIELDS) {
    const id = refs[field]
    if (!id) continue
    const { data, error } = await db
      .from(TABLE_BY_FIELD[field])
      .select('id')
      .eq('id', id)
      .eq('organization_id', organizationId)
      .limit(1)
      .maybeSingle()
    if (error) {
      logger.error('Org reference lookup failed', undefined, { field, code: error.code, organizationId })
      return field
    }
    if (data === null) return field
  }
  return null
}
