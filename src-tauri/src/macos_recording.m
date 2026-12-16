#import <AppKit/AppKit.h>
#import <AVFoundation/AVFoundation.h>
#import <ScreenCaptureKit/ScreenCaptureKit.h>
#import <os/log.h>

API_AVAILABLE(macos(12.3))
@interface SSRecording : NSObject <SCStreamOutput, SCStreamDelegate>
@property(nonatomic, strong) SCStream *stream;
@property(nonatomic, strong) AVAssetWriter *writer;
@property(nonatomic, strong) AVAssetWriterInput *input;
@property(nonatomic, strong) dispatch_queue_t queue;
@property(nonatomic) CMTime firstFrame;
@property(nonatomic) CMTime lastFrame;
@property(nonatomic) BOOL accepting;
@property(nonatomic) BOOL failed;
@end

@implementation SSRecording
- (void)stream:(SCStream *)stream didStopWithError:(NSError *)error {
    dispatch_async(self.queue, ^{
        if (self.accepting) self.failed = YES;
    });
}

- (void)stream:(SCStream *)stream didOutputSampleBuffer:(CMSampleBufferRef)sample
        ofType:(SCStreamOutputType)type {
    if (!self.accepting || self.failed || type != SCStreamOutputTypeScreen ||
        !CMSampleBufferDataIsReady(sample) || !CMSampleBufferGetImageBuffer(sample)) return;

    CFArrayRef attachments = CMSampleBufferGetSampleAttachmentsArray(sample, false);
    NSDictionary *info = attachments && CFArrayGetCount(attachments)
        ? (__bridge NSDictionary *)CFArrayGetValueAtIndex(attachments, 0) : nil;
    NSNumber *status = info[SCStreamFrameInfoStatus];
    if (!status || status.integerValue != SCFrameStatusComplete) return;

    CMTime now = CMSampleBufferGetPresentationTimeStamp(sample);
    if (!CMTIME_IS_NUMERIC(now)) return;
    if (!CMTIME_IS_VALID(self.firstFrame)) {
        if (![self.writer startWriting]) {
            self.failed = YES;
            return;
        }
        [self.writer startSessionAtSourceTime:now];
        self.firstFrame = now;
    }
    if (self.input.readyForMoreMediaData &&
        (!CMTIME_IS_VALID(self.lastFrame) || CMTimeCompare(now, self.lastFrame) > 0)) {
        if ([self.input appendSampleBuffer:sample]) {
            self.lastFrame = now;
        } else {
            self.failed = YES;
        }
    }
}
@end

static BOOL wait_for(dispatch_semaphore_t done) {
    return dispatch_semaphore_wait(done, dispatch_time(DISPATCH_TIME_NOW, 15 * NSEC_PER_SEC)) == 0;
}

void ss_request_screen_capture_access(void) {
    // A bare executable launched by the dev CLI can be attributed to Node by TCC.
    if (![NSBundle.mainBundle.bundleURL.pathExtension isEqualToString:@"app"] ||
        CGPreflightScreenCaptureAccess()) return;

    os_log(OS_LOG_DEFAULT, "SketchShot requesting screen capture access");
    CGRequestScreenCaptureAccess();
}

// 0 = ready, 1 = permission, 2 = OS, 3 = display, 4 = stream/writer failure
int ss_recording_check(bool requestPermission) {
    if (@available(macOS 12.3, *)) {
        if (CGPreflightScreenCaptureAccess()) return 0;
        if (requestPermission) {
            dispatch_async(dispatch_get_main_queue(), ^{
                ss_request_screen_capture_access();
            });
        }
        return 1;
    }
    return 2;
}

int ss_recording_start(const char *path, uint32_t displayID,
                       double x, double y, double width, double height,
                       uint32_t pixelWidth, uint32_t pixelHeight, void **handle) {
    @autoreleasepool {
        int check = ss_recording_check(false);
        if (check) return check;
        if (@available(macOS 12.3, *)) {
            dispatch_semaphore_t contentReady = dispatch_semaphore_create(0);
            __block SCShareableContent *content = nil;
            [SCShareableContent getShareableContentExcludingDesktopWindows:NO
                       onScreenWindowsOnly:NO
                        completionHandler:^(SCShareableContent *result, NSError *error) {
                content = result;
                dispatch_semaphore_signal(contentReady);
            }];
            if (!wait_for(contentReady) || !content) return 4;

            SCDisplay *display = nil;
            for (SCDisplay *candidate in content.displays) {
                if (candidate.displayID == displayID) {
                    display = candidate;
                    break;
                }
            }
            if (!display) return 3;

            NSMutableArray<SCRunningApplication *> *excluded = [NSMutableArray array];
            for (SCRunningApplication *app in content.applications) {
                if (app.processID == NSProcessInfo.processInfo.processIdentifier) {
                    [excluded addObject:app];
                }
            }
            if (!excluded.count) return 4;

            SCContentFilter *filter = [[SCContentFilter alloc] initWithDisplay:display
                                                        excludingApplications:excluded
                                                             exceptingWindows:@[]];
            SCStreamConfiguration *config = [SCStreamConfiguration new];
            config.sourceRect = CGRectMake(x, y, width, height);
            config.width = pixelWidth;
            config.height = pixelHeight;
            config.minimumFrameInterval = CMTimeMake(1, 30);
            config.pixelFormat = kCVPixelFormatType_32BGRA;
            config.showsCursor = YES;

            NSURL *url = [NSURL fileURLWithFileSystemRepresentation:path isDirectory:NO relativeToURL:nil];
            SSRecording *recording = [SSRecording new];
            recording.queue = dispatch_queue_create("cc.oopc.sketchshot.recording", DISPATCH_QUEUE_SERIAL);
            recording.writer = [[AVAssetWriter alloc] initWithURL:url fileType:AVFileTypeMPEG4 error:nil];
            NSDictionary *settings = @{
                AVVideoCodecKey: AVVideoCodecTypeH264,
                AVVideoWidthKey: @(pixelWidth),
                AVVideoHeightKey: @(pixelHeight),
            };
            if (![recording.writer canApplyOutputSettings:settings forMediaType:AVMediaTypeVideo]) return 4;
            recording.input = [AVAssetWriterInput assetWriterInputWithMediaType:AVMediaTypeVideo
                                                              outputSettings:settings];
            recording.input.expectsMediaDataInRealTime = YES;
            if (![recording.writer canAddInput:recording.input]) return 4;
            [recording.writer addInput:recording.input];
            recording.writer.shouldOptimizeForNetworkUse = YES;
            recording.firstFrame = kCMTimeInvalid;
            recording.lastFrame = kCMTimeInvalid;
            recording.accepting = YES;
            recording.stream = [[SCStream alloc] initWithFilter:filter configuration:config delegate:recording];
            if (![recording.stream addStreamOutput:recording type:SCStreamOutputTypeScreen
                                sampleHandlerQueue:recording.queue error:nil]) return 4;

            dispatch_semaphore_t started = dispatch_semaphore_create(0);
            __block BOOL success = NO;
            [recording.stream startCaptureWithCompletionHandler:^(NSError *error) {
                success = !error;
                dispatch_semaphore_signal(started);
            }];
            if (!wait_for(started) || !success) {
                dispatch_sync(recording.queue, ^{
                    recording.accepting = NO;
                    if (recording.writer.status == AVAssetWriterStatusWriting) {
                        [recording.writer cancelWriting];
                    }
                });
                [recording.stream removeStreamOutput:recording type:SCStreamOutputTypeScreen error:nil];
                [recording.stream stopCaptureWithCompletionHandler:nil];
                recording.stream = nil;
                return 4;
            }
            *handle = (__bridge_retained void *)recording;
            return 0;
        }
        return 2;
    }
}

bool ss_recording_failed(void *handle) {
    @autoreleasepool {
        if (@available(macOS 12.3, *)) {
            SSRecording *recording = (__bridge SSRecording *)handle;
            __block BOOL failed;
            dispatch_sync(recording.queue, ^{ failed = recording.failed; });
            return failed;
        }
        return true;
    }
}

bool ss_recording_finish(void *handle, bool save, double *duration) {
    @autoreleasepool {
        if (@available(macOS 12.3, *)) {
            SSRecording *recording = (__bridge_transfer SSRecording *)handle;
            CMTime stoppedAt = CMClockGetTime(CMClockGetHostTimeClock());
            dispatch_semaphore_t written = dispatch_semaphore_create(0);
            __block BOOL finishing = NO;
            dispatch_sync(recording.queue, ^{
                recording.accepting = NO;
                if (save && !recording.failed && CMTIME_IS_VALID(recording.lastFrame)) {
                    // ScreenCaptureKit may deliver only one frame on an idle desktop.
                    // Extend the final sample to the user’s stop time.
                    CMTime end = CMTimeMaximum(stoppedAt, CMTimeAdd(recording.lastFrame, CMTimeMake(1, 30)));
                    [recording.writer endSessionAtSourceTime:end];
                    [recording.input markAsFinished];
                    finishing = YES;
                    [recording.writer finishWritingWithCompletionHandler:^{
                        dispatch_semaphore_signal(written);
                    }];
                    *duration = CMTimeGetSeconds(CMTimeSubtract(end, recording.firstFrame));
                } else if (recording.writer.status == AVAssetWriterStatusWriting) {
                    [recording.writer cancelWriting];
                }
            });
            SCStream *stream = recording.stream;
            [stream stopCaptureWithCompletionHandler:nil];
            [stream removeStreamOutput:recording type:SCStreamOutputTypeScreen error:nil];
            recording.stream = nil;
            if (!finishing) return !save;
            if (!wait_for(written)) {
                [recording.writer cancelWriting];
                return false;
            }
            return recording.writer.status == AVAssetWriterStatusCompleted;
        }
        return false;
    }
}

@interface SSRecordingBorder : NSView
@property(nonatomic) NSRect region;
@end

@implementation SSRecordingBorder
- (void)drawRect:(NSRect)dirtyRect {
    NSBezierPath *ring = [NSBezierPath bezierPathWithRect:NSInsetRect(self.region, -2, -2)];
    [ring appendBezierPathWithRect:self.region];
    ring.windingRule = NSWindingRuleEvenOdd;
    [[NSColor colorWithSRGBRed:0.88 green:0.19 blue:0.19 alpha:1.0] setFill];
    [ring fill];
}
@end

static NSWindow *borderWindow;

// Called only on AppKit's main thread. Coordinates are in AppKit screen points.
void ss_recording_border(double sx, double sy, double sw, double sh,
                         double x, double y, double w, double h) {
    [borderWindow orderOut:nil];
    borderWindow = nil;
    if (w <= 0 || h <= 0) return;
    NSRect region = NSMakeRect(x, y, w, h);
    NSRect frame = NSIntersectionRect(NSMakeRect(sx, sy, sw, sh), NSInsetRect(region, -2, -2));
    borderWindow = [[NSWindow alloc] initWithContentRect:frame styleMask:NSWindowStyleMaskBorderless
                                                 backing:NSBackingStoreBuffered defer:NO];
    borderWindow.releasedWhenClosed = NO;
    borderWindow.opaque = NO;
    borderWindow.backgroundColor = NSColor.clearColor;
    borderWindow.hasShadow = NO;
    borderWindow.ignoresMouseEvents = YES;
    borderWindow.hidesOnDeactivate = NO;
    borderWindow.level = NSFloatingWindowLevel;
    borderWindow.collectionBehavior = NSWindowCollectionBehaviorMoveToActiveSpace |
        NSWindowCollectionBehaviorFullScreenAuxiliary | NSWindowCollectionBehaviorIgnoresCycle;
    SSRecordingBorder *view = [[SSRecordingBorder alloc] initWithFrame:NSMakeRect(0, 0, frame.size.width, frame.size.height)];
    view.region = NSOffsetRect(region, -frame.origin.x, -frame.origin.y);
    borderWindow.contentView = view;
    [borderWindow orderFrontRegardless];
}
