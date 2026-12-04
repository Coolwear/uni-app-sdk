import type { NativeMethods, NativeResult } from '../index.js'

export type CommandSender<M extends keyof NativeMethods> = (
  ...args: NativeMethods[M] extends Record<string, never> ? [params?: NativeMethods[M]] : [params: NativeMethods[M]]
) => Promise<NativeResult<M>>
