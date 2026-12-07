import { RetrieveSharedPrincipalsAndAccessService as Shares } from '../generated/services/RetrieveSharedPrincipalsAndAccessService'
import { guid } from './dataverseReads'

export async function readDirectUserShares(entitySet: string, id: string) {
  const target = { '@odata.id': `${entitySet}(${guid(id)})` }
  // SDK 1.6 serialises this object-typed OData query parameter with String(value).
  const reference = { ...target, toString: () => JSON.stringify(target) }
  const result = await Shares.RetrieveSharedPrincipalsAndAccess(reference)
  if (!result.success) throw result.error ?? new Error('Dataverse share lookup failed.')
  const shares = result.data?.PrincipalAccesses
  if (!Array.isArray(shares)) throw new Error('Invalid Dataverse share response.')
  return (shares as { Principal?: Record<string, unknown>; AccessMask?: string }[]).flatMap((share) => {
    if (share.Principal?.['@odata.type'] !== '#Microsoft.Dynamics.CRM.systemuser') return []
    if (typeof share.AccessMask !== 'string') throw new Error('Dataverse did not return the share access mask.')
    return [{
      id: guid(share.Principal.systemuserid ?? share.Principal.ownerid),
      rights: share.AccessMask.split(',').map((right) => right.trim()),
    }]
  })
}
