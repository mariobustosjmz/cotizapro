import type { SupabaseClient } from '@supabase/supabase-js'
import { logger } from '@/lib/logger'

export type ClientLookupDb = Pick<SupabaseClient, 'from'>

/**
 * La llave foránea de quotes.client_id no aplica RLS: sin esta verificación una cotización
 * podría apuntar al cliente de otra empresa. Ante un error de consulta responde false.
 */
export async function clientBelongsToOrg(db: ClientLookupDb, clientId: string, organizationId: string): Promise<boolean> {
  const { data, error } = await db
    .from('clients')
    .select('id')
    .eq('id', clientId)
    .eq('organization_id', organizationId)
    .limit(1)
    .maybeSingle()
  if (error) {
    logger.error('Client ownership lookup failed', undefined, { code: error.code, organizationId })
    return false
  }
  return data !== null
}
