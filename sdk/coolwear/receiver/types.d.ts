import type { EventPayloads } from '../index.js'

export type EventSubscription<E extends keyof EventPayloads> = (handler: (data: EventPayloads[E]) => void) => () => void
