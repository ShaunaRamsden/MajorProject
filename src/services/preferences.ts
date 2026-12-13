export type ThemePreference = 'system' | 'light' | 'dark'
export type DisplayDensity = 'comfortable' | 'compact'

export const notificationCategories = {
  deadline: { label: 'Upcoming deadlines', leadTimes: [1, 3, 7, 14], defaultLeadTime: 3 },
  overdue: { label: 'Overdue milestones' },
  certificationTarget: { label: 'Certification targets', leadTimes: [1, 3, 7, 14], defaultLeadTime: 7 },
  certificationExpiry: { label: 'Certification expiry', leadTimes: [1, 3, 7, 14, 30], defaultLeadTime: 30 },
  progressReview: { label: 'Upcoming progress reviews', leadTimes: [1, 3, 7, 14], defaultLeadTime: 7 },
  submission: { label: 'Self-service submission updates' },
  achievement: { label: 'Verified achievements' },
  escalation: { label: 'Manager escalations' },
} satisfies Record<string, { label: string; leadTimes?: readonly number[]; defaultLeadTime?: number }>

export type NotificationCategory = keyof typeof notificationCategories
export type NotificationPreference = { enabled: boolean; leadDays?: number }
export type Preferences = {
  theme: ThemePreference
  density: DisplayDensity
  reduceMotion: boolean
  notifications: Record<NotificationCategory, NotificationPreference>
}

export const categoryNames = Object.keys(notificationCategories) as NotificationCategory[]

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

export function validatePreferences(value: unknown): Preferences {
  const preferences = record(value)
  const notifications = record(preferences.notifications)
  const normalised = {} as Preferences['notifications']
  for (const category of categoryNames) {
    const choice = record(notifications[category])
    const definition = notificationCategories[category]
    normalised[category] = { enabled: choice.enabled === true }
    if ('leadTimes' in definition) {
      normalised[category].leadDays = typeof choice.leadDays === 'number' && definition.leadTimes.includes(choice.leadDays)
        ? choice.leadDays : definition.defaultLeadTime
    }
  }
  return {
    theme: preferences.theme === 'light' || preferences.theme === 'dark' ? preferences.theme : 'system',
    density: preferences.density === 'compact' ? 'compact' : 'comfortable',
    reduceMotion: preferences.reduceMotion === true,
    notifications: normalised,
  }
}

export const preferenceStorageKey = (scope: string) => `apsi-preferences-v1:${scope}`

export async function createPreferenceScope(verifiedUserId: string, hostAccountId?: string) {
  try {
    const input = new TextEncoder().encode(JSON.stringify(['apsi-preferences-v1', verifiedUserId, hostAccountId?.trim().toLowerCase() ?? '']))
    const digest = await crypto.subtle.digest('SHA-256', input)
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
  } catch {
    return undefined
  }
}
