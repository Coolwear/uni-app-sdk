#import "../sdk/native/ios/CWEvents.h"
#include <stdio.h>
#include <stdlib.h>

static NSDictionary *point(long long time, int stage) {
    return @{@"SleepStartTime": @(time), @"SleepType": @(stage)};
}

static NSDictionary *group(NSArray *points) {
    return @{@"sleepInfos": points};
}

static NSArray *sleepEvents(NSArray *groups) {
    NSMutableArray *records = [NSMutableArray array];
    CWPublishData(DATA_TYPE_SLEEP, groups, ^(NSString *event, NSDictionary *data) {
        if ([event isEqualToString:@"s2f_SleepData"])
            [records addObjectsFromArray:data[@"resultData"]];
    });
    return records;
}

static void expect(BOOL ok, const char *scenario) {
    if (ok) return;
    fprintf(stderr, "FAIL: %s\n", scenario);
    exit(1);
}

int main(void) {
    @autoreleasepool {
        NSArray *oneNight = sleepEvents(@[
            group(@[point(600, 1), point(720, 2)]),
            group(@[point(900, 3), point(960, 4)])
        ]);
        expect(oneNight.count == 1, "one night continued across two groups");
        NSDictionary *first = oneNight[0];
        expect([first[@"totalTime"] intValue] == 6 && [first[@"deepTime"] intValue] == 3 &&
               [first[@"lightTime"] intValue] == 3, "elapsed stages cross the group boundary");

        NSArray *twoNights = sleepEvents(@[
            group(@[point(600, 1), point(720, 4), point(90000, 1), point(90120, 2), point(90240, 4)])
        ]);
        expect(twoNights.count == 2, "independent START points in one vendor report");
        expect([twoNights[0][@"endTime"] intValue] == 720 && [twoNights[0][@"totalTime"] intValue] == 2 &&
               [twoNights[1][@"startTime"] intValue] == 90000 && [twoNights[1][@"totalTime"] intValue] == 4,
               "time between nights stays outside both records");

        // Decoded stages from CEDataParser's test2 fixture: START and DEEP share the first second.
        NSArray *sameTime = sleepEvents(@[group(@[
            point(1713995400, 1), point(1713995400, 2), point(1713996000, 3),
            point(1713997320, 2), point(1713997920, 3), point(1713998280, 4)
        ])]);
        expect(sameTime.count == 1, "one session in the vendor fixture");
        NSDictionary *record = sameTime[0];
        NSArray *detail = [NSJSONSerialization JSONObjectWithData:[record[@"sleepDetail"] dataUsingEncoding:NSUTF8StringEncoding]
                                                          options:0 error:NULL];
        expect([record[@"totalTime"] intValue] == 48 && [record[@"deepTime"] intValue] == 20 &&
               [record[@"lightTime"] intValue] == 28, "same-second DEEP is retained");
        expect([detail isEqual:@[@{@"2":@10}, @{@"3":@22}, @{@"2":@10}, @{@"3":@6}]], "stage ordering and duration");
    }
    puts("Passed iOS sleep event fixtures");
    return 0;
}
