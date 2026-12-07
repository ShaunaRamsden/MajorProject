import { ArrowUpRight } from 'lucide-react'
import { useId, type ReactNode, type Ref } from 'react'
import { Link } from 'react-router-dom'

interface PanelProps {
  title: string
  description?: string
  link?: { to: string; label: string }
  headingRef?: Ref<HTMLHeadingElement>
  children: ReactNode
}

export function Panel({ title, description, link, headingRef, children }: PanelProps) {
  const headingId = useId()

  return (
    <section className="panel" aria-labelledby={headingId}>
      <div className="panel-heading">
        <div>
          <h2 id={headingId} ref={headingRef} tabIndex={headingRef ? -1 : undefined}>{title}</h2>
          {description && <p>{description}</p>}
        </div>
        {link && <Link className="text-link" to={link.to}>{link.label}<ArrowUpRight size={15} /></Link>}
      </div>
      {children}
    </section>
  )
}
