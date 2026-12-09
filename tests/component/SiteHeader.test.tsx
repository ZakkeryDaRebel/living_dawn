/** @jest-environment jsdom */
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SiteHeader } from '../../src/component/SiteHeader'
import { prefetchPublicPageData } from '../../src/model/SupabaseService'

jest.mock('../../src/model/SupabaseService', () => ({
  prefetchPublicPageData: jest.fn(),
}))

describe('SiteHeader for an anonymous visitor', () => {
  it('shows public navigation and hides Coach Studio', () => {
    render(<SiteHeader activePage="services" canManage={false} isAdmin={false} />)

    expect(screen.getByRole('link', { name: 'Calendar' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'What we offer' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'My account' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Ask us' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Coach Studio' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Admin Dashboard' })).not.toBeInTheDocument()
  })

  it('shows the Admin Dashboard only for an administrator', () => {
    render(<SiteHeader activePage="admin" canManage isAdmin />)
    expect(screen.getByRole('link', { name: 'Admin Dashboard' })).toHaveAttribute('href', '#admin')
  })

  it('prefetches public page data on pointer hover and keyboard focus', async () => {
    const user = userEvent.setup()
    render(<SiteHeader activePage="services" canManage={false} isAdmin={false} />)

    await user.hover(screen.getByRole('link', { name: 'Journal' }))
    fireEvent.focus(screen.getByRole('link', { name: 'What we offer' }))
    fireEvent.focus(screen.getByRole('link', { name: 'About' }))
    fireEvent.focus(screen.getByRole('link', { name: 'Podcast' }))

    expect(prefetchPublicPageData).toHaveBeenCalledWith('blog')
    expect(prefetchPublicPageData).toHaveBeenCalledWith('offerings')
    expect(prefetchPublicPageData).toHaveBeenCalledWith('about')
    expect(prefetchPublicPageData).toHaveBeenCalledWith('podcasts')
  })

  it('does not prefetch private or calendar routes', async () => {
    const user = userEvent.setup()
    render(<SiteHeader activePage="services" canManage isAdmin />)

    await user.hover(screen.getByRole('link', { name: 'Calendar' }))
    await user.hover(screen.getByRole('link', { name: 'Coach Studio' }))
    await user.hover(screen.getByRole('link', { name: 'Admin Dashboard' }))
    await user.hover(screen.getByRole('link', { name: 'My account' }))

    expect(prefetchPublicPageData).not.toHaveBeenCalled()
  })
})
