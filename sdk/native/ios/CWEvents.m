#import "CWEvents.h"

static void publishMeasurements(NSDictionary *data, NSString *list, NSString *valueKey,
                                NSNumber *type, NSString *event, CWEmit emit) {
    NSMutableArray *records = [NSMutableArray array];
    BOOL temperature = [event isEqualToString:@"s2f_TemperatureData"];
    BOOL rri = [list isEqualToString:@"hrvMetricsInfos"];
    for (NSDictionary *item in data[list]) {
        NSNumber *value = item[valueKey];
        if (![item[@"time"] isKindOfClass:NSNumber.class] || ![value isKindOfClass:NSNumber.class]) continue;
        if (temperature) value = @([[NSString stringWithFormat:@"%.1f", value.doubleValue] doubleValue]);
        NSMutableDictionary *sample = [@{@"startTime":item[@"time"], @"value":value, @"type":type} mutableCopy];
        if ([event isEqualToString:@"s2f_HrvStressData"]) sample[@"metric"] = rri ? @"hrv" : @"device";
        if (rri) {
            for (NSString *key in @[@"meanRR", @"sdnn", @"rmssd", @"pnn50", @"meanHR",
                                    @"validCount", @"rejectedCount", @"quality", @"flags"]) {
                if ([item[key] isKindOfClass:NSNumber.class]) sample[key] = item[key];
            }
        }
        [records addObject:sample];
    }
    if (records.count) emit(event, @{@"resultData":records});
}

static NSDictionary *sleepRecord(NSArray<NSDictionary *> *points) {
    if (points.count < 2) return nil;
    NSMutableArray *detail = [NSMutableArray array];
    NSInteger minutes[6] = {0};
    NSInteger total = 0;
    for (NSUInteger i = 1; i < points.count; i++) {
        NSInteger stage = [points[i-1][@"SleepType"] integerValue];
        if (stage == 1) stage = 3;
        NSInteger duration = ([points[i][@"SleepStartTime"] longLongValue] -
                              [points[i-1][@"SleepStartTime"] longLongValue]) / 60;
        if (duration <= 0) continue;
        [detail addObject:@{@(stage).stringValue:@(duration)}];
        if (stage >= 2 && stage <= 5) minutes[stage] += duration;
        total += duration;
    }
    if (!detail.count) return nil;
    NSData *json = [NSJSONSerialization dataWithJSONObject:detail options:0 error:nil];
    if (!json) return nil;
    return @{@"startTime":points.firstObject[@"SleepStartTime"], @"endTime":points.lastObject[@"SleepStartTime"],
             @"totalTime":@(total), @"deepTime":@(minutes[2]), @"lightTime":@(minutes[3]), @"wakeupTime":@(minutes[4]),
             @"remTime":@(minutes[5]), @"sleepDetail":[[NSString alloc] initWithData:json encoding:NSUTF8StringEncoding]};
}

static void publishSleep(NSArray *groups, CWEmit emit) {
    NSMutableArray<NSDictionary *> *entries = [NSMutableArray array];
    for (NSDictionary *group in groups) {
        for (NSDictionary *point in group[@"sleepInfos"]) {
            if ([point[@"SleepStartTime"] isKindOfClass:NSNumber.class] && [point[@"SleepType"] isKindOfClass:NSNumber.class])
                [entries addObject:point];
        }
    }
    // Keep device order at equal timestamps: the SDK can report START then DEEP at the same second.
    NSArray<NSDictionary *> *ordered = [entries sortedArrayWithOptions:NSSortStable usingComparator:^NSComparisonResult(NSDictionary *a, NSDictionary *b) {
        return [a[@"SleepStartTime"] compare:b[@"SleepStartTime"]];
    }];
    NSMutableArray *records = [NSMutableArray array];
    NSMutableArray<NSDictionary *> *points = [NSMutableArray array];
    for (NSDictionary *point in ordered) {
        NSNumber *time = point[@"SleepStartTime"];
        // The SDK groups up to 15 points per packet. Only a new START marks another sleep.
        if ([point[@"SleepType"] integerValue] == 1 && points.count &&
            ![time isEqual:points.firstObject[@"SleepStartTime"]]) {
            NSDictionary *record = sleepRecord(points);
            if (record) [records addObject:record];
            [points removeAllObjects];
        }
        if ([time isEqual:points.lastObject[@"SleepStartTime"]]) [points removeLastObject];
        [points addObject:point];
    }
    NSDictionary *last = sleepRecord(points);
    if (last) [records addObject:last];
    if (records.count) emit(@"s2f_SleepData", @{@"resultData":records});
}

void CWPublishData(K6_DataFuncType type, id data, CWEmit emit) {
    if (type == DATA_TYPE_SLEEP) {
        if ([data isKindOfClass:NSArray.class]) publishSleep(data, emit);
        else if ([data isKindOfClass:NSDictionary.class]) publishSleep(@[data], emit);
        return;
    }
    if (![data isKindOfClass:NSDictionary.class]) return;
    NSDictionary *d = data;
    switch (type) {
        case DATA_TYPE_BATTERY_INFO:
            emit(@"s2f_BatteryInfo", @{@"battery":d[@"battery_capacity"] ?: @0, @"chargerStatus":@([d[@"charger_status"] boolValue])});
            break;
        case DATA_TYPE_REAL_HEART:
        case DATA_TYPE_HISTORY_HEART:
        case DATA_TYPE_EXERCISE_HEART:
            publishMeasurements(d, @"heartInfos", @"heartNum", @(type == DATA_TYPE_REAL_HEART ? 1 : type == DATA_TYPE_HISTORY_HEART ? 2 : 3), @"s2f_HeartRateData", emit);
            break;
        case DATA_TYPE_REAL_HRV:
        case DATA_TYPE_HISTORY_HRV:
            publishMeasurements(d, @"heartInfos", @"heartNum", @(type == DATA_TYPE_REAL_HRV ? 1 : 2), @"s2f_HrvStressData", emit);
            break;
        case DATA_TYPE_REAL_HRV_METRICS:
        case DATA_TYPE_HISTORY_HRV_METRICS:
            publishMeasurements(d, @"hrvMetricsInfos", @"rmssd", @(type == DATA_TYPE_REAL_HRV_METRICS ? 1 : 2), @"s2f_HrvStressData", emit);
            break;
        case DATA_TYPE_REAL_O2:
        case DATA_TYPE_HISTORY_O2:
            publishMeasurements(d, @"data", @"oxygen", @(type == DATA_TYPE_REAL_O2 ? 1 : 2), @"s2f_O2Data", emit);
            break;
        case DATA_TYPE_HISTORY_TEMP:
            publishMeasurements(d, @"tempInfos", @"tempNum", @2, @"s2f_TemperatureData", emit);
            break;
        case DATA_TYPE_REAL_SPORT:
        case DATA_TYPE_HISTORY_SPORT:
            for (NSDictionary *item in d[@"sportInfos"]) emit(@"s2f_StepInfo", @{
                @"startTime":item[@"startSecs"] ?: @0, @"step":item[@"walkSteps"] ?: @0, @"distance":item[@"walkDistance"] ?: @0,
                @"calories":item[@"walkCalories"] ?: @0, @"duration":item[@"walkDuration"] ?: @0});
            break;
        case DATA_TYPE_HR_CONTROL:
            emit(@"s2f_DetectionStatus", @{@"controlState":d[@"onoff"] ?: @0, @"controlType":d[@"type"] ?: @0});
            break;
        case DATA_TYPE_FUNCTION_CONTROL:
            emit(@"s2f_FunctionControlItems", @{@"gestureItemFlag":@([d[@"gestureSupport"] boolValue]), @"hrvItemFlag":@([d[@"hrvSupport"] boolValue]),
                @"temperatureItemFlag":@([d[@"temp_supported"] boolValue]), @"notifyItemFlag":@([d[@"message_switch"] boolValue]),
                @"touchScreenItemFlag":@([d[@"touch_control_onoff"] boolValue]), @"incomingCallItemFlag":@([d[@"call_reminder_onoff"] boolValue]),
                @"leftRightHandItemFlag":@([d[@"valuable_assistant_onoff"] boolValue])});
            break;
        case DATA_TYPE_HEART_AUTO_SWITCH:
            emit(@"s2f_AutoMonitorState", @{@"autoHrOpen":@([d[@"onoff"] boolValue]), @"autoSpo2Open":@([d[@"oxOnOff"] boolValue]), @"timeInterval":d[@"time"] ?: @0});
            break;
        case DATA_TYPE_GESTURE_CONFIG:
            if (d[@"data"]) emit(@"s2f_GestureControl", @{@"controlType":d[@"data"]});
            break;
        case DATA_TYPE_PHOTOGRAPH_ONOFF:
            emit(@"s2f_TakePhoto", @{@"isOPen":d[@"takePhoto"] ?: @0});
            break;
        case DATA_TYPE_SITTING_REMIND:
        case DATA_TYPE_DRINK_ALARM: {
            NSMutableDictionary *reminder = [@{@"switchFlag":d[@"isOpen"] ?: @0, @"startHour":d[@"startHour"] ?: @0,
                @"startMin":d[@"startMin"] ?: @0, @"endHour":d[@"endHour"] ?: @0, @"endMin":d[@"endMin"] ?: @0} mutableCopy];
            if (type == DATA_TYPE_SITTING_REMIND) {
                reminder[@"repeat"] = d[@"week_repeat"] ?: @0;
                emit(@"s2f_SedentaryReminder", reminder);
            } else {
                reminder[@"interval"] = d[@"interval"] ?: @0;
                emit(@"s2f_DrinkReminder", reminder);
            }
            break;
        }
        default: break;
    }
}
