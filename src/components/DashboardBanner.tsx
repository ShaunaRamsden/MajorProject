import branding from 'virtual:apsi-brand'

export function DashboardBanner({ label, name, description }: { label: string; name: string; description: string }) {
  return (
    <section className={branding.banner ? 'welcome welcome-branded' : 'welcome'} aria-labelledby="welcome-title">
      <div className="welcome-copy">
        <p>{label}</p>
        <h1 id="welcome-title">Welcome back, {name}</h1>
        <p>{description}</p>
      </div>
      {branding.banner ? <img className="welcome-image" src={branding.banner} alt="" />
        : <div className="welcome-art" aria-hidden="true"><span /><span /><span /></div>}
    </section>
  )
}
