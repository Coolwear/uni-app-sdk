import { CoolwearError } from './errors.js'
import { argument, optionsObject } from './arguments.js'

function nativeCall(plugin, method, params) {
  return new Promise((resolve, reject) => {
    // 通话授权等待用户在系统对话框中选择。
    const android = typeof plus !== 'undefined' && plus.os?.name?.toLowerCase() === 'android'
    const waitsForPermission = android && (method === 'f2s_check_call_permissions' ||
      (method === 'f2s_call_notification' && params.isOpen === true))
    const timer = waitsForPermission ? undefined :
      setTimeout(() => reject(new CoolwearError('COMMAND_TIMEOUT', method + ' 等待原生回调超时')), 30000)
    try {
      plugin.execute({ method, params }, result => {
        clearTimeout(timer)
        if (result && result.ok === true) resolve(result.data)
        else reject(new CoolwearError(result?.code || 'BRIDGE_ERROR', result?.message || method + ' 调用失败'))
      })
    } catch (error) {
      clearTimeout(timer)
      reject(new CoolwearError('BRIDGE_ERROR', error.message || String(error)))
    }
  })
}

export function createChannel(loadPlugin, permissions, emit) {
  let plugin
  let lifecycle
  let initialized = false

  function getPlugin() {
    if (plugin) return plugin
    let loaded
    try { loaded = loadPlugin() }
    catch (error) {
      throw new CoolwearError('PLUGIN_UNAVAILABLE', '无法加载 Coolwear-Ble 原生插件：' + (error.message || String(error)))
    }
    if (!loaded || typeof loaded.execute !== 'function' || typeof loaded.subscribe !== 'function') {
      throw new CoolwearError('PLUGIN_UNAVAILABLE', '请在包含 Coolwear-Ble 原生插件的 Android 或 iOS App 基座中运行')
    }
    loaded.subscribe({}, message => {
      if (message?.event) emit(message.event, message.data)
    })
    plugin = loaded
    return plugin
  }

  function adapterCommand(method, params) {
    if (lifecycle?.method === method) return lifecycle.result
    const previous = lifecycle?.result.catch(() => {})
    const result = Promise.resolve(previous).then(async () => {
      const loaded = getPlugin()
      if (method === 'f2s_OpenBle') await permissions()
      const value = await nativeCall(loaded, method, params)
      initialized = method === 'f2s_OpenBle'
      return value
    })
    const blocksCalls = !initialized || method === 'f2s_CloseBle' || Boolean(lifecycle?.blocksCalls)
    lifecycle = { method, result, blocksCalls }
    const clear = () => { if (lifecycle?.result === result) lifecycle = undefined }
    result.then(clear, clear)
    return result
  }

  async function invokeMethod(method, params = {}) {
    argument(typeof method === 'string' && method.startsWith('f2s_'), '请使用 Flutter 的 f2s_ 原生命令名')
    optionsObject(params)
    if (method === 'f2s_OpenBle' || method === 'f2s_CloseBle') return adapterCommand(method, params)
    if (lifecycle?.blocksCalls) await lifecycle.result
    return nativeCall(getPlugin(), method, params)
  }

  async function command(method, params = {}) {
    if (!initialized) throw new CoolwearError('NOT_INITIALIZED', '请先等待 initialize() 完成')
    return invokeMethod(method, params)
  }

  return { invokeMethod, command }
}
