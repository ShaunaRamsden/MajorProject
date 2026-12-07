import { Shaunar_apprenticesService as Apprentices } from '../generated/services/Shaunar_apprenticesService'
import type { CertificationAdministration } from './certificationAdministration'
import { readCertificationRecords } from './dataverseCertificationRecords'
import { guid, listDataverseRows, text } from './dataverseReads'

export const dataverseCertificationAdministration: CertificationAdministration = {
  async list() {
    const parents = await listDataverseRows(Apprentices.getAll, ['shaunar_apprenticeid', 'shaunar_fullname'])
    const apprentices = parents.map(row => ({ id: guid(row.shaunar_apprenticeid), name: text(row.shaunar_fullname) }))
      .sort((first, second) => first.name.localeCompare(second.name, 'en-GB'))
    return { apprentices, records: await readCertificationRecords(apprentices.map(row => row.id), true) }
  },
}
