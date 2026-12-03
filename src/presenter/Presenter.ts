import type { Service } from '../model/Service'
import type { ServiceFactory } from '../model/ServiceFactory'

export interface View {
  showError(message: string): void
}

export abstract class Presenter<V extends View, S extends Service> {
  private readonly storedView: V
  private readonly storedService: S

  protected constructor(view: V, serviceFactory: ServiceFactory<S>) {
    this.storedView = view
    this.storedService = serviceFactory.create()
  }

  protected get view(): V {
    return this.storedView
  }

  protected get service(): S {
    return this.storedService
  }

  protected async doFailureReportingOperation<T>(
    operation: () => T | Promise<T>,
    finallyOperation: (() => void | Promise<void>) | undefined,
    errorMessageLocation: string,
  ): Promise<T | undefined> {
    try {
      return await operation()
    } catch (error) {
      this.view.showError(error instanceof Error ? error.message : `Could not load ${errorMessageLocation}.`)
      return undefined
    } finally {
      await finallyOperation?.()
    }
  }
}
