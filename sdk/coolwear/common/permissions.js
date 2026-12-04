import { CoolwearError } from './errors.js'

// Called by initialize() from a user action, after the host's privacy flow.
export async function requestAndroidPermissions(runtime) {
  if (!runtime || String(runtime.os.name).toLowerCase() !== 'android') return
  const android = runtime.android
  const api = Number(android.importClass('android.os.Build$VERSION').SDK_INT)
  const names = api >= 31
    ? ['android.permission.BLUETOOTH_SCAN', 'android.permission.BLUETOOTH_CONNECT']
    : ['android.permission.ACCESS_FINE_LOCATION']
  const result = await new Promise((resolve, reject) => {
    android.requestPermissions(names, resolve, error => {
      reject(new CoolwearError('PERMISSION_ERROR', error.message || '无法请求蓝牙权限'))
    })
  })
  const deniedAlways = result.deniedAlways || []
  const denied = [...deniedAlways, ...(result.deniedPresent || [])]
  if (denied.length) {
    const error = new CoolwearError('PERMISSION_DENIED',
      deniedAlways.length ? '请在系统设置中授予附近设备或定位权限' : '蓝牙权限未获授权')
    error.denied = denied
    error.deniedAlways = deniedAlways
    throw error
  }
}
