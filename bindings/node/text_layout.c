// The platform shaper supplies glyph IDs and origins for a single face.
// Blood owns the font, outlines and rasterization. All buffers are synchronous.
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

#ifdef __APPLE__
#include <CoreText/CoreText.h>

extern CTFontRef bediz_open_face(const uint8_t *, size_t, double, const double *, size_t);

static CTLineRef line_for(CFStringRef s, CTFontRef font, int rtl) {
    CTWritingDirection direction = rtl ? kCTWritingDirectionRightToLeft : kCTWritingDirectionLeftToRight;
    CTParagraphStyleSetting setting = {
        kCTParagraphStyleSpecifierBaseWritingDirection, sizeof(direction), &direction
    };
    CTParagraphStyleRef style = CTParagraphStyleCreate(&setting, 1);
    if (!style) return NULL;
    CFDictionaryRef attrs = CFDictionaryCreate(NULL,
        (const void *[]){kCTParagraphStyleAttributeName, kCTFontAttributeName},
        (const void *[]){style, font}, font ? 2 : 1,
        &kCFTypeDictionaryKeyCallBacks, &kCFTypeDictionaryValueCallBacks);
    CFRelease(style);
    if (!attrs) return NULL;
    CFAttributedStringRef text = CFAttributedStringCreate(NULL, s, attrs);
    CFRelease(attrs);
    if (!text) return NULL;
    CTLineRef line = CTLineCreateWithAttributedString(text);
    CFRelease(text);
    return line;
}

int bediz_bidi_order(const uint32_t *chars, size_t n, int rtl, int32_t *order) {
    CFStringRef s = CFStringCreateWithBytes(NULL, (const UInt8 *)chars, n * 4,
                                            kCFStringEncodingUTF32LE, false);
    if (!s) return 0;
    CTLineRef line = line_for(s, NULL, rtl);
    CFRelease(s);
    if (!line) return 0;
    // CoreText indices address UTF-16 units. The caller segments by code point.
    int32_t *indices = malloc((n * 2 + 1) * sizeof(int32_t));
    if (!indices) { CFRelease(line); return 0; }
    size_t units = 0;
    for (size_t i = 0; i < n; i++) {
        indices[units++] = i;
        if (chars[i] > 0xffff) indices[units++] = i;
    }
    indices[units] = n;
    CFArrayRef runs = CTLineGetGlyphRuns(line);
    size_t pen = 0;
    for (CFIndex i = 0; i < CFArrayGetCount(runs); i++) {
        CTRunRef run = CFArrayGetValueAtIndex(runs, i);
        CFRange range = CTRunGetStringRange(run);
        if (range.location < 0 || range.length < 0 || range.location + range.length > units) break;
        int32_t first = indices[range.location];
        int32_t end = indices[range.location + range.length];
        int reverse = CTRunGetStatus(run) & kCTRunStatusRightToLeft;
        for (int32_t j = first; j < end; j++)
            order[j] = pen + (reverse ? end - j - 1 : j - first);
        pen += end - first;
    }
    free(indices);
    CFRelease(line);
    return pen == n;
}

size_t bediz_platform_layout(const uint8_t *data, size_t len, const uint8_t *text,
                             size_t bytes, double size, int flags, double *out, size_t cap) {
    CTFontRef font = bediz_open_face(data, len, size, NULL, 0);
    if (!font) return 0;
    CFStringRef s = CFStringCreateWithBytes(NULL, text, bytes, kCFStringEncodingUTF8, false);
    if (!s) { CFRelease(font); return 0; }
    CTLineRef line = line_for(s, font, flags & 1);
    if (!line) { CFRelease(s); CFRelease(font); return 0; }
    CFArrayRef runs = CTLineGetGlyphRuns(line);
    size_t count = 0;
    out[0] = CTLineGetTypographicBounds(line, NULL, NULL, NULL);
    // A single word can span several runs, notably when marks are positioned.
    for (CFIndex i = 0; i < CFArrayGetCount(runs); i++) {
        CTRunRef run = CFArrayGetValueAtIndex(runs, i);
        size_t n = CTRunGetGlyphCount(run);
        CTFontRef actual = CFDictionaryGetValue(CTRunGetAttributes(run), kCTFontAttributeName);
        if (!actual || !CFEqual(actual, font) || n > cap - count) {
            count = 0;
            break;
        }
        for (size_t j = 0; j < n; j++) {
            CGGlyph glyph;
            CGPoint p;
            CTRunGetGlyphs(run, CFRangeMake(j, 1), &glyph);
            CTRunGetPositions(run, CFRangeMake(j, 1), &p);
            double *g = out + 1 + 4 * count++;
            g[0] = glyph; g[1] = p.x; g[2] = -p.y;
            if (flags & 2) {
                CFIndex index;
                CTRunGetStringIndices(run, CFRangeMake(j, 1), &index);
                if (index >= 0 && index < CFStringGetLength(s))
                    g[3] = CFStringGetRangeOfComposedCharactersAtIndex(s, index).location;
            }
        }
    }
    CFRelease(line);
    CFRelease(s);
    CFRelease(font);
    return count;
}

// Ask CoreText for a single color glyph, including ligatures such as
// emoji joined with U+200D. Never substitute a monochrome fallback here.
size_t bediz_emoji(const uint8_t *data, size_t len, const uint8_t *utf8, size_t bytes,
                   uint32_t side, uint8_t *dst, size_t cap) {
    if (!side || side > 512 || cap < 4 * side * side) return 0;
    CFStringRef s = CFStringCreateWithBytes(NULL, utf8, bytes, kCFStringEncodingUTF8, false);
    if (!s) return 0;
    CTFontRef font = CTFontCreateWithName(CFSTR("AppleColorEmoji"), side, NULL);
    CTLineRef line = font ? line_for(s, font, 0) : NULL;
    CFRelease(s);
    if (font) CFRelease(font);
    if (!line) return 0;
    size_t length = 0;
    CFArrayRef runs = CTLineGetGlyphRuns(line);
    if (CFArrayGetCount(runs) == 1) {
        CTRunRef run = CFArrayGetValueAtIndex(runs, 0);
        CTFontRef face = CFDictionaryGetValue(CTRunGetAttributes(run), kCTFontAttributeName);
        if (face && (CTFontGetSymbolicTraits(face) & kCTFontTraitColorGlyphs) &&
            CTRunGetGlyphCount(run) == 1) {
            CGGlyph glyph;
            CTRunGetGlyphs(run, CFRangeMake(0, 1), &glyph);
            CGRect box = CTFontGetBoundingRectsForGlyphs(face, kCTFontOrientationHorizontal, &glyph, NULL, 1);
            if (glyph && box.size.width > 0 && box.size.height > 0) {
                CGColorSpaceRef rgb = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
                CGContextRef c = CGBitmapContextCreate(dst, side, side, 8, side*4, rgb, kCGImageAlphaPremultipliedLast);
                CGColorSpaceRelease(rgb);
                if (c) {
                    CGContextScaleCTM(c, side / box.size.width, side / box.size.height);
                    CGPoint origin = CGPointMake(-box.origin.x, -box.origin.y);
                    CTFontDrawGlyphs(face, &glyph, &origin, 1, c);
                    CGContextRelease(c);
                    length = 4 * side * side;
                    for (size_t i = 0; i < length; i += 4) {
                        unsigned alpha = dst[i + 3];
                        if (alpha && alpha < 255)
                            for (int j = 0; j < 3; ++j)
                                dst[i+j] = (dst[i+j]*255u + alpha/2) / alpha;
                    }
                }
            }
        }
    }
    CFRelease(line);
    return length;
}
#else
// Optional services. Load only their public C ABIs, so machines without
// either service can still use the built-in OpenType engine.
static void load_services(void);
#ifdef _WIN32
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
static INIT_ONCE init = INIT_ONCE_STATIC_INIT;
static BOOL CALLBACK init_services(PINIT_ONCE once, PVOID param, PVOID *context) {
    load_services();
    return TRUE;
}
static void ensure_services(void) { InitOnceExecuteOnce(&init, init_services, NULL, NULL); }
// Never search a caller-controlled working directory for optional DLLs.
#define LIBRARY(name) LoadLibraryExA(name ".dll", NULL, LOAD_LIBRARY_SEARCH_APPLICATION_DIR | LOAD_LIBRARY_SEARCH_SYSTEM32)
#define SYMBOL(lib, name) ((void *)GetProcAddress(lib, name))
#else
#include <dlfcn.h>
#include <pthread.h>
static pthread_once_t init = PTHREAD_ONCE_INIT;
static void ensure_services(void) { pthread_once(&init, load_services); }
#define LIBRARY(name) dlopen("lib" name ".so.0", RTLD_LOCAL | RTLD_LAZY)
#define SYMBOL(lib, name) dlsym(lib, name)
#endif

typedef struct { uint32_t glyph, mask, cluster, reserved[2]; } GlyphInfo;
typedef struct { int32_t dx, dy, x, y, reserved; } GlyphPosition;
static uint32_t (*bidi_type)(uint32_t);
static int8_t (*bidi_map)(const uint32_t *, int32_t, uint32_t *, uint32_t *,
                          int32_t *, int32_t *, int8_t *);
static struct {
    void *(*blob_create)(const char *, unsigned, int, void *, void (*)(void *));
    void (*blob_destroy)(void *);
    void *(*ot_color_glyph_reference_png)(void *, uint32_t);
    const char *(*blob_get_data)(void *, unsigned *);
    void *(*face_create)(void *, unsigned);
    void (*face_destroy)(void *);
    unsigned (*face_get_upem)(void *);
    void *(*font_create)(void *);
    void (*font_destroy)(void *);
    void (*ot_font_set_funcs)(void *);
    void *(*buffer_create)(void);
    void (*buffer_destroy)(void *);
    void (*buffer_add_utf8)(void *, const char *, int, unsigned, int);
    void (*buffer_guess_segment_properties)(void *);
    void (*shape)(void *, void *, const void *, unsigned);
    const GlyphInfo *(*buffer_get_glyph_infos)(void *, unsigned *);
    const GlyphPosition *(*buffer_get_glyph_positions)(void *, unsigned *);
} hb;
static int ready;
static void load_services(void) {
    void *bidi = LIBRARY("fribidi");
    if (bidi) {
        bidi_type = SYMBOL(bidi, "fribidi_get_bidi_type");
        bidi_map = SYMBOL(bidi, "fribidi_log2vis");
    }
    void *lib = LIBRARY("harfbuzz");
    if (!lib) return;
#define LOAD(name) if (!(hb.name = SYMBOL(lib, "hb_" #name))) return
    LOAD(blob_create); LOAD(blob_destroy);
    LOAD(face_create); LOAD(face_destroy); LOAD(face_get_upem);
    LOAD(font_create); LOAD(font_destroy); LOAD(ot_font_set_funcs);
    LOAD(buffer_create); LOAD(buffer_destroy);
    LOAD(buffer_add_utf8); LOAD(buffer_guess_segment_properties);
    LOAD(shape); LOAD(buffer_get_glyph_infos); LOAD(buffer_get_glyph_positions);
#undef LOAD
    hb.ot_color_glyph_reference_png = SYMBOL(lib, "hb_ot_color_glyph_reference_png");
    hb.blob_get_data = SYMBOL(lib, "hb_blob_get_data");
    ready = 1;
}

int bediz_bidi_order(const uint32_t *chars, size_t n, int rtl, int32_t *order) {
    ensure_services();
    if (!bidi_type || !bidi_map) return 0;
    uint32_t base = bidi_type(rtl ? 0x05d0 : 'a');
    return bidi_map(chars, n, &base, NULL, order, NULL, NULL) != 0;
}

size_t bediz_platform_layout(const uint8_t *data, size_t len, const uint8_t *text,
                             size_t bytes, double size, int flags, double *out, size_t cap) {
    ensure_services();
    if (!ready || len > UINT32_MAX || bytes > INT32_MAX) return 0;
    // HB_MEMORY_MODE_READONLY. The caller's bytes outlive this entire call.
    void *blob = hb.blob_create((const char *)data, len, 1, NULL, NULL);
    void *face = hb.face_create(blob, 0);
    void *font = hb.font_create(face);
    void *buf = hb.buffer_create();
    hb.ot_font_set_funcs(font);
    hb.buffer_add_utf8(buf, (const char *)text, bytes, 0, bytes);
    hb.buffer_guess_segment_properties(buf);
    hb.shape(font, buf, NULL, 0);
    unsigned count, positions;
    unsigned units = hb.face_get_upem(face);
    const GlyphInfo *info = hb.buffer_get_glyph_infos(buf, &count);
    const GlyphPosition *pos = hb.buffer_get_glyph_positions(buf, &positions);
    if (!units || count > cap || count != positions || !info || !pos) count = 0;
    double x = 0, scale = units ? size / units : 0;
    for (unsigned i = 0; i < count; i++) {
        double *g = out + 1 + 4 * i;
        g[0] = info[i].glyph;
        g[1] = (x + pos[i].x) * scale;
        g[2] = -pos[i].y * scale;
        g[3] = info[i].cluster;
        x += pos[i].dx;
    }
    out[0] = x * scale;
    hb.buffer_destroy(buf);
    hb.font_destroy(font);
    hb.face_destroy(face);
    hb.blob_destroy(blob);
    return count;
}

// Return the font's embedded PNG. Bediz decodes and resamples the strike.
size_t bediz_emoji(const uint8_t *data, size_t len, const uint8_t *utf8, size_t bytes,
                   uint32_t side, uint8_t *dst, size_t cap) {
    double out[5];
    if (bediz_platform_layout(data, len, utf8, bytes, 1, 0, out, 1) != 1 ||
        !out[1] || !hb.ot_color_glyph_reference_png || !hb.blob_get_data) return 0;
    void *blob = hb.blob_create((const char *)data, len, 1, NULL, NULL);
    void *face = hb.face_create(blob, 0);
    void *font = hb.font_create(face);
    void *png = hb.ot_color_glyph_reference_png(font, (uint32_t)out[1]);
    unsigned length = 0;
    const char *image = hb.blob_get_data(png, &length);
    if (image && length <= cap) memcpy(dst, image, length);
    else length = 0;
    hb.blob_destroy(png);
    hb.font_destroy(font);
    hb.face_destroy(face);
    hb.blob_destroy(blob);
    return length;
}
#endif
