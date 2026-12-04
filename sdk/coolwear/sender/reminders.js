export function createReminderSender(command) {
  return {
    requestAlarms: () => command('f2s_req_alarm_data'),
    setAlarm: alarm => command('f2s_add_alarm', alarm),
    setSedentaryReminder: reminder => command('f2s_Set_Sedentary_Reminder', reminder),
    setDrinkReminder: reminder => command('f2s_Set_Drink_Remind', reminder),
    setMedicationReminder: reminder => command('f2s_Set_Drug_Alarm', reminder)
  }
}
