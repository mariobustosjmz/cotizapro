import { firstForeignRef, type OrgRefsDb } from '@/lib/tenancy/org-refs'

export type ClientLookupDb = OrgRefsDb

/** Verdadero si el cliente existe en la empresa. Ante un error de consulta responde false. */
export async function clientBelongsToOrg(db: ClientLookupDb, clientId: string, organizationId: string): Promise<boolean> {
  return (await firstForeignRef(db, organizationId, { client_id: clientId })) === null
}
