import { CalendarDays, Menu, Moon, PanelLeftClose, PanelLeftOpen, Route, Sun, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { navigation } from '../config/navigation'
import { formatDate } from '../utils/dates'

const themeKey = 'apsi-theme'
const parentRoutes = new Set(['/admin/apprentices', '/admin/managers', '/admin/academic', '/manager'])

function readTheme() {
  try {
    return localStorage.getItem(themeKey) === 'dark' ? 'dark' : 'light'
  } catch {
    return 'light'
  }
}

export function AppLayout({ displayName, today, dataSource, connected, visibleNavigation }: {
  displayName?: string
  today?: string
  dataSource: 'synthetic' | 'dataverse'
  connected: boolean
  visibleNavigation: readonly (typeof navigation)[number][]
}) {
  const [collapsed, setCollapsed] = useState(false)
  const [open, setOpen] = useState(false)
  const [theme, setTheme] = useState<'light' | 'dark'>(readTheme)
  const dark = theme === 'dark'

  function toggleTheme() {
    const next = dark ? 'light' : 'dark'
    setTheme(next)
    try {
      localStorage.setItem(themeKey, next)
    } catch {
      // The theme still works for this visit if browser storage is unavailable.
    }
  }
  const { pathname } = useLocation()
  const activeRoute = navigation.find((item) => item.path === pathname) ??
    navigation.find((item) => parentRoutes.has(item.path) && pathname.startsWith(`${item.path}/`))
  const main = useRef<HTMLElement>(null)
  const mobileToggle = useRef<HTMLButtonElement>(null)
  const previousPath = useRef(pathname)
  const initials = displayName?.trim().split(/\s+/).slice(0, 2).map((word) => Array.from(word)[0]?.toLocaleUpperCase('en-GB')).join('')

  useEffect(() => {
    document.title = `${activeRoute?.title ?? 'Page not found'} | APSI`
    if (previousPath.current !== pathname) main.current?.focus()
    previousPath.current = pathname
  }, [activeRoute, pathname])

  return (
    <div className={`app-shell${collapsed ? ' sidebar-collapsed' : ''}`} data-theme={theme}>
      <a className="skip-link" href="#main-content" onClick={(event) => {
        event.preventDefault()
        main.current?.focus()
      }}>Skip to main content</a>
      <header className="topbar">
        <div className="topbar-location">
          <button type="button" ref={mobileToggle} className="mobile-toggle" aria-controls="app-sidebar"
            aria-expanded={open} aria-label={open ? 'Close navigation' : 'Open navigation'}
            onClick={() => setOpen(!open)}>
            {open ? <X size={21} /> : <Menu size={21} />}
          </button>
          <span>{activeRoute?.label ?? 'Page not found'}</span>
        </div>
        <div className="topbar-actions">
          {today && <div className="header-date"><CalendarDays size={16} aria-hidden="true" /><time dateTime={today}>{formatDate(today)}</time></div>}
          <button type="button" className="theme-toggle" aria-label="Dark mode"
            aria-pressed={dark} title={dark ? 'Switch to light mode' : 'Switch to dark mode'} onClick={toggleTheme}>
            {dark ? <Sun size={19} aria-hidden="true" /> : <Moon size={19} aria-hidden="true" />}
          </button>
          {(dataSource === 'synthetic' || connected) &&
            <span className="demo-label" role={connected ? 'status' : undefined}><span aria-hidden="true" />{dataSource === 'synthetic' ? 'Demo data' : 'Dataverse'}</span>}
          {initials && <div className="avatar" aria-label={displayName} role="img" title={displayName}>{initials}</div>}
        </div>
      </header>
      <aside id="app-sidebar" className={`sidebar${open ? ' sidebar-open' : ''}`}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && open) {
            setOpen(false)
            mobileToggle.current?.focus()
          }
        }}>
        <div className="brand">
          <span className="brand-icon" aria-hidden="true"><Route size={22} /></span>
          <div className="sidebar-label"><strong>APSI</strong><span>Apprenticeship workspace</span></div>
        </div>
        <nav aria-label="Main navigation">
          {(['My progress', 'Workspace', 'Administration'] as const).map((group) => {
            const links = visibleNavigation.filter((item) => item.group === group)
            return links.length > 0 && <div className="nav-group" key={group} role="group" aria-label={group}>
              <p className="nav-heading" aria-hidden="true">{group}</p>
              {links.map(({ path, label, icon: Icon }) => (
                <NavLink key={path} to={path} end={!parentRoutes.has(path)} aria-label={label} title={collapsed ? label : undefined}
                  onClick={() => {
                    if (open) {
                      setOpen(false)
                      main.current?.focus()
                    }
                  }}>
                  <Icon size={19} aria-hidden="true" /><span className="sidebar-label">{label}</span>
                </NavLink>
              ))}
            </div>
          })}
        </nav>
        <div className="sidebar-bottom">
          <button type="button" className="collapse-toggle" aria-controls="app-sidebar"
            aria-expanded={!collapsed} title={collapsed ? 'Expand sidebar' : undefined}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={() => setCollapsed(!collapsed)}>
            {collapsed ? <PanelLeftOpen size={19} /> : <PanelLeftClose size={19} />}
            <span className="sidebar-label">Collapse sidebar</span>
          </button>
        </div>
      </aside>
      <main id="main-content" ref={main} tabIndex={-1} className="main-content">
        <Outlet />
      </main>
    </div>
  )
}
