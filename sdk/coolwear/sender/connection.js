import { toConnectionParams } from './f2s_ConnectBle.js'

export function createConnectionSender(command) {
  return {
    startScan: () => command('f2s_ScanBle'),
    stopScan: () => command('f2s_StopScanBle'),
    async connect(device) { return command('f2s_ConnectBle', toConnectionParams(device)) },
    async reconnect(device) { return command('f2s_ReconnectBle', toConnectionParams(device)) },
    disconnect: () => command('f2s_DisConnectBle'),
    unbind: () => command('f2s_UnbindBle'),
    getConnectionState: () => command('f2s_ConnectState')
  }
}
