/** @jest-environment jsdom */
import { render, screen } from '@testing-library/react'
import { anything, instance, mock, verify, when } from 'ts-mockito'
import { ManagementPage } from '../../src/component/ManagementPage'
import type { SupabaseService } from '../../src/model/SupabaseService'
import { ManagementPresenter } from '../../src/presenter/ManagementPresenter'
import type { ManagerAccess } from '../../src/model/types'

describe('ManagementPage for a visitor without manager access', () => {
  it('shows the restricted state and does not load manager-only records', async () => {
    const backend = mock<SupabaseService>()
    const anonymousAccess: ManagerAccess = { userId: null, coachId: null, isCoach: false, isAdmin: false }
    when(backend.onAuthStateChange(anything())).thenReturn(() => undefined)
    when(backend.getManagerAccess()).thenResolve(anonymousAccess)

    render(<ManagementPage presenterFactory={(view) => new ManagementPresenter(view, { create: () => instance(backend) })} />)

    expect(await screen.findByRole('heading', { name: 'Access restricted' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /return to the calendar/i })).toHaveAttribute('href', '#services')
    verify(backend.getManagerDashboard(anything())).never()
    verify(backend.createManagedService(anything(), anything())).never()
  })
})
