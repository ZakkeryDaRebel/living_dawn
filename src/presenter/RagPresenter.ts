import { supabaseServiceFactory } from '../model/SupabaseService'
import type { ServicePort } from '../model/Service'
import type { ServiceFactory } from '../model/ServiceFactory'
import type { SupabaseService } from '../model/SupabaseService'
import type { LivingDawnRagAnswer } from '../model/types'
import { Presenter, type View } from './Presenter'

type RagBackend = ServicePort<SupabaseService, 'askLivingDawn'>

export interface RagChatView extends View {
  showAnswer(answer: LivingDawnRagAnswer | null): void
  showLoading(loading: boolean): void
}

export class RagPresenter extends Presenter<RagChatView, RagBackend> {
  constructor(view: RagChatView, serviceFactory: ServiceFactory<RagBackend> = supabaseServiceFactory) {
    super(view, serviceFactory)
  }

  async ask(question: string): Promise<void> {
    const normalizedQuestion = question.trim()
    if (!normalizedQuestion) {
      this.view.showError('Write a question first.')
      return
    }
    if (normalizedQuestion.length > 1000) {
      this.view.showError('Keep your question under 1,000 characters.')
      return
    }

    this.view.showError('')
    this.view.showAnswer(null)
    this.view.showLoading(true)
    await this.doFailureReportingOperation(
      async () => this.view.showAnswer(await this.service.askLivingDawn(normalizedQuestion)),
      () => this.view.showLoading(false),
      'an answer from Living Dawn',
    )
  }
}

export type RagPresenterFactory = (view: RagChatView) => RagPresenter

export const defaultRagPresenterFactory: RagPresenterFactory = (view) => new RagPresenter(view)
