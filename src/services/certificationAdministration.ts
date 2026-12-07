import type { Certification } from '../models/progress'

export interface CertificationDetails extends Certification {
  active?: boolean
  revision?: string
}

export type CertificationForm = Pick<Certification, 'name' | 'provider' | 'status'> & {
  targetOn: string
  achievedOn: string
  expiresOn: string
}

type Save = { requestId: string; expectedRevision: string; values: CertificationForm }
export type CertificationCommand = Save & ({ kind: 'create'; apprenticeId: string } | { kind: 'update'; id: string })

export interface CertificationProvisioning {
  candidates(): Promise<{ id: string; name: string; revision: string }[]>
  save(command: CertificationCommand): Promise<
    { kind: 'verified'; requestId: string; id: string } |
    { kind: 'denied' | 'conflict' | 'rolled-back' | 'unverified' }
  >
}

export interface CertificationAdministration {
  list(): Promise<{ records: CertificationDetails[]; apprentices: { id: string; name: string }[] }>
  provisioning?: CertificationProvisioning
}
