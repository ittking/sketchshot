#import <Foundation/Foundation.h>
#import <Vision/Vision.h>
#import <CoreGraphics/CoreGraphics.h>
#include <stdlib.h>
#include <string.h>

// Recognizes text and normalized top-left bounding boxes from an RGBA8 pixel buffer
// using Apple's native Vision framework. Caller must free the returned C string with `sketchshot_free_string`.
char *sketchshot_macos_ocr_rgba(const uint8_t *rgba_data, uint32_t width, uint32_t height) {
    @autoreleasepool {
        if (!rgba_data || width == 0 || height == 0) {
            return strdup("[]");
        }

        size_t bytes_per_row = (size_t)width * 4;
        size_t data_len = bytes_per_row * (size_t)height;

        CGColorSpaceRef colorSpace = CGColorSpaceCreateDeviceRGB();
        if (!colorSpace) {
            return strdup("[]");
        }

        CFDataRef cfData = CFDataCreate(kCFAllocatorDefault, rgba_data, (CFIndex)data_len);
        CGDataProviderRef provider = CGDataProviderCreateWithCFData(cfData);
        CGImageRef cgImage = CGImageCreate(
            width,
            height,
            8,
            32,
            bytes_per_row,
            colorSpace,
            kCGBitmapByteOrderDefault | kCGImageAlphaLast,
            provider,
            NULL,
            false,
            kCGRenderingIntentDefault
        );

        CGDataProviderRelease(provider);
        CFRelease(cfData);
        CGColorSpaceRelease(colorSpace);

        if (!cgImage) {
            return strdup("[]");
        }

        NSMutableArray<NSDictionary *> *results = [NSMutableArray array];

        VNRecognizeTextRequest *request = [[VNRecognizeTextRequest alloc] initWithCompletionHandler:^(VNRequest *req, NSError *err) {
            if (err || !req.results) {
                return;
            }
            for (VNRecognizedTextObservation *obs in req.results) {
                VNRecognizedText *top = [[obs topCandidates:1] firstObject];
                if (!top || top.string.length == 0) {
                    continue;
                }
                CGRect box = obs.boundingBox;
                // Vision uses bottom-left origin; convert to standard top-left normalized coordinates
                double x = box.origin.x;
                double y = 1.0 - box.origin.y - box.size.height;
                double w = box.size.width;
                double h = box.size.height;

                [results addObject:@{
                    @"text": top.string,
                    @"x": @(x),
                    @"y": @(y),
                    @"width": @(w),
                    @"height": @(h)
                }];
            }
        }];

        request.recognitionLevel = VNRequestTextRecognitionLevelAccurate;
        request.usesLanguageCorrection = YES;
        if ([request respondsToSelector:@selector(setAutomaticallyDetectsLanguage:)]) {
            [request setValue:@YES forKey:@"automaticallyDetectsLanguage"];
        } else {
            request.recognitionLanguages = @[@"zh-Hans", @"en-US", @"ja-JP", @"ko-KR"];
        }

        VNImageRequestHandler *handler = [[VNImageRequestHandler alloc] initWithCGImage:cgImage options:@{}];
        NSError *performError = nil;
        [handler performRequests:@[request] error:&performError];
        CGImageRelease(cgImage);

        NSError *jsonError = nil;
        NSData *jsonData = [NSJSONSerialization dataWithJSONObject:results options:0 error:&jsonError];
        if (jsonError || !jsonData) {
            return strdup("[]");
        }

        NSString *jsonStr = [[NSString alloc] initWithData:jsonData encoding:NSUTF8StringEncoding];
        return strdup([jsonStr UTF8String]);
    }
}

void sketchshot_free_string(char *ptr) {
    if (ptr) {
        free(ptr);
    }
}
