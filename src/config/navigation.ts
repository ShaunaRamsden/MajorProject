import {
  Award, CalendarDays, ChartNoAxesCombined, ClipboardList, GraduationCap, LayoutDashboard,
  ListChecks, Settings, Shield, UserRound, Users,
} from 'lucide-react'

export const navigation = [
  { path: '/', title: 'Dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'My progress' },
  { path: '/dashboard', title: 'Personal Dashboard', label: 'My dashboard', icon: LayoutDashboard, group: 'My progress' },
  { path: '/academic', title: 'Academic Progress', label: 'Academic progress', icon: GraduationCap, group: 'My progress' },
  { path: '/deadlines', title: 'Deadlines and Milestones', label: 'Deadlines & milestones', icon: CalendarDays, group: 'My progress' },
  { path: '/certifications', title: 'Certifications', label: 'Certifications', icon: Award, group: 'My progress' },
  { path: '/skills', title: 'Skills and KSBs', label: 'Skills & KSBs', icon: ListChecks, group: 'My progress' },
  { path: '/reviews', title: 'Progress Reviews', label: 'Progress reviews', icon: ClipboardList, group: 'My progress' },
  { path: '/manager', title: 'Manager Dashboard', label: 'Manager dashboard', icon: Users, group: 'Workspace' },
  { path: '/manager/reviews', title: 'Apprentice reviews', label: 'Apprentice reviews', icon: ClipboardList, group: 'Workspace' },
  { path: '/analytics', title: 'Analytics and Reporting', label: 'Analytics & reporting', icon: ChartNoAxesCombined, group: 'Workspace' },
  { path: '/settings', title: 'Settings', label: 'Settings', icon: Settings, group: 'Workspace' },
  { path: '/admin', title: 'Administration overview', label: 'Overview', icon: Shield, group: 'Administration' },
  { path: '/admin/apprentices', title: 'Apprentices', label: 'Apprentices', icon: UserRound, group: 'Administration' },
  { path: '/admin/managers', title: 'Managers', label: 'Managers', icon: Users, group: 'Administration' },
  { path: '/admin/academic', title: 'Academic Records', label: 'Academic Records', icon: GraduationCap, group: 'Administration' },
  { path: '/admin/deadlines', title: 'Deadlines and Milestones', label: 'Deadlines and Milestones', icon: CalendarDays, group: 'Administration' },
  { path: '/admin/certifications', title: 'Certifications', label: 'Certifications', icon: Award, group: 'Administration' },
  { path: '/admin/skills', title: 'Skills and KSBs', label: 'Skills and KSBs', icon: ListChecks, group: 'Administration' },
  { path: '/admin/reviews', title: 'Progress Reviews', label: 'Progress Reviews', icon: ClipboardList, group: 'Administration' },
  { path: '/admin/settings', title: 'Settings', label: 'Settings', icon: Settings, group: 'Administration' },
] as const
