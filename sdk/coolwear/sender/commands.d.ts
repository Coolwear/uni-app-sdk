import type { NativeMethods } from '../index.js'
import type { CommandSender } from './types.js'

export declare const senderCommands: { readonly [M in keyof NativeMethods]: CommandSender<M> }
