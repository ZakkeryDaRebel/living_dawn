import { anything, deepEqual, instance, mock, verify, when } from 'ts-mockito'
import type { SupabaseService } from '../../src/model/SupabaseService'
import type { LivingDawnRagAnswer } from '../../src/model/types'
import { RagPresenter, type RagChatView } from '../../src/presenter/RagPresenter'

const answer: LivingDawnRagAnswer = {
  answer: 'One-on-one health coaching is available [1].',
  sources: [{ title: 'Health Coaching Consultation', url: '/#offerings', type: 'service' }],
  fallback: false,
}

describe('RagPresenter', () => {
  it('normalizes a question and sends the website-grounded answer to the view', async () => {
    const service = mock<SupabaseService>()
    const view = mock<RagChatView>()
    when(service.askLivingDawn('What can I book?')).thenResolve(answer)

    await new RagPresenter(instance(view), { create: () => instance(service) }).ask('  What can I book?  ')

    verify(service.askLivingDawn('What can I book?')).once()
    verify(view.showAnswer(null)).once()
    verify(view.showAnswer(deepEqual(answer))).once()
    verify(view.showLoading(true)).once()
    verify(view.showLoading(false)).once()
    verify(view.showError('')).once()
  })

  it('validates empty and overly long questions before calling the service', async () => {
    const service = mock<SupabaseService>()
    const view = mock<RagChatView>()
    const presenter = new RagPresenter(instance(view), { create: () => instance(service) })

    await presenter.ask('   ')
    await presenter.ask('x'.repeat(1001))

    verify(service.askLivingDawn(anything())).never()
    verify(view.showError('Write a question first.')).once()
    verify(view.showError('Keep your question under 1,000 characters.')).once()
  })

  it('reports service errors and always clears loading state', async () => {
    const service = mock<SupabaseService>()
    const view = mock<RagChatView>()
    when(service.askLivingDawn('What should I ask?')).thenReject(new Error('Try again shortly.'))

    await new RagPresenter(instance(view), { create: () => instance(service) }).ask('What should I ask?')

    verify(view.showError('Try again shortly.')).once()
    verify(view.showLoading(false)).once()
  })
})
