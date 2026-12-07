import { Route } from 'lucide-react'
import branding from 'virtual:apsi-brand'

export function BrandLogo({ dark, collapsed = false }: { dark: boolean; collapsed?: boolean }) {
  if (collapsed) return <div className="brand"><strong>APSI</strong></div>
  const source = dark ? (branding.logoDark ?? branding.logoLight) : branding.logoLight
  return (
    <div className={source ? 'brand brand-private' : 'brand'}>
      {source ? <img className="brand-image" src={source} alt="Organisation logo" />
        : <span className="brand-icon" aria-hidden="true"><Route size={21} /></span>}
      <div className="sidebar-label"><strong>APSI</strong><span>Apprenticeship Progress and Skills Intelligence</span></div>
    </div>
  )
}
