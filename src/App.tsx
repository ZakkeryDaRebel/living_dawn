import { useEffect, useState } from 'react'
import { AccountPage } from './component/AccountPage'
import { AboutPage, BlogPage, PodcastPage, WhatWeOfferPage } from './component/InformationPages'
import { ServicePage } from './component/ServicePage'
import { SiteHeader, type PageKey } from './component/SiteHeader'
import './App.css'

function pageFromHash(): PageKey {
  const value = window.location.hash.replace('#', '')
  return ['services', 'account', 'blog', 'podcasts', 'offerings', 'about'].includes(value)
    ? value as PageKey
    : 'services'
}

function App() {
  const [page, setPage] = useState<PageKey>(pageFromHash)

  useEffect(() => {
    const syncPage = () => setPage(pageFromHash())
    window.addEventListener('hashchange', syncPage)
    return () => window.removeEventListener('hashchange', syncPage)
  }, [])

  return (
    <div className="site-shell">
      <SiteHeader activePage={page} />
      <main>
        {page === 'services' && <ServicePage />}
        {page === 'account' && <AccountPage />}
        {page === 'blog' && <BlogPage />}
        {page === 'podcasts' && <PodcastPage />}
        {page === 'offerings' && <WhatWeOfferPage />}
        {page === 'about' && <AboutPage />}
      </main>
      <footer className="site-footer">
        <a className="wordmark" href="#services">living dawn<span>.</span></a>
        <p>Small, steady steps toward feeling more like yourself.</p>
        <span>© {new Date().getFullYear()} Living Dawn</span>
      </footer>
    </div>
  )
}

export default App
