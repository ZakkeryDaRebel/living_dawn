import { useEffect, useMemo, useState } from 'react'
import type { ServiceListing } from '../model/types'
import type { BlogPost } from '../model/types'
import { serviceCategories } from '../model/types'
import {
  defaultInformationPresenterFactory,
  type InformationItem,
  type InformationPageData,
  type InformationPresenterFactory,
} from '../presenter/InformationPresenter'
import { ServicePhotoCarousel } from './ServicePhotoCarousel'
import { BlogMarkdown } from './BlogMarkdown'
import { safeNavigationUrl } from './safeUrl'
import { formatCurrency, formatDate } from './formatters'

type InformationPageProps = { presenterFactory?: InformationPresenterFactory }
const logoFallback = '/Living%20Dawn%20Logo.png'

function ServiceOfferingCard({ service }: { service: ServiceListing }) {
  const category = serviceCategories.find((item) => item.value === service.category)?.label ?? 'Other'
  return <article className="information-card service-offering-card">
    <ServicePhotoCarousel photos={service.photos} serviceName={service.name} />
    <div className="service-offering-copy">
      <p className="service-type">{category} · {service.service_type === 'group_class' ? 'Group class' : 'One-on-one'}</p>
      <h2>{service.name}</h2>
      <p>{service.short_description || 'More details about this service are coming soon.'}</p>
      <div className="service-offering-details"><span>{service.duration_minutes} minutes</span><strong>{formatCurrency(service.base_price_cents, service.currency)}{service.service_type === 'group_class' ? ' / person' : ''}</strong></div>
    </div>
  </article>
}

function InformationItemCard({ item, index, pageKey }: { item: InformationItem; index: number; pageKey: string }) {
  const href = item.href ? safeNavigationUrl(item.href) : null
  return <article className="information-card">
    <span className="card-index">0{index + 1}</span><h2>{item.title}</h2><p>{item.description}</p>
    {href && <a className="text-link" href={href} target={pageKey === 'podcasts' ? '_blank' : undefined} rel={pageKey === 'podcasts' ? 'noopener noreferrer' : undefined}>{item.label ?? 'Learn more'} ↗</a>}
    {item.label && !href && <span className="coming-soon">{item.label}</span>}
  </article>
}

function InformationPage({ pageKey, presenterFactory = defaultInformationPresenterFactory }: { pageKey: string } & InformationPageProps) {
  const [page, setPage] = useState<InformationPageData>({ eyebrow: '', title: '', intro: '', items: [], coaches: [], services: [], blogPosts: [] })
  const [selectedBlogPost, setSelectedBlogPost] = useState<BlogPost | null>(null)
  const [blogSlug, setBlogSlug] = useState(() => pageKey === 'blog' ? window.location.hash.replace(/^#blog\/?/, '') : '')
  const [resolvedBlogSlug, setResolvedBlogSlug] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const presenter = useMemo(() => presenterFactory({
    showPage: setPage,
    showBlogPost: setSelectedBlogPost,
    showError: setError,
  }, pageKey), [pageKey, presenterFactory])
  useEffect(() => {
    let mounted = true
    void presenter.load().finally(() => { if (mounted) setLoading(false) })
    return () => { mounted = false }
  }, [presenter])
  useEffect(() => {
    if (pageKey !== 'blog') return
    const syncSlug = () => {
      setBlogSlug(window.location.hash.replace(/^#blog\/?/, ''))
      setResolvedBlogSlug('')
    }
    window.addEventListener('hashchange', syncSlug)
    return () => window.removeEventListener('hashchange', syncSlug)
  }, [pageKey])
  useEffect(() => {
    if (pageKey !== 'blog' || !blogSlug) return
    let active = true
    void presenter.loadBlogPost(blogSlug).finally(() => {
      if (active) setResolvedBlogSlug(blogSlug)
    })
    return () => { active = false }
  }, [blogSlug, pageKey, presenter])
  const blogPostLoadingNow = Boolean(blogSlug && resolvedBlogSlug !== blogSlug)
  return <section className="inner-page information-page">
    <div className="page-intro"><p className="eyebrow">{page.eyebrow}</p><h1>{page.title}</h1><p>{page.intro}</p></div>
    {error && <p className="error-banner" role="alert">{error}</p>}
    {pageKey === 'blog' ? loading ? <p className="loading-state">Gathering the journal…</p> : blogPostLoadingNow ? <p className="loading-state">Opening the journal post…</p> : selectedBlogPost?.slug === blogSlug && blogSlug ? <article className="journal-article">
      <a className="text-link" href="#blog">← Back to the journal</a>
      {selectedBlogPost.cover_image_url && <img className="journal-article-cover" src={selectedBlogPost.cover_image_url} alt="" />}
      <p className="eyebrow">{selectedBlogPost.published_at && formatDate(selectedBlogPost.published_at, { dateStyle: 'long' })}</p>
      <h2>{selectedBlogPost.title}</h2>
      {selectedBlogPost.excerpt && <p className="journal-article-excerpt">{selectedBlogPost.excerpt}</p>}
      <BlogMarkdown markdown={selectedBlogPost.body_markdown} />
    </article> : blogSlug ? <div className="empty-state compact"><h3>We couldn’t find that journal post.</h3><a className="text-link" href="#blog">Return to the journal →</a></div> : page.blogPosts.length ? <div className="information-grid journal-grid">{page.blogPosts.map((post) => <article className="information-card journal-card" key={post.id}>
      {post.cover_image_url && <img className="journal-card-cover" src={post.cover_image_url} alt="" />}
      <span className="card-index">{formatDate(post.published_at, { dateStyle: 'medium' })}</span>
      <h2>{post.title}</h2><p>{post.excerpt || 'A new reflection from Living Dawn.'}</p>
      <a className="text-link" href={`#blog/${post.slug}`}>Read article →</a>
    </article>)}</div> : <div className="empty-state compact"><h3>New reflections are on their way.</h3><p>Check back for practical ideas and small experiments to make your own.</p></div> : pageKey === 'about' ? <>
      <section className="company-info" aria-labelledby="company-info-heading">
        <h2 className="subheading" id="company-info-heading">The company</h2>
        <div className="information-grid">{page.items.map((item, index) => <InformationItemCard key={item.title} item={item} index={index} pageKey={pageKey} />)}</div>
      </section>
      <div className="coach-divider"><h2>Meet the coaches</h2></div>
      {page.coaches.length ? <div className="coach-profile-grid">{page.coaches.map((coach) => <article className="coach-profile-card" key={coach.id}>
        <img className={coach.imageUrl ? undefined : 'coach-profile-placeholder'} src={coach.imageUrl || logoFallback} alt={coach.imageUrl ? `${coach.name}, health coach` : `Living Dawn logo, placeholder portrait for ${coach.name}`} onError={(event) => { event.currentTarget.onerror = null; event.currentTarget.src = logoFallback; event.currentTarget.className = 'coach-profile-placeholder' }} />
        <div>
          <p className="service-type">Living Dawn coach</p><h2>{coach.name}</h2>
          <p>{coach.bio}</p>
          {coach.credentials && <p className="coach-credentials">{coach.credentials}</p>}
          {coach.specialties.length > 0 && <ul className="coach-specialties">{coach.specialties.map((specialty) => <li key={specialty}>{specialty}</li>)}</ul>}
        </div>
      </article>)}</div> : <div className="empty-state compact"><h3>Coach profiles are coming soon.</h3><p>Check back soon to meet the people behind Living Dawn.</p></div>}
    </> : pageKey === 'offerings' ? loading ? <p className="loading-state">Loading available services…</p> : page.services.length ? <div className="information-grid service-offering-grid">{page.services.map((service) => <ServiceOfferingCard key={service.id} service={service} />)}</div> : <div className="empty-state compact"><h3>No services are listed right now.</h3><p>Check the calendar for upcoming sessions, or come back soon. You can begin with one-on-one coaching or a shared movement class when services are available.</p></div> : page.items.length === 0 ? <div className="empty-state compact"><h3>{pageKey === 'podcasts' ? 'New conversations are on their way.' : 'New reflections are on their way.'}</h3><p>{pageKey === 'podcasts' ? 'When an episode is ready, bring the ideas that resonate into your own life and experiment at your pace.' : 'Check back for more from Living Dawn.'}</p></div> : <div className="information-grid">{page.items.map((item, index) => <InformationItemCard key={item.title} item={item} index={index} pageKey={pageKey} />)}</div>}
    <a className="button button-dark page-cta" href="#services">{pageKey === 'offerings' ? 'Browse session calendar' : 'See what’s coming up'} <span aria-hidden="true">↗</span></a>
  </section>
}

export function BlogPage(props: InformationPageProps = {}) { return <InformationPage pageKey="blog" {...props} /> }
export function PodcastPage(props: InformationPageProps = {}) { return <InformationPage pageKey="podcasts" {...props} /> }
export function WhatWeOfferPage(props: InformationPageProps = {}) { return <InformationPage pageKey="offerings" {...props} /> }
export function AboutPage(props: InformationPageProps = {}) { return <InformationPage pageKey="about" {...props} /> }
