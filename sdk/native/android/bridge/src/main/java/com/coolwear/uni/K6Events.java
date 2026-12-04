package com.coolwear.uni;

import ce.com.cenewbluesdk.BleContentProvider.CEBlueSharedPreference;
import ce.com.cenewbluesdk.CEBC;
import ce.com.cenewbluesdk.entity.K6_sleepData;
import ce.com.cenewbluesdk.entity.k6.*;
import ce.com.cenewbluesdk.proxy.interfaces.IK6AnalysiDevRcvDataManager;
import ce.com.cenewbluesdk.proxy.sdkhelper.BluetoothHelper;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;
import java.util.function.Function;
import static ce.com.cenewbluesdk.entity.k6.K6_Action.RCVD.*;
import static com.coolwear.uni.CoolwearBleModule.emit;
import static com.coolwear.uni.CoolwearBleModule.map;

final class K6Events {
    private final K6Session session;
    private final IK6AnalysiDevRcvDataManager manager;
    K6Events(BluetoothHelper ble, K6Session session) {
        this.session = session;
        manager = ble.getRcvDataManager();
    }

    private <T> void on(String type, Consumer<T> listener) {
        manager.<T>addBleDataResultListener(type, value -> {
            if (value != null) listener.accept(value);
            return false;
        });
    }

    private <T> void samples(String type, String event, Function<T, Map<String, Object>> convert) {
        this.<List<T>>on(type, batch -> {
            List<Map<String, Object>> records = new ArrayList<>(batch.size());
            for (T value : batch) if (value != null) records.add(convert.apply(value));
            emit(event, map("resultData", records));
        });
    }

    private void heart(String action, String event, int kind) {
        samples(action, event, (K6_HeartStruct h) ->
            map("startTime", h.getTime() / 1000, "value", h.getHeartNums(), "type", kind));
    }

    private void oxygen(String action, int kind) {
        samples(action, "s2f_O2Data", (K6_DATA_TYPE_REAL_O2 o) ->
            map("startTime", o.getTime(), "value", o.getValue(), "type", kind));
    }

    void register() {
        on(RCVD_BLUE_CONNECT_STATE_CHANGE, (Integer state) -> session.onState(state));
        on(RCVD_DEVINFO, (K6_DevInfoStruct device) -> {
            session.onDevice(map("deviceId", String.valueOf(device.getCustomer_id()),
                "deviceName", CEBlueSharedPreference.getDeviceName(), "deviceMac", CEBlueSharedPreference.getDevAddress(),
                "deviceVersion", device.getSoftwareVer(), "deviceType", session.deviceType(),
                "connectionState", K6Session.publicState(CEBC.BLUE_CONNECTED)));
        });
        on(RCVD_BATTERY, (K6_DATA_TYPE_BATTERY_INFO b) ->
            session.onSetting("s2f_BatteryInfo", map("battery", b.getBattery(), "chargerStatus", b.isChargerStatus())));
        on(RCVD_SPORT_DATA, (List<K6_Sport> batch) -> {
            for (K6_Sport s : batch) if (s != null) emit("s2f_StepInfo", map("startTime", s.getStarTime(),
                "step", s.getWalkSteps(), "distance", s.getDistance(), "calories", s.getCalories(), "duration", s.getDuration()));
        });
        on(RCVD_DATA_TYPE_HR_CONTROL, (K6_DATA_TYPE_HR_CONTROL value) -> emit("s2f_DetectionStatus",
            map("controlType", value.controlType, "controlState", value.controlState)));
        heart(RCVD_SPORT_HEART_FOR_SHOW, "s2f_HeartRateData", 1);
        heart(RCVD_DAILY_HEART, "s2f_HeartRateData", 2);
        heart(RCVD_SPORT_HEART, "s2f_HeartRateData", 3);
        // The vendor groups live and historical samples under the same listener.
        samples(RCVD_STRESS_SHOW, "s2f_HrvStressData", (K6_StressStruct s) ->
            map("startTime", s.getTime() / 1000, "value", s.getStressValue(), "type", 0, "metric", "stress"));
        samples(RCVD_SPORT_HRV_FOR_SHOW, "s2f_HrvStressData", (K6_HrvStruct h) ->
            map("startTime", h.getTime() / 1000, "value", h.getHrvNums(), "type", 0, "metric", "hrv"));
        oxygen(RCVD_DATA_TYPE_REAL_O2, 1);
        oxygen(RCVD_DATA_TYPE_REAL_O2_HISTORY, 2);
        samples(RCVD_SPORT_TEMP_FOR_SHOW, "s2f_TemperatureData", (K6_TempStruct t) ->
            map("startTime", t.getTime() / 1000, "value", t.getTempValue(), "type", 2));
        on(RCVD_K6_SLEEP_DATA, (K6_sleepData value) -> {
            List<Map<String, Object>> records = new ArrayList<>();
            if (value.getK6SleepData() != null) for (K6_sleepData s : value.getK6SleepData()) {
                if (s != null) records.add(map("startTime", s.getStartTime(), "endTime", s.getEndTime(),
                    "totalTime", s.getSleepTime(), "deepTime", s.getDeepTime(), "lightTime", s.getLightTime(),
                    "remTime", s.getMovementTime(), "sleepDetail", s.getSleepDetail()));
            }
            emit("s2f_SleepData", map("resultData", records));
        });
        on(RCVD_DATA_TYPE_FUNCTION_CONTROL, (K6_DATA_TYPE_FUNCTION_CONTROL f) ->
            session.onSetting("s2f_FunctionControlItems", map("gestureItemFlag", f.isHasGestureSupported(), "hrvItemFlag", f.isHasHrvSupported(),
                "temperatureItemFlag", f.isHasTemperature())));
        on(RCVD_DATA_TYPE_GESTURE_DATA, (K6_DATA_TYPE_GESTURE_CONFIG g) ->
            session.onSetting("s2f_GestureControl", map("controlType", g.getControlType())));
        on(RCVD_K6_DATA_TYPE_HEART_AUTO_SWITCH, (K6_DATA_TYPE_HEART_AUTO_SWITCH a) -> session.onSetting("s2f_AutoMonitorState",
            map("autoHrOpen", a.getAutoHROnoff() == 1, "autoSpo2Open", a.getAutoO2noff() == 1, "timeInterval", a.getTimeInterval() & 255)));
        on(RCVD_TAKE_PHOTOS, (Integer value) -> emit("s2f_TakePhoto", map("isOPen", value)));
        on(RCVD_SITTING_REMIND, (K6_SittingRemind s) -> session.onSetting("s2f_SedentaryReminder", map("switchFlag", s.getSwitch_flag(),
            "startHour", s.getStart_time_hour(), "startMin", s.getStart_time_min(), "endHour", s.getEnd_time_hour(),
            "endMin", s.getEnd_time_min(), "repeat", (int)s.getRepeat())));
        on(RCVD_K6_DATA_TYPE_DRINK_ALARM, (K6_DATA_TYPE_DRINK_ALARM d) -> session.onSetting("s2f_DrinkReminder", map("switchFlag", d.getOnoff(),
            "startHour", d.getStart_hour(), "startMin", d.getStart_min(), "endHour", d.getEnd_hour(),
            "endMin", d.getEnd_min(), "interval", d.getInterval())));
    }
}
