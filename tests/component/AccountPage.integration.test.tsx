/** @jest-environment jsdom */
import { fireEvent, render, screen } from '@testing-library/react'
import { anything, instance, mock, verify, when } from 'ts-mockito'
import { AccountPage } from '../../src/component/AccountPage'
import { UserInfoProvider } from '../../src/component/userInfo/UserInfoProvider'
import { useUserInfoActions } from '../../src/component/userInfo/UserInfoHooks'
import type { SupabaseService } from '../../src/model/SupabaseService'
import { AccountPresenter } from '../../src/presenter/AccountPresenter'

function EnablePublicAuthControls() {
  const actions = useUserInfoActions()
  return <button onClick={() => actions.setSupabaseConnection(true)}>Enable auth form</button>
}

describe('AccountPage for an anonymous visitor', () => {
  it('shows sign-in and registration UI and reports rejected login attempts', async () => {
    const backend = mock<SupabaseService>()
    when(backend.onAuthStateChange(anything())).thenReturn(() => undefined)
    when(backend.getCurrentUserEmail()).thenResolve(null)
    when(backend.signIn('visitor@example.test', 'incorrect-password')).thenReject(new Error('Invalid credentials'))

    const { container } = render(
      <UserInfoProvider>
        <EnablePublicAuthControls />
        <AccountPage presenterFactory={(view) => new AccountPresenter(view, { create: () => instance(backend) })} />
      </UserInfoProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Enable auth form' }))
    expect(await screen.findByRole('heading', { name: 'My account' })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'visitor@example.test' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'incorrect-password' } })
    fireEvent.click(container.querySelector('.form-submit')!)

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid credentials')
    verify(backend.signIn('visitor@example.test', 'incorrect-password')).once()
  })
})
