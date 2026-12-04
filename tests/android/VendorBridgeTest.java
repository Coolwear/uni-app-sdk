package com.coolwear.uni;

import ce.com.cenewbluesdk.CEBC;
import ce.com.cenewbluesdk.entity.k6.K6_MixInfoStruct;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** Runs against classes.jar from the two distributed AARs. */
public final class VendorBridgeTest {
    public static void main(String[] args) {
        require(K6Session.publicState(CEBC.BLUE_CONNECTING) == 3);
        require(K6Session.publicState(CEBC.BLUE_CONNECTED) == 4);
        require(K6Session.publicState(CEBC.BLUE_DISCONNECT) == 6);

        Map<String,Object> device = new HashMap<>();
        K6Advertisement.addIdentity(device, "0000000000V871_12".getBytes(StandardCharsets.US_ASCII), null);
        require("871".equals(device.get("deviceId")) && Integer.valueOf(12).equals(device.get("deviceType")));
        device.clear();
        K6Advertisement.addIdentity(device, new byte[1], new byte[]{2, 1, 6, 3, 0x19, (byte)192, 0});
        require(device.size() == 1 && Integer.valueOf(192).equals(device.get("deviceType")));
        device.clear();
        K6Advertisement.addIdentity(device, null, new byte[]{5, 0x19, (byte)193});
        require(device.isEmpty());

        byte[] time = {1, 2, 3, 4};
        List<K6_MixInfoStruct.Property> properties = K6Handshake.create(time).getList();
        require(properties.size() == 3);
        require(properties.get(0).getDate_type() == (byte)CEBC.K6.DATA_TYPE_TIME);
        require(Arrays.equals(properties.get(0).getData(), time));
        require(properties.get(1).getDate_type() == (byte)CEBC.K6.DATA_TYPE_MESSAGE_DISPLAY);
        require(properties.get(2).getDate_type() == (byte)CEBC.K6.DATA_TYPE_SET_DATA_SWITCH);
        require(Arrays.equals(properties.get(2).getData(), new byte[]{0}));
        System.out.println("PASS Android 1.4.3 connection states, advertisements and handshake");
    }

    private static void require(boolean value) {
        if (!value) throw new AssertionError();
    }
}
