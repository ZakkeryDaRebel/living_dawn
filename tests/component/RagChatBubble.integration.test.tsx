/** @jest-environment jsdom */
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { SupabaseService } from '../../src/model/SupabaseService'
import type { LivingDawnRagAnswer } from '../../src/model/types'
import { RagChatBubble } from '../../src/component/RagChatBubble'
import { RagPresenter } from '../../src/presenter/RagPresenter'

function renderRagBubble(answer: LivingDawnRagAnswer) {
  const askLivingDawn = jest.fn().mockResolvedValue(answer)
  const presenterFactory = (view: ConstructorParameters<typeof RagPresenter>[0]) =>
    new RagPresenter(view, { create: () => ({ askLivingDawn }) as unknown as SupabaseService })
  return { ...render(<RagChatBubble presenterFactory={presenterFactory} />), askLivingDawn }
}

describe('Ask Living Dawn chat bubble', () => {
  it('shows an answer with its published website source', async () => {
    const user = userEvent.setup()
    const { askLivingDawn } = renderRagBubble({
      answer: 'The consultation is a one-on-one session [1].',
      sources: [{ title: 'Health Coaching Consultation', url: '/#offerings', type: 'service' }],
      fallback: false,
    })

    await user.click(screen.getByRole('button', { name: 'Ask Living Dawn' }))
    await user.type(screen.getByLabelText('What would you like to know?'), 'What is the consultation?')
    await user.click(screen.getByRole('button', { name: 'Send' }))

    expect(askLivingDawn).toHaveBeenCalledWith('What is the consultation?')
    expect(await screen.findByText('The consultation is a one-on-one session [1].')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Health Coaching Consultation/ })).toHaveAttribute('href', '/#offerings')
  })

  it('shows the coach contact route when the site has no adequate evidence', async () => {
    const user = userEvent.setup()
    renderRagBubble({
      answer: 'I couldn’t find enough reliable information about that on the Living Dawn website.',
      sources: [],
      fallback: true,
    })

    await user.click(screen.getByRole('button', { name: 'Ask Living Dawn' }))
    await user.type(screen.getByLabelText('What would you like to know?'), 'Can you treat a rare condition?')
    await user.click(screen.getByRole('button', { name: 'Send' }))

    await waitFor(() => expect(screen.getByRole('link', { name: 'fakeEmail@livingdawn.test' })).toHaveAttribute('href', 'mailto:fakeEmail@livingdawn.test'))
  })
})
