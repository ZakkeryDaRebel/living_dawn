/** @jest-environment jsdom */
import { act, fireEvent, render, screen } from '@testing-library/react'
import { anything, instance, mock, when, verify } from 'ts-mockito'
import { AccountPage } from '../../src/component/AccountPage'
import { UserInfoProvider } from '../../src/component/userInfo/UserInfoProvider'
import { useUserInfoActions } from '../../src/component/userInfo/UserInfoHooks'
import type { SupabaseService } from '../../src/model/SupabaseService'
import { AccountPresenter } from '../../src/presenter/AccountPresenter'

function EnableAuth() {
  const actions = useUserInfoActions()
  return <button onClick={() => actions.setSupabaseConnection(true)}>Enable auth</button>
}

describe('AccountPage recovery and email-link modes', () => {
  it('sends recovery and magic links, validates password confirmation, and updates the password', async () => {
    const backend = mock<SupabaseService>()
    let authCallback: ((event: string, email: string | null) => void) | undefined
    when(backend.onAuthStateChange(anything())).thenCall((callback: (event: string, email: string | null) => void) => {
      authCallback = callback
      return () => undefined
    })
    when(backend.getCurrentUserEmail()).thenResolve(null)
    when(backend.sendPasswordReset('member@example.test')).thenResolve()
    when(backend.sendMagicLink('member@example.test')).thenResolve()
    when(backend.updatePassword('updated-password')).thenResolve()

    const { container } = render(
      <UserInfoProvider>
        <EnableAuth />
        <AccountPage presenterFactory={(view) => new AccountPresenter(view, { create: () => instance(backend) })} />
      </UserInfoProvider>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Enable auth' }))
    await screen.findByRole('heading', { name: 'My account' })

    fireEvent.click(screen.getByRole('button', { name: 'Forgot password?' }))
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'member@example.test' } })
    fireEvent.click(container.querySelector('.form-submit')!)
    expect(await screen.findByRole('status')).toHaveTextContent('password reset link is on its way')

    fireEvent.click(screen.getByRole('button', { name: 'Back to sign in' }))
    fireEvent.click(screen.getByRole('button', { name: 'Use a magic link' }))
    fireEvent.click(container.querySelector('.form-submit')!)
    expect(await screen.findByRole('status')).toHaveTextContent('sign-in link is on its way')

    await act(async () => {
      authCallback?.('PASSWORD_RECOVERY', 'member@example.test')
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(await screen.findByRole('heading', { name: 'Choose a new password' })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'different-password' } })
    fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: 'other-password' } })
    fireEvent.click(container.querySelector('.form-submit')!)
    expect(await screen.findByRole('alert')).toHaveTextContent('Those passwords don’t match.')
    verify(backend.updatePassword(anything())).never()

    fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: 'different-password' } })
    fireEvent.click(container.querySelector('.form-submit')!)
    expect(await screen.findByRole('status')).toHaveTextContent('Your password has been updated.')
    verify(backend.updatePassword('different-password')).once()
  })
})
