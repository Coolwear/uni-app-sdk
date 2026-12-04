import { argument } from '../common/arguments.js'
import { Events } from './events.js'

export function createReceiver() {
  const listeners = new Map()

  function emit(event, data) {
    const callbacks = listeners.get(event)
    if (!callbacks) return
    for (const callback of Array.from(callbacks)) {
      try {
        Promise.resolve(callback(data)).catch(error => console.error('Coolwear-Ble 客户事件处理出错', error))
      } catch (error) {
        console.error('Coolwear-Ble 客户事件处理出错', error)
      }
    }
  }

  function onNative(event, callback) {
    argument(typeof event === 'string' && event.startsWith('s2f_') && typeof callback === 'function', '请提供 s2f_ 事件名和回调函数')
    if (!listeners.has(event)) listeners.set(event, new Set())
    const group = listeners.get(event)
    group.add(callback)
    return () => {
      group.delete(callback)
      if (!group.size && listeners.get(event) === group) listeners.delete(event)
    }
  }

  function on(event, callback, subscribe = onNative) {
    const off = subscribe(event, callback)
    if (event !== Events.alarms) return off
    // 1.0 的便利接口同时接收 Android 单条闹钟和 iOS 闹钟列表。
    const offItem = subscribe('s2f_AlarmData', alarm => callback({ alarms: [alarm] }))
    return () => {
      off()
      offItem()
    }
  }

  return { emit, onNative, on }
}
