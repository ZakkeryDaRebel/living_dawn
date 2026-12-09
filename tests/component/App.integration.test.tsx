/** @jest-environment jsdom */
import { act, cleanup, render, screen } from '@testing-library/react'
import App from '../../src/App'
import { useUserInfo } from '../../src/component/userInfo/UserInfoHooks'

jest.mock('../../src/component/ServicePage', () => ({
  ServicePage: () => <div>Services test view</div>,
}))
jest.mock('../../src/component/AccountPage', () => ({
  AccountPage: () => <div>Account test view</div>,
}))
jest.mock('../../src/component/InformationPages', () => ({
  AboutPage: () => <div>About test view</div>,
  BlogPage: () => <div>Blog test view</div>,
  PodcastPage: () => <div>Podcast test view</div>,
  WhatWeOfferPage: () => <div>Offerings test view</div>,
}))
jest.mock('../../src/component/ManagementPage', () => ({
  ManagementPage: () => <div>Management test view</div>,
}))
jest.mock('../../src/component/RagChatBubble', () => ({
  RagChatBubble: () => <button type="button">Ask Living Dawn</button>,
}))
jest.mock('../../src/presenter/AppPresenter', () => ({
  AppPresenter: class {
    initialize() { return () => undefined }
  },
}))
jest.mock('../../src/component/userInfo/UserInfoHooks', () => ({
  useUserInfo: jest.fn(),
  useUserInfoActions: () => ({ updateUserInfo: jest.fn(), setSupabaseConnection: jest.fn() }),
}))

const mockedUseUserInfo = jest.mocked(useUserInfo)

describe('App routing integration for signed-out visitors', () => {
  beforeEach(() => {
    mockedUseUserInfo.mockReturnValue({ userId: null, email: null, isCoach: false, isAdmin: false, isLoading: false })
  })

  afterEach(() => {
    cleanup()
    window.history.replaceState(null, '', '/')
  })

  it.each([
    ['#services', 'Services test view'],
    ['#account', 'Account test view'],
    ['#blog', 'Blog test view'],
    ['#blog/a-soft-start', 'Blog test view'],
    ['#podcasts', 'Podcast test view'],
    ['#offerings', 'Offerings test view'],
    ['#about', 'About test view'],
    ['#manage', 'Management test view'],
    ['#not-a-page', 'Services test view'],
  ])('routes %s to the matching page', (hash, expectedView) => {
    window.history.replaceState(null, '', `/${hash}`)
    render(<App />)

    expect(screen.getByText(expectedView)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ask Living Dawn' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Coach Studio' })).not.toBeInTheDocument()
  })

  it('updates the selected page when the hash changes', () => {
    window.history.replaceState(null, '', '/#services')
    render(<App />)
    expect(screen.getByText('Services test view')).toBeInTheDocument()

    act(() => {
      window.history.replaceState(null, '', '/#podcasts')
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })

    expect(screen.getByText('Podcast test view')).toBeInTheDocument()
  })
})
