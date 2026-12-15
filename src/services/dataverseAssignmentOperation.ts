import { getClient } from '@microsoft/power-apps/data'
import { dataSourcesInfo } from '../../.power/schemas/appschemas/dataSourcesInfo'

const operationName = 'shaunar_ReadManagerAssignments'
const sourceName = operationName.toLowerCase()

// The CLI adds the environment binding during consolidated deployment.
export const hasAssignmentBinding = Object.hasOwn(dataSourcesInfo, sourceName)

export function readAssignmentScope(ApprenticeIds: string, AdministratorView: boolean) {
  return getClient(dataSourcesInfo).executeAsync<{ ApprenticeIds: string; AdministratorView: boolean }, { Assignments: string }>({
    dataverseRequest: {
      action: 'customapi',
      parameters: {
        operationName, tableName: sourceName, body: { ApprenticeIds, AdministratorView },
      },
    },
  })
}
