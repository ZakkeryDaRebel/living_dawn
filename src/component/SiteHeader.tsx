import { prefetchPublicPageData } from '../model/SupabaseService'

export type PageKey = 'services' | 'account' | 'blog' | 'podcasts' | 'offerings' | 'about' | 'manage' | 'admin'

const links: { key: PageKey; label: string }[] = [
  { key: 'services', label: 'Calendar' },
  { key: 'offerings', label: 'What we offer' },
  { key: 'about', label: 'About' },
  { key: 'blog', label: 'Journal' },
  { key: 'podcasts', label: 'Podcast' },
  { key: 'manage', label: 'Coach Studio' },
  { key: 'admin', label: 'Admin Dashboard' },
  { key: 'account', label: 'My account' },
]

export function SiteHeader({ activePage, canManage, isAdmin }: { activePage: PageKey; canManage: boolean; isAdmin: boolean }) {
  return (
    <header className="site-header">
      <a className="brand-name-link" href="#services" aria-label="Living Dawn home">
        Living Dawn
      </a>
      <nav aria-label="Main navigation">
        {links.filter(({ key }) => (key !== 'manage' || canManage) && (key !== 'admin' || isAdmin)).map(({ key, label }) => (
          <a
            key={key}
            href={`#${key}`}
            className={activePage === key ? 'nav-link active' : 'nav-link'}
            aria-current={activePage === key ? 'page' : undefined}
            onPointerEnter={() => {
              if (key === 'blog' || key === 'podcasts' || key === 'offerings' || key === 'about') prefetchPublicPageData(key)
            }}
            onFocus={() => {
              if (key === 'blog' || key === 'podcasts' || key === 'offerings' || key === 'about') prefetchPublicPageData(key)
            }}
          >
            {label}
          </a>
        ))}
      </nav>
      <a className="header-cta" href="#services">Find a session <span aria-hidden="true">↗</span></a>
    </header>
  )
}
