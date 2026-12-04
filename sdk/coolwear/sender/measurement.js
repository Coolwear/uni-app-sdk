import { argument, flag } from '../common/arguments.js'
import { toAutoMonitorParams } from './f2s_AutoMonitor.js'

const measurementCommands = new Map([
  ['heartRate', 'f2s_OpenHeartRate'], ['spo2', 'f2s_OpenO2'],
  ['stress', 'f2s_OpenStress'], ['hrv', 'f2s_OpenStress']
])

export function createMeasurementSender(command) {
  return {
    async setDataReporting(enabled) { return command('f2s_SetDataSwitch', { open: flag(enabled) }) },
    async setMeasurement(kind, enabled) {
      argument(measurementCommands.has(kind), '测量类型应为 heartRate、spo2、stress 或 hrv')
      return command(measurementCommands.get(kind), { open: flag(enabled) })
    },
    async setAutoMonitor(options) { return command('f2s_AutoMonitor', toAutoMonitorParams(options)) },
    setWorkout: workout => command('f2s_app_sport_cmd', workout)
  }
}
