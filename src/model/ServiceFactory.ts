import type { Service } from './Service'

export interface ServiceFactory<TService extends Service> {
  create(): TService
}
