export abstract class Service {}

export type ServicePort<TService extends Service, TMethods extends keyof TService> =
  Service & Pick<TService, TMethods>
