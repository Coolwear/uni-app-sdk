package com.coolwear.uni;

import java.nio.charset.StandardCharsets;
import java.util.Map;

final class K6Advertisement {
    private K6Advertisement() {}

    static void addIdentity(Map<String, Object> device, byte[] manufacturer, byte[] advertisement) {
        // Older product advertisements embed V123_0 in the manufacturer payload.
        // The vendor's "pid" is the manufacturer data key and includes battery information.
        if (manufacturer != null && manufacturer.length >= 14 && manufacturer[10] == 'V') {
            String customer = new String(manufacturer, 11, 3, StandardCharsets.US_ASCII);
            if (customer.matches("[0-9]{3}")) device.put("deviceId", customer);
            if (manufacturer.length >= 16 && manufacturer[14] == '_' && digit(manufacturer[15])) {
                int type = manufacturer[15] - '0';
                if (manufacturer.length >= 17 && digit(manufacturer[16])) type = type * 10 + manufacturer[16] - '0';
                device.put("deviceType", type);
                return;
            }
        }
        // Newer product advertisements use the standard BLE Appearance AD type.
        for (int i = 0; advertisement != null && i < advertisement.length;) {
            int length = advertisement[i] & 255;
            if (length == 0 || length >= advertisement.length - i) break;
            if (length == 3 && advertisement[i + 1] == 0x19) {
                device.put("deviceType", (advertisement[i + 2] & 255) | ((advertisement[i + 3] & 255) << 8));
                break;
            }
            i += length + 1;
        }
    }

    private static boolean digit(byte value) { return value >= '0' && value <= '9'; }
}
