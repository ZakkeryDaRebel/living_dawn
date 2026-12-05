import { useEffect, useMemo, useState } from 'react'
import {
  defaultInformationPresenterFactory,
  type InformationPageData,
  type InformationPresenterFactory,
} from '../presenter/InformationPresenter'

type InformationPageProps = { presenterFactory?: InformationPresenterFactory }
const logoFallback = '/Living%20Dawn%20Logo.png'

function InformationPage({ pageKey, presenterFactory = defaultInformationPresenterFactory }: { pageKey: string } & InformationPageProps) {
  const [page, setPage] = useState<InformationPageData>({ eyebrow: '', title: '', intro: '', items: [] })
  const [error, setError] = useState('')
  const presenter = useMemo(() => presenterFactory({ showPage: setPage, showError: setError }, pageKey), [pageKey, presenterFactory])
  useEffect(() => { void presenter.load() }, [presenter])
  const companyItems = page.items.filter((item) => item.title !== 'Meet your coaches' && !page.coaches?.some((coach) => coach.name === item.title))

  return <section className="inner-page information-page">
    <div className="page-intro"><p className="eyebrow">{page.eyebrow}</p><h1>{page.title}</h1><p>{page.intro}</p></div>
    {error && <p className="error-banner" role="alert">{error}</p>}
    {pageKey === 'about' ? <>
      <section className="company-info" aria-labelledby="company-info-heading">
        <h2 className="subheading" id="company-info-heading">The company</h2>
        <div className="information-grid">{companyItems.map((item, index) => <article className="information-card" key={item.title}>
          <span className="card-index">0{index + 1}</span><h2>{item.title}</h2><p>{item.description}</p>
        </article>)}</div>
      </section>
      <div className="coach-divider"><h2>Meet the coaches</h2></div>
      {page.coaches?.length ? <div className="coach-profile-grid">{page.coaches.map((coach) => <article className="coach-profile-card" key={coach.id}>
        <img className={coach.imageUrl ? undefined : 'coach-profile-placeholder'} src={coach.imageUrl || logoFallback} alt={coach.imageUrl ? `${coach.name}, health coach` : `Living Dawn logo, placeholder portrait for ${coach.name}`} onError={(event) => { event.currentTarget.onerror = null; event.currentTarget.src = logoFallback; event.currentTarget.className = 'coach-profile-placeholder' }} />
        <div>
          <p className="service-type">Living Dawn coach</p><h2>{coach.name}</h2>
          <p>{coach.bio}</p>
          {coach.credentials && <p className="coach-credentials">{coach.credentials}</p>}
          {coach.specialties.length > 0 && <ul className="coach-specialties">{coach.specialties.map((specialty) => <li key={specialty}>{specialty}</li>)}</ul>}
        </div>
      </article>)}</div> : <div className="empty-state compact"><h3>Coach profiles are coming soon.</h3><p>Check back soon to meet the people behind Living Dawn.</p></div>}
    </> : page.items.length === 0 ? <div className="empty-state compact"><h3>{pageKey === 'podcasts' ? 'New episodes are on their way.' : 'New writing is on its way.'}</h3><p>Check back soon for more from Living Dawn.</p></div> : <div className="information-grid">{page.items.map((item, index) => <article className="information-card" key={item.title}>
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
