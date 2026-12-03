import { supabaseServiceFactory } from '../model/SupabaseService'
import type { ServicePort } from '../model/Service'
import type { ServiceFactory } from '../model/ServiceFactory'
import type { SupabaseService } from '../model/SupabaseService'
import { emptyUserInfo, type UserInfo } from '../model/types'
import { Presenter, type View } from './Presenter'

type AppBackend = ServicePort<SupabaseService,
  'isConfigured' | 'onAuthStateChange' | 'getCurrentUserEmail' | 'getManagerAccess'>

export interface AppView extends View {
  updateUserInfo(userInfo: UserInfo): void
  setSupabaseConnection(isConfigured: boolean): void
}

export class AppPresenter extends Presenter<AppView, AppBackend> {
  private connectionChecked = false
  private isConfigured = false

  constructor(view: AppView, serviceFactory: ServiceFactory<AppBackend> = supabaseServiceFactory) {
    super(view, serviceFactory)
  }

  initialize(): () => void {
    const unsubscribe = this.service.onAuthStateChange(() => {
      queueMicrotask(() => { void this.load() })
    })
    void this.load()
    return unsubscribe
  }

  async load(): Promise<void> {
    this.view.showError('')
    if (!this.connectionChecked) {
      this.isConfigured = this.service.isConfigured()
      this.view.setSupabaseConnection(this.isConfigured)
      this.connectionChecked = true
    }

    if (!this.isConfigured) {
      this.view.updateUserInfo(emptyUserInfo)
      return
    }

    this.view.updateUserInfo({ ...emptyUserInfo, isLoading: true })
    const userInfo = await this.doFailureReportingOperation(async () => {
      const [email, access] = await Promise.all([
        this.service.getCurrentUserEmail(),
        this.service.getManagerAccess(),
      ])
      return {
        userId: access.userId,
        email,
        isCoach: access.isCoach,
        isAdmin: access.isAdmin,
        isLoading: false,
      }
    }, undefined, 'your account information')
    this.view.updateUserInfo(userInfo ?? emptyUserInfo)
  }
}
