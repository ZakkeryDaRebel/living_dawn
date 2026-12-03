import { useEffect, useMemo, useState } from 'react'
import {
  defaultInformationPresenterFactory,
  type InformationPageData,
  type InformationPresenterFactory,
} from '../presenter/InformationPresenter'

type InformationPageProps = { presenterFactory?: InformationPresenterFactory }

function InformationPage({ pageKey, presenterFactory = defaultInformationPresenterFactory }: { pageKey: string } & InformationPageProps) {
  const [page, setPage] = useState<InformationPageData>({ eyebrow: '', title: '', intro: '', items: [] })
  const [error, setError] = useState('')
  const presenter = useMemo(() => presenterFactory({ showPage: setPage, showError: setError }, pageKey), [pageKey, presenterFactory])
  useEffect(() => { void presenter.load() }, [presenter])

  return <section className="inner-page information-page">
    <div className="page-intro"><p className="eyebrow">{page.eyebrow}</p><h1>{page.title}</h1><p>{page.intro}</p></div>
    {error && <p className="error-banner" role="alert">{error}</p>}
    {page.items.length === 0 ? <div className="empty-state compact"><h3>{pageKey === 'podcasts' ? 'New episodes are on their way.' : pageKey === 'about' ? 'Coach profiles are coming soon.' : 'New writing is on its way.'}</h3><p>Check back soon for more from Living Dawn.</p></div> : <div className="information-grid">{page.items.map((item, index) => <article className="information-card" key={item.title}>
      <span className="card-index">0{index + 1}</span><h2>{item.title}</h2><p>{item.description}</p>
      {item.href && <a className="text-link" href={item.href} target={pageKey === 'podcasts' ? '_blank' : undefined} rel={pageKey === 'podcasts' ? 'noreferrer' : undefined}>{item.label ?? 'Learn more'} ↗</a>}
      {item.label && !item.href && <span className="coming-soon">{item.label}</span>}
    </article>)}</div>}
    <a className="button button-dark page-cta" href="#services">See what’s coming up <span aria-hidden="true">↗</span></a>
  </section>
}

export function BlogPage(props: InformationPageProps = {}) { return <InformationPage pageKey="blog" {...props} /> }
export function PodcastPage(props: InformationPageProps = {}) { return <InformationPage pageKey="podcasts" {...props} /> }
export function WhatWeOfferPage(props: InformationPageProps = {}) { return <InformationPage pageKey="offerings" {...props} /> }
export function AboutPage(props: InformationPageProps = {}) { return <InformationPage pageKey="about" {...props} /> }
