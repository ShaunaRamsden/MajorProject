import { PageHeading } from '../components/PageHeading'
import { SkillsWorkspace } from '../components/SkillsWorkspace'
import { useApprenticeRead } from '../hooks/useApprenticeRead'
import type { SkillsSnapshot } from '../services/skillsAdministration'
import { WorkspaceMessage } from './Workspace'

export function ManagerSkills({ load }: { load: () => Promise<SkillsSnapshot> }) {
  const { state, retry } = useApprenticeRead(load)
  if (state.kind !== 'ready') return <WorkspaceMessage kind={state.kind === 'not-found' ? 'denied' : state.kind} retry={retry} />
  return <>
    <PageHeading title="Apprentice skills" description="Review evidence coverage and development needs across your apprentice workspace." />
    <SkillsWorkspace {...state.data} manager />
  </>
}
