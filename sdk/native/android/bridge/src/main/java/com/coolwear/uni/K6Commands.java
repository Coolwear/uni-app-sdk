package com.coolwear.uni;

import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import com.alibaba.fastjson.JSONObject;
import java.io.File;
import ce.com.cenewbluesdk.BleContentProvider.CEBlueSharedPreference;
import ce.com.cenewbluesdk.entity.k6.K6_DATA_TYPE_FIND_PHONE_OR_DEVICE;
import ce.com.cenewbluesdk.entity.k6.K6_SendUserInfo;
import ce.com.cenewbluesdk.proxy.BleFactory;
import ce.com.cenewbluesdk.proxy.sdkhelper.BluetoothHelper;
import ce.com.cenewbluesdk.proxy.sdkhelper.SendBlueToothData;

final class K6Commands {
    private static int number(JSONObject p, String name, long min, long max) {
        Object value = p.get(name);
        if (!(value instanceof Number)) throw new IllegalArgumentException(name + " must be a number");
        double n = ((Number)value).doubleValue();
        if (!Double.isFinite(n) || n != Math.rint(n) || n < min || n > max)
            throw new IllegalArgumentException(name + " out of range");
        return (int)((Number)value).longValue();
    }
    private static int uint8(JSONObject p, String name) { return number(p, name, 0, 255); }
    private static int hour(JSONObject p, String name) { return number(p, name, 0, 23); }
    private static int minute(JSONObject p, String name) { return number(p, name, 0, 59); }
    static int flag(JSONObject p, String name) {
        if (p.get(name) instanceof Boolean) return p.getBooleanValue(name) ? 1 : 0;
        return number(p, name, 0, 1);
    }
    private static String string(JSONObject p, String name) {
        if (!(p.get(name) instanceof String)) throw new IllegalArgumentException(name + " must be a string");
        return p.getString(name);
    }
    private static void sendUser(JSONObject p) {
        int id = p.containsKey("userId") ? number(p, "userId", Integer.MIN_VALUE, 0xffffffffL) : 0;
        int sex = number(p, "sex", 0, 1);
        int age = uint8(p, "age");
        int height = number(p, "height", 1, 255);
        int weight = number(p, "weight", 1, 255);
        CEBlueSharedPreference.setAppDeviceUserInfo(new JSONObject(CoolwearBleModule.map(
            "userId", id, "userSex", sex, "userAge", age, "userHeight", height, "userWeight", weight)).toJSONString());
        BleFactory.getInstance().getK6Proxy().getSendHelper().sendUserInfo(new K6_SendUserInfo(id, sex, age, height, weight, 0));
    }

    static Object execute(String method, JSONObject p, BluetoothHelper helper) {
        SendBlueToothData send = helper.getSendBlueData();
        switch (method) {
            case "f2s_mbi": sendUser(p); break;
            case "f2s_SetDataSwitch": helper.setEnableGsDataTrans(flag(p, "open") == 1); break;
            case "f2s_OpenHeartRate": send.sendHeartRateSwitch(flag(p, "open")); break;
            case "f2s_OpenO2": send.sendBloodOxygenDetection(flag(p, "open")); break;
            case "f2s_OpenStress": send.sendStressSwitch(flag(p, "open")); break;
            case "f2s_OpenHRV": send.sendHRVSwitch(flag(p, "open")); break;
            case "f2s_AutoMonitor":
                send.sendHeartAutoSwitch(flag(p, "autoHrOpen"), flag(p, "autoSpo2Open"), uint8(p, "timeInterval"));
                break;
            case "f2s_shut_down": send.sendShutDown(); break;
            case "f2s_FindDevice":
                helper.getSendDataManager().sendK6_SEND_DATA_TYPE_FIND_PHONE(
                    new K6_DATA_TYPE_FIND_PHONE_OR_DEVICE(flag(p, "open")));
                break;
            case "f2s_GestureControl": send.sendGestureConfig(uint8(p, "controlType")); break;
            case "f2s_CreateBond": {
                BluetoothDevice device = BluetoothAdapter.getDefaultAdapter().getRemoteDevice(CEBlueSharedPreference.getDevAddress());
                if (device.getBondState() == BluetoothDevice.BOND_NONE && !device.createBond())
                    throw new CoolwearBleModule.Failure("BOND_FAILED", "System pairing did not start");
                break;
            }
            case "f2s_startOta": {
                File file = new File(string(p, "filePath"));
                if (!file.isAbsolute() || !file.isFile() || !file.canRead() || file.length() == 0)
                    throw new IllegalArgumentException("filePath must identify a readable local firmware file");
                K6Ota.start(file, string(p, "newVersion"), string(p, "oldVersion"), helper);
                break;
            }
            case "f2s_take_photo": send.sendPhotoSwitch(flag(p, "isOpen") == 1); break;
            case "f2s_app_sport_cmd":
                send.sendAppSport(uint8(p, "sportType"), uint8(p, "sportStatus"),
                    number(p, "time", 0, Integer.MAX_VALUE), number(p, "distance", 0, Integer.MAX_VALUE));
                break;
            case "f2s_Set_Sedentary_Reminder":
                send.sendSittingRemind(hour(p, "startHour"), minute(p, "startMin"), hour(p, "endHour"),
                    minute(p, "endMin"), number(p, "repeat", -128, 255), flag(p, "switchFlag"), 0);
                break;
            case "f2s_Set_Drink_Remind":
                send.sendDrinkRemind(hour(p, "startHour"), minute(p, "startMin"), hour(p, "endHour"),
                    minute(p, "endMin"), uint8(p, "interval"), flag(p, "switchFlag"));
                break;
            default: throw new CoolwearBleModule.Failure("UNSUPPORTED_METHOD", method);
        }
        return "success";
    }
}
