/** @jest-environment jsdom */
import { render, screen } from '@testing-library/react'
import { SiteHeader } from '../../src/component/SiteHeader'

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
})
