/** @jest-environment jsdom */
import { fireEvent, render, screen } from '@testing-library/react'
import { UserInfoProvider } from '../../../src/component/userInfo/UserInfoProvider'
import { useSupabaseConnection, useUserInfo, useUserInfoActions } from '../../../src/component/userInfo/UserInfoHooks'

function UserInfoProbe() {
  const userInfo = useUserInfo()
  const isConfigured = useSupabaseConnection()
  const actions = useUserInfoActions()

  return <div>
    <span>{userInfo.email ?? 'signed-out'}</span>
    <span>{isConfigured ? 'configured' : 'not-configured'}</span>
    <button onClick={() => actions.setSupabaseConnection(true)}>Set connection</button>
    <button onClick={actions.clearUserInfo}>Clear user</button>
  </div>
}

describe('user info hooks', () => {
  it('shares user state and connection status through provider actions', () => {
    render(<UserInfoProvider><UserInfoProbe /></UserInfoProvider>)
    expect(screen.getByText('signed-out')).toBeInTheDocument()
    expect(screen.getByText('not-configured')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Set connection' }))
    expect(screen.getByText('configured')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Clear user' }))
    expect(screen.getByText('signed-out')).toBeInTheDocument()
  })
})
