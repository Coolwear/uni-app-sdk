import type { EventPayloads } from '../index.js'
import type { EventSubscription } from './types.js'

export const receiverSubscriptions: { readonly [E in keyof EventPayloads]: EventSubscription<E> }
