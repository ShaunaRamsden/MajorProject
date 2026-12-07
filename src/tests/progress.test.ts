/** @vitest-environment node */

import { describe, expect, it } from 'vitest'
import { makeDemoProgress } from '../mock/progress'
import { shiftDays, ukToday } from '../utils/dates'
import { averageMark, milestoneStatus, recentActivity, summariseProgress } from '../utils/progress'

const today = '2026-12-05'
const demo = makeDemoProgress(today)

describe('apprentice metrics', () => {
  it('calculates the rounded, unweighted assessment mean and handles missing marks', () => {
    expect(averageMark(demo.academicRecords)).toBe(72)
    expect(averageMark([])).toBeNull()
  })

  it('uses today through day 13 inclusive and excludes completed or overdue milestones', () => {
    const milestone = { id: 'boundary', apprenticeId: demo.apprentice.id, category: 'Academic' as const, title: 'Assessment', completedOn: null }
    const milestones = [
      { ...milestone, dueOn: shiftDays(today, -1) },
      { ...milestone, dueOn: today },
      { ...milestone, dueOn: shiftDays(today, 13) },
      { ...milestone, dueOn: shiftDays(today, 14) },
      { ...milestone, dueOn: shiftDays(today, 1), completedOn: today },
    ]

    expect(summariseProgress({ ...demo, milestones }, today)).toMatchObject({ due: 2, overdue: 1 })
    expect(milestoneStatus({ ...milestone, dueOn: today }, today)).toBe('Due today')
    expect(milestoneStatus({ ...milestone, dueOn: shiftDays(today, -1), completedOn: today }, today)).toBe('Complete')
  })

  it('counts achieved and evidenced records and returns upcoming reviews only', () => {
    const result = summariseProgress(demo, today)

    expect(result).toMatchObject({ achieved: 2, evidenced: 4 })
    expect(result.upcomingReviews.map(({ id }) => id)).toEqual(['r1'])
  })

  it('merges activity from assessment, milestone and skill records in recency order', () => {
    expect(recentActivity(demo).map(({ id }) => id)).toEqual(['a6', 'as4', 'm5'])
  })

  it('keeps demo records related to the current apprentice and existing skills', () => {
    const scopedRecords = [
      ...demo.academicRecords, ...demo.certifications, ...demo.apprenticeSkills, ...demo.milestones, ...demo.reviews,
    ]

    expect(scopedRecords.every((item) => item.apprenticeId === demo.apprentice.id)).toBe(true)
    expect(demo.apprenticeSkills.every((item) => demo.skills.some(({ id }) => id === item.skillId))).toBe(true)
  })

  it('uses the UK calendar day around the BST date boundary', () => {
    expect(ukToday(new Date('2026-07-01T23:01:00Z'))).toBe('2026-07-02')
  })
})
