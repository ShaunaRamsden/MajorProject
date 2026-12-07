import branding from 'virtual:apsi-brand'
import { CalendarDays, ChevronRight, Menu, Moon, PanelLeftClose, PanelLeftOpen, Sun, X } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { navigation } from '../config/navigation'
import { BrandLogo } from '../components/BrandLogo'
import { ProfileAvatar } from '../components/ProfileAvatar'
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

export function AppLayout({ displayName, loadPhoto, today, dataSource, connected, visibleNavigation, roles }: {
  displayName?: string
  loadPhoto?: () => Promise<Blob | undefined>
  today?: string
  dataSource: 'synthetic' | 'dataverse'
  connected: boolean
  roles: readonly ('Administrator' | 'Manager' | 'Apprentice')[]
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
  const routeLabel = activeRoute?.label ?? (pathname === '/access-denied' ? 'Access denied' : pathname === '/' ? 'Overview' : 'Page not found')
  const nested = activeRoute && activeRoute.path !== pathname
  const detailLabel = pathname.endsWith('/edit') ? 'Edit' : pathname.endsWith('/new') ? 'Add' : 'Details'
  const routeRole = activeRoute?.group === 'Administration' ? 'Administrator'
    : activeRoute?.path === '/manager' ? 'Manager' : activeRoute?.group === 'My progress' ? 'Apprentice' : undefined
  const role = routeRole && roles.includes(routeRole) ? routeRole : roles[0]
  const main = useRef<HTMLElement>(null)
  const sidebarNav = useRef<HTMLElement>(null)
  const mobileToggle = useRef<HTMLButtonElement>(null)
  const previousPath = useRef(pathname)

  useEffect(() => {
    document.title = `${activeRoute?.title ?? routeLabel} | APSI`
    if (previousPath.current !== pathname) main.current?.focus()
    previousPath.current = pathname
  }, [activeRoute, pathname, routeLabel])

  useEffect(() => {
    if (open) sidebarNav.current?.querySelector<HTMLAnchorElement>('a')?.focus()
  }, [open])

  return (
    <div className={`app-shell${collapsed ? ' sidebar-collapsed' : ''}`} data-theme={theme}>
      <a className="skip-link" href="#main-content" onClick={(event) => {
        event.preventDefault()
        main.current?.focus()
      }}>Skip to main content</a>
      <header className={branding.header ? 'topbar topbar-branded' : 'topbar'}
        style={branding.header ? { '--header-art': `url("${branding.header}")` } as CSSProperties : undefined}>
        <div className="topbar-location">
          <button type="button" ref={mobileToggle} className="mobile-toggle" aria-controls="app-sidebar"
            aria-expanded={open} aria-label={open ? 'Close navigation' : 'Open navigation'}
            onClick={() => setOpen(!open)}>
            {open ? <X size={21} /> : <Menu size={21} />}
          </button>
          <div className="compact-brand"><BrandLogo dark={dark} /></div>
          <nav className="breadcrumbs" aria-label="Breadcrumb">
            <ol role="list">
              <li>{activeRoute?.group ?? 'Workspace'}</li>
              <li><ChevronRight size={14} aria-hidden="true" />{nested
                ? <Link to={activeRoute.path} aria-label={`Back to ${routeLabel}`}>{routeLabel}</Link> : <span aria-current="page">{routeLabel}</span>}</li>
              {nested && <li><ChevronRight size={14} aria-hidden="true" /><span aria-current="page">{detailLabel}</span></li>}
            </ol>
            {role && <span className="compact-role">{role}</span>}
          </nav>
        </div>
        <div className="topbar-actions">
          {today && <div className="header-date"><CalendarDays size={16} aria-hidden="true" /><time dateTime={today}>{formatDate(today)}</time></div>}
          <button type="button" className="theme-toggle" aria-label="Dark mode"
            aria-pressed={dark} title={dark ? 'Switch to light mode' : 'Switch to dark mode'} onClick={toggleTheme}>
            {dark ? <Sun size={19} aria-hidden="true" /> : <Moon size={19} aria-hidden="true" />}
          </button>
          {(dataSource === 'synthetic' || connected) &&
            <span className="demo-label" data-demo={dataSource === 'synthetic' ? '' : undefined} role={connected ? 'status' : undefined}><span aria-hidden="true" />{dataSource === 'synthetic' ? 'Demo data' : 'Dataverse'}</span>}
          {displayName && <div className="header-user">
            <div className="user-details"><strong>{displayName}</strong>{role && <span>{role}</span>}</div>
            <ProfileAvatar displayName={displayName} loadPhoto={loadPhoto} />
          </div>}
        </div>
      </header>
      <aside id="app-sidebar" className={`sidebar${open ? ' sidebar-open' : ''}`}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && open) {
            setOpen(false)
            mobileToggle.current?.focus()
          }
        }}>
        <BrandLogo dark={dark} collapsed={collapsed} />
        <nav aria-label="Main navigation" ref={sidebarNav}>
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
