// Platform glyph provider for the explicit macOS system text renderer.
// A run owns one font and its glyph IDs until the calling Blood operation
// finishes. No user buffers or graphics contexts survive that operation.
#include <stdint.h>
#include <stdlib.h>

#ifdef __APPLE__
#include <CoreText/CoreText.h>
#include <math.h>

typedef struct {
    CTFontRef font;
    size_t count;
    CGGlyph glyphs[];
} SystemRun;

static CTFontRef open_face(const uint8_t *data, size_t len, double size,
                           const double *axes, size_t count) {
    CFDataRef bytes = CFDataCreate(NULL, data, len);
    if (!bytes) return NULL;
    CGDataProviderRef provider = CGDataProviderCreateWithCFData(bytes);
    CFRelease(bytes);
    if (!provider) return NULL;
    CGFontRef face = CGFontCreateWithDataProvider(provider);
    CGDataProviderRelease(provider);
    if (!face) return NULL;
    CTFontRef font = CTFontCreateWithGraphicsFont(face, size, NULL, NULL);
    CGFontRelease(face);
    if (!font || !count) return font;

    CFMutableDictionaryRef vars = CFDictionaryCreateMutable(NULL, 0,
        &kCFTypeDictionaryKeyCallBacks, &kCFTypeDictionaryValueCallBacks);
    for (size_t i = 0; i < count; i++) {
        CFNumberRef tag = CFNumberCreate(NULL, kCFNumberDoubleType, axes + 2*i);
        CFNumberRef value = CFNumberCreate(NULL, kCFNumberDoubleType, axes + 2*i+1);
        CFDictionarySetValue(vars, tag, value);
        CFRelease(tag);
        CFRelease(value);
    }
    CFDictionaryRef attrs = CFDictionaryCreate(NULL, (const void *[]){kCTFontVariationAttribute},
        (const void *[]){vars}, 1, &kCFTypeDictionaryKeyCallBacks, &kCFTypeDictionaryValueCallBacks);
    CTFontDescriptorRef descriptor = CTFontDescriptorCreateWithAttributes(attrs);
    CTFontRef instance = CTFontCreateCopyWithAttributes(font, size, NULL, descriptor);
    CFRelease(descriptor);
    CFRelease(attrs);
    CFRelease(vars);
    CFRelease(font);
    return instance;
}

void bediz_system_free(SystemRun *run) {
    CFRelease(run->font);
    free(run);
}

SystemRun *bediz_system_shape(const uint8_t *data, size_t len, const double *axes,
                              size_t count, const uint8_t *utf8, size_t bytes,
                              double size, uint32_t flags, double *out, size_t cap) {
    CTFontRef font = open_face(data, len, size, axes, count);
    if (!font) return NULL;
    CFStringRef s = CFStringCreateWithBytes(NULL, utf8, bytes, kCFStringEncodingUTF8, false);
    if (!s) { CFRelease(font); return NULL; }
    CFDictionaryRef attrs = CFDictionaryCreate(NULL, (const void *[]){kCTFontAttributeName},
        (const void *[]){font}, 1, &kCFTypeDictionaryKeyCallBacks, &kCFTypeDictionaryValueCallBacks);
    CFAttributedStringRef text = CFAttributedStringCreate(NULL, s, attrs);
    CFRelease(attrs);
    CFRelease(s);
    CTLineRef line = CTLineCreateWithAttributedString(text);
    CFRelease(text);
    if (!line) { CFRelease(font); return NULL; }
    CFArrayRef runs = CTLineGetGlyphRuns(line);
    CTRunRef r = CFArrayGetCount(runs) == 1 ? CFArrayGetValueAtIndex(runs, 0) : NULL;
    size_t n = r ? CTRunGetGlyphCount(r) : 0;
    SystemRun *run = NULL;
    const void *selected = r ? CFDictionaryGetValue(CTRunGetAttributes(r), kCTFontAttributeName) : NULL;
    if (n && n <= cap && selected && CFEqual(font, selected))
        run = malloc(sizeof(*run) + n * sizeof(CGGlyph));
    if (!run) { CFRelease(line); CFRelease(font); return NULL; }
    run->font = font;
    run->count = n;
    CTRunGetGlyphs(r, CFRangeMake(0,0), run->glyphs);
    out[0] = n;
    out[1] = CTLineGetTypographicBounds(line, NULL, NULL, NULL);
    out[2] = (CTRunGetStatus(r) & kCTRunStatusRightToLeft) != 0;
    CGAffineTransform skew = CGAffineTransformMake(1,0,(flags & 2) ? 0.25 : 0,1,0,0);
    for (size_t i = 0; i < n; i++) {
        CGPoint p;
        CTRunGetPositions(r, CFRangeMake(i,1), &p);
        CGRect box = CTFontGetBoundingRectsForGlyphs(font, kCTFontOrientationHorizontal,
                                                      run->glyphs+i, NULL, 1);
        if (flags & 6) {
            CGPathRef path = CTFontCreatePathForGlyph(font, run->glyphs[i], &skew);
            if (path && (flags & 4)) {
                CGPathRef rim = CGPathCreateCopyByStrokingPath(path, NULL, size/32,
                    kCGLineCapButt, kCGLineJoinMiter, 4);
                CGPathRelease(path);
                path = rim;
            }
            if (path) { box = CGPathGetBoundingBox(path); CGPathRelease(path); }
        }
        double *g = out + 3 + i*6;
        g[0] = p.x; g[1] = p.y;
        g[2] = CGRectGetMinX(box); g[3] = CGRectGetMinY(box);
        g[4] = CGRectGetMaxX(box); g[5] = CGRectGetMaxY(box);
    }
    CFRelease(line);
    return run;
}

int bediz_system_mask(SystemRun *run, const CGPoint *origins, uint32_t flags,
                      uint32_t *pixels, uint32_t w, uint32_t h) {
    CGColorSpaceRef rgb = CGColorSpaceCreateDeviceRGB();
    CGContextRef ctx = CGBitmapContextCreate(pixels, w, h, 8, w*4, rgb,
        kCGBitmapByteOrder32Host | kCGImageAlphaNoneSkipFirst);
    CGColorSpaceRelease(rgb);
    if (!ctx) return 0;
    CGContextSetAllowsFontSmoothing(ctx, true);
    CGContextSetShouldSmoothFonts(ctx, true);
    CGContextSetAllowsFontSubpixelQuantization(ctx, false);
    CGContextSetShouldSubpixelQuantizeFonts(ctx, false);
    CGContextSetAllowsFontSubpixelPositioning(ctx, true);
    CGContextSetShouldSubpixelPositionFonts(ctx, true);
    CGContextSetShouldAntialias(ctx, true);
    CGContextSetGrayFillColor(ctx, 0, 1);
    if (flags & 2) CGContextSetTextMatrix(ctx, CGAffineTransformMake(1,0,0.25,1,0,0));
    CTFontDrawGlyphs(run->font, run->glyphs, origins, run->count, ctx);
    CGContextRelease(ctx);
    return 1;
}
#else
void *bediz_system_shape(const uint8_t *data, size_t len, const double *axes,
                         size_t count, const uint8_t *utf8, size_t bytes,
                         double size, uint32_t flags, double *out, size_t cap) { return NULL; }
void bediz_system_free(void *run) {}
int bediz_system_mask(void *run, const double *origins, uint32_t flags,
                      uint32_t *pixels, uint32_t w, uint32_t h) { return 0; }
#endif
