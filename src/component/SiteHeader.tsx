export type PageKey = 'services' | 'account' | 'blog' | 'podcasts' | 'offerings' | 'about' | 'manage'

const links: { key: PageKey; label: string }[] = [
  { key: 'services', label: 'Calendar' },
  { key: 'offerings', label: 'What we offer' },
  { key: 'about', label: 'About' },
  { key: 'blog', label: 'Journal' },
  { key: 'podcasts', label: 'Podcast' },
  { key: 'manage', label: 'Coach Studio' },
  { key: 'account', label: 'My account' },
]

export function SiteHeader({ activePage, canManage }: { activePage: PageKey; canManage: boolean }) {
  return (
    <header className="site-header">
      <a className="brand-logo-link" href="#services" aria-label="Living Dawn home">
        <img className="brand-logo" src="/Living%20Dawn%20Logo.png" alt="" />
      </a>
      <nav aria-label="Main navigation">
        {links.filter(({ key }) => key !== 'manage' || canManage).map(({ key, label }) => (
          <a key={key} href={`#${key}`} className={activePage === key ? 'nav-link active' : 'nav-link'} aria-current={activePage === key ? 'page' : undefined}>
            {label}
          </a>
        ))}
      </nav>
      <a className="header-cta" href="#services">Find a session <span aria-hidden="true">↗</span></a>
    </header>
  )
}
