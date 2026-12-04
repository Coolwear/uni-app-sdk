package com.coolwear.uni;

import ce.com.cenewbluesdk.CEBC;
import ce.com.cenewbluesdk.entity.k6.K6_MixInfoStruct;
import java.util.Arrays;

final class K6Handshake {
    private K6Handshake() {}

    static K6_MixInfoStruct create(byte[] time) {
        K6_MixInfoStruct.Property clock = new K6_MixInfoStruct.Property((byte) CEBC.K6.DATA_TYPE_TIME, time);
        // The ring resets its display switch on reconnect. Android filters notifications on the phone.
        K6_MixInfoStruct.Property notifications = new K6_MixInfoStruct.Property(
            (byte) CEBC.K6.DATA_TYPE_MESSAGE_DISPLAY, new byte[]{1, (byte) 0xff, (byte) 0xff, 0, 0});
        // The customer enables history uploads after its listeners are ready.
        K6_MixInfoStruct.Property reporting = new K6_MixInfoStruct.Property(
            (byte) CEBC.K6.DATA_TYPE_SET_DATA_SWITCH, new byte[]{0});
        return new K6_MixInfoStruct(Arrays.asList(clock, notifications, reporting));
    }
}
