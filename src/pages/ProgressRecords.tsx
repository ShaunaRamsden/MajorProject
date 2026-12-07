import { useCallback } from 'react'
import { ReviewsWorkspace } from '../components/ReviewsWorkspace'
import { SkillsWorkspace } from '../components/SkillsWorkspace'
import { CertificationWorkspace } from '../components/CertificationWorkspace'
import { PageHeading } from '../components/PageHeading'
import type { ApprenticeProgress } from '../models/progress'

type PageProps = { progress: ApprenticeProgress }

export function Certifications({ progress, today }: PageProps & { today: string }) {
  return <>
    <PageHeading title="Certifications" description="Review your achievements, targets and upcoming expiry dates." />
    <CertificationWorkspace records={progress.certifications} today={today} />
  </>
}

export function Skills({ progress }: PageProps) {
  return <>
    <PageHeading title="Skills & KSBs" description="Review your assigned skills and recorded evidence stages." />
    <SkillsWorkspace skills={progress.skills} assignments={progress.apprenticeSkills} />
  </>
}

export function Reviews({ progress, today }: PageProps & { today: string }) {
  const read = useCallback(async () => progress, [progress])
  return <>
    <PageHeading title="Progress reviews" description="View your review dates, previous outcomes and proposed follow-ups." />
    <ReviewsWorkspace records={progress.reviews} today={today} readProgress={read} />
  </>
}
