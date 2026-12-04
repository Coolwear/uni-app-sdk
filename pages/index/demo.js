import { invokeMethod, on } from '../../sdk/coolwear/index.js'

// 示例的三个页面共享同一份会话，后台收到的就绪、电量和断开事件也会更新它。
export const session = { device: null, sequence: 0, battery: null }

export function address(device) {
  return device?.uuidString || device?.deviceMac || ''
}

export function deviceName(device) {
  return device?.deviceName || '未命名设备'
}

on('s2f_ConnectBle', device => {
  if (!address(device)) return
  if (address(session.device).toUpperCase() !== address(device).toUpperCase()) {
    session.sequence++
    session.battery = null
  }
  session.device = device
})
on('s2f_ConnectState', ({ state }) => {
  if (session.device && [0, 5, 6].includes(state)) {
    session.sequence++
    session.device = session.battery = null
  }
})
on('s2f_BatteryInfo', data => { if (session.device) session.battery = data })

let connecting = null
export function cancelConnect(mac) {
  if (!connecting || connecting.mac !== mac) return Promise.resolve()
  connecting.finish(new Error('已取消连接'))
  return invokeMethod('f2s_DisConnectBle', { mac })
}

// 原生受理连接后还要等待握手，并核对就绪上报属于选中的设备。
export function connectDevice(device, reconnect = false) {
  const mac = address(device)
  const matches = item => !!mac && address(item).toUpperCase() === mac.toUpperCase()
  if (matches(session.device)) return Promise.resolve(session.device)
  if (!mac || connecting || session.device) return Promise.reject(new Error('请确认所选设备并先结束当前连接'))
  return new Promise((resolve, reject) => {
    const offReady = on('s2f_ConnectBle', ready => { if (matches(ready)) finish(null, ready) })
    const offState = on('s2f_ConnectState', info => {
      if (info.state === 0 || info.state === 6) finish(new Error(info.message || '设备在就绪前断开'))
    })
    const timer = setTimeout(() => {
      finish(new Error('连接超时，请重新扫描'))
      invokeMethod('f2s_DisConnectBle', { mac }).catch(err => console.error(errorText(err)))
    }, 30000)
    connecting = { mac, finish }
    function finish(error, ready) {
      if (connecting?.finish !== finish) return
      connecting = null
      clearTimeout(timer)
      offReady()
      offState()
      if (error) reject(error)
      else resolve(ready)
    }
    const request = reconnect
      ? invokeMethod('f2s_ReconnectBle', { mac, name: device.deviceName || '' })
      : invokeMethod('f2s_ConnectBle', { mac, devName: device.deviceName || '',
          deviceType: device.deviceType ?? -1, customerId: String(device.deviceId ?? '') })
    request.catch(finish)
  })
}

export function errorText(error) {
  return [error.code, error.message || error.errMsg || String(error)].filter(Boolean).join(' · ')
}

export function navigate(method, url) {
  return new Promise((resolve, reject) => uni[method]({ url, success: resolve, fail: reject }))
}

export function confirm(title, content) {
  return new Promise((resolve, reject) => uni.showModal({
    title, content, success: result => resolve(result.confirm), fail: reject
  }))
}
