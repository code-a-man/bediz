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
    // CoreText places trailing RTL spaces at negative x, but includes them
    // in the line width. Anchor glyphs at the left edge of that full width.
    double offset = (flags & 1) ? CTLineGetTrailingWhitespaceWidth(line) : 0.0;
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
            g[0] = glyph; g[1] = p.x + offset; g[2] = -p.y;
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

// The system collection is immutable. Share a read-only mapping across
// the glyphs in one request, faulting in only their tables and PNGs.
#include <dispatch/dispatch.h>
#include <sys/mman.h>
#include <sys/stat.h>
#include <fcntl.h>
#include <unistd.h>

static const uint8_t *bediz_system_emoji_map(size_t *len) {
    int fd = open("/System/Library/Fonts/Apple Color Emoji.ttc", O_RDONLY | O_CLOEXEC);
    if (fd < 0) return 0;
    struct stat st;
    void *file = MAP_FAILED;
    if (!fstat(fd, &st) && st.st_size >= 32 && st.st_size <= UINT32_MAX) {
        file = mmap(NULL, st.st_size, PROT_READ, MAP_PRIVATE, fd, 0);
        if (file != MAP_FAILED) *len = st.st_size;
    }
    close(fd);
    return file == MAP_FAILED ? NULL : file;
}

extern uint32_t bediz_system_apple_glyph(const uint8_t *, size_t, uint32_t, uint8_t *, size_t, const uint8_t *, size_t);

typedef struct {
    const uint8_t *text;
    const uint32_t *ends;
    uint8_t *dst;
    uint32_t side;
    const uint8_t *file;
    size_t length;
    uint32_t count;
    uint8_t ok[16];
} EmojiBatch;

// Pair the caller with at most one worker. Starting a task per glyph
// makes all of them contend for the first CoreGraphics image setup.
static void draw_glyphs(void *ctx, size_t lane) {
    EmojiBatch *b = ctx;
    size_t size = b->side * b->side * 4;
    for (size_t i = lane; i < b->count; i += 2) {
        size_t start = i ? b->ends[i - 1] : 0;
        b->ok[i] = bediz_system_apple_glyph(b->text + start, b->ends[i] - start, b->side,
                                            b->dst + i * size, size, b->file ? b->file : b->text, b->length);
    }
}

int bediz_system_emoji_batch(const uint8_t *text, const uint32_t *ends,
                             uint32_t count, uint32_t side, uint8_t *dst) {
    EmojiBatch batch = { .text = text, .ends = ends, .dst = dst, .side = side, .count = count };
    if (!count || count > sizeof(batch.ok)) return 0;
    batch.file = bediz_system_emoji_map(&batch.length);
    if (count == 1) draw_glyphs(&batch, 0);
    else dispatch_apply_f(2, DISPATCH_APPLY_AUTO, &batch, draw_glyphs);
    if (batch.file) munmap((void *)batch.file, batch.length);
    for (uint32_t i = 0; i < count; ++i) if (!batch.ok[i]) return 0;
    return 1;
}

int bediz_system_draw_strike(const uint8_t *rgba, uint32_t pixels, uint8_t *dst, uint32_t side) {
    CGDataProviderRef source = CGDataProviderCreateWithData(NULL, rgba, pixels*pixels*4, NULL);
    if (!source) return 0;
    CGColorSpaceRef rgb = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
    CGImageRef image = rgb ? CGImageCreate(pixels,pixels,8,32,pixels*4,rgb,kCGImageAlphaPremultipliedLast,
        source,NULL,true,kCGRenderingIntentDefault) : NULL;
    CGDataProviderRelease(source);
    if (!image) { if (rgb) CGColorSpaceRelease(rgb); return 0; }
    CGContextRef c = CGBitmapContextCreate(dst, side, side, 8, side*4, rgb, kCGImageAlphaPremultipliedLast);
    CGColorSpaceRelease(rgb);
    if (c) {
        CGContextDrawImage(c, CGRectMake(0,0,side,side), image);
        CGContextRelease(c);
    }
    CGImageRelease(image);
    return c != NULL;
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
                }
            }
        }
    }
    CFRelease(line);
    return length;
}
#else
// Linux links a private HarfBuzz. FriBidi and the Windows shaper remain
// optional services, loaded only when the corresponding operation needs them.
static void load_bidi(void);
#ifndef BEDIZ_BUNDLED_HARFBUZZ
static void load_shaper(void);
#endif
#ifdef _WIN32
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
static INIT_ONCE bidi_once = INIT_ONCE_STATIC_INIT, shaper_once = INIT_ONCE_STATIC_INIT;
static BOOL CALLBACK init_service(PINIT_ONCE once, PVOID param, PVOID *context) {
    if (once == &bidi_once) load_bidi();
    else load_shaper();
    return TRUE;
}
static void ensure_bidi(void) { InitOnceExecuteOnce(&bidi_once, init_service, NULL, NULL); }
static void ensure_shaper(void) { InitOnceExecuteOnce(&shaper_once, init_service, NULL, NULL); }
// Never search a caller-controlled working directory for optional DLLs.
#define LIBRARY(name) LoadLibraryExA(name ".dll", NULL, LOAD_LIBRARY_SEARCH_APPLICATION_DIR | LOAD_LIBRARY_SEARCH_SYSTEM32)
#define SYMBOL(lib, name) ((void *)GetProcAddress(lib, name))
#else
#include <dlfcn.h>
#include <pthread.h>
static pthread_once_t bidi_once = PTHREAD_ONCE_INIT;
static void ensure_bidi(void) { pthread_once(&bidi_once, load_bidi); }
#ifndef BEDIZ_BUNDLED_HARFBUZZ
static pthread_once_t shaper_once = PTHREAD_ONCE_INIT;
static void ensure_shaper(void) { pthread_once(&shaper_once, load_shaper); }
#endif
#define LIBRARY(name) dlopen("lib" name ".so.0", RTLD_LOCAL | RTLD_LAZY)
#define SYMBOL(lib, name) dlsym(lib, name)
#endif

static uint32_t (*bidi_type)(uint32_t);
static int8_t (*bidi_map)(const uint32_t *, int32_t, uint32_t *, uint32_t *,
                          int32_t *, int32_t *, int8_t *);
// Single-direction runs only need HarfBuzz. Resolve the optional bidi
// library independently on the first mixed-direction paragraph.
static void load_bidi(void) {
    void *bidi = LIBRARY("fribidi");
    if (bidi) {
        bidi_type = SYMBOL(bidi, "fribidi_get_bidi_type");
        bidi_map = SYMBOL(bidi, "fribidi_log2vis");
    }
}

int bediz_bidi_order(const uint32_t *chars, size_t n, int rtl, int32_t *order) {
    ensure_bidi();
    if (!bidi_type || !bidi_map) return 0;
    uint32_t base = bidi_type(rtl ? 0x05d0 : 'a');
    return bidi_map(chars, n, &base, NULL, order, NULL, NULL) != 0;
}

#ifdef BEDIZ_BUNDLED_HARFBUZZ
#include <hb.h>
#include <hb-ot.h>
typedef hb_glyph_info_t GlyphInfo;
typedef hb_glyph_position_t GlyphPosition;
#define HB(name) hb_##name
#else
#define HB(name) hb.name
typedef struct { uint32_t codepoint, mask, cluster, reserved[2]; } GlyphInfo;
typedef struct { int32_t x_advance, y_advance, x_offset, y_offset, reserved; } GlyphPosition;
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
    void (*font_make_immutable)(void *);
    void (*ot_font_set_funcs)(void *);
    void *(*buffer_create)(void);
    void (*buffer_destroy)(void *);
    void (*buffer_reset)(void *);
    void (*buffer_add_utf8)(void *, const char *, int, unsigned, int);
    void (*buffer_guess_segment_properties)(void *);
    void (*shape)(void *, void *, const void *, unsigned);
    const GlyphInfo *(*buffer_get_glyph_infos)(void *, unsigned *);
    const GlyphPosition *(*buffer_get_glyph_positions)(void *, unsigned *);
} hb;
static int ready;
static void load_shaper(void) {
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
#ifdef __linux__
    hb.font_make_immutable = SYMBOL(lib, "hb_font_make_immutable");
    hb.buffer_reset = SYMBOL(lib, "hb_buffer_reset");
#endif
    ready = 1;
}
#endif

static size_t shape_run(const uint8_t *data, size_t len, const uint8_t *text, size_t bytes,
                        double size, double *out, size_t cap, void **strike) {
    if (len > UINT32_MAX || bytes > INT32_MAX) return 0;
#ifndef BEDIZ_BUNDLED_HARFBUZZ
    ensure_shaper();
    if (!ready || (strike && (!hb.ot_color_glyph_reference_png || !hb.blob_get_data))) return 0;
#endif
    // HB_MEMORY_MODE_READONLY. The caller's bytes outlive this entire call.
    void *blob = HB(blob_create)((const char *)data, len, 1, NULL, NULL);
    void *face = HB(face_create)(blob, 0);
    void *font = HB(font_create)(face);
    void *buf = HB(buffer_create)();
    HB(ot_font_set_funcs)(font);
    HB(buffer_add_utf8)(buf, (const char *)text, bytes, 0, bytes);
    HB(buffer_guess_segment_properties)(buf);
    HB(shape)(font, buf, NULL, 0);
    unsigned count, positions;
    unsigned units = HB(face_get_upem)(face);
    const GlyphInfo *info = HB(buffer_get_glyph_infos)(buf, &count);
    const GlyphPosition *pos = HB(buffer_get_glyph_positions)(buf, &positions);
    if (!units || count > cap || count != positions || !info || !pos) count = 0;
    double x = 0, scale = units ? size / units : 0;
    for (unsigned i = 0; i < count; i++) {
        double *g = out + 1 + 4 * i;
        g[0] = info[i].codepoint;
        g[1] = (x + pos[i].x_offset) * scale;
        g[2] = -pos[i].y_offset * scale;
        g[3] = info[i].cluster;
        x += pos[i].x_advance;
    }
    out[0] = x * scale;
    // Keep the referenced PNG alive through the synchronous copy. Reuse
    // the shaping font instead of opening the same face again per cluster.
    if (strike && count == 1 && info[0].codepoint)
        *strike = HB(ot_color_glyph_reference_png)(font, info[0].codepoint);
    HB(buffer_destroy)(buf);
    HB(font_destroy)(font);
    HB(face_destroy)(face);
    HB(blob_destroy)(blob);
    return count;
}

size_t bediz_platform_layout(const uint8_t *data, size_t len, const uint8_t *text,
                             size_t bytes, double size, int flags, double *out, size_t cap) {
    return shape_run(data, len, text, bytes, size, out, cap, NULL);
}

#ifdef __linux__
extern uint32_t bediz_system_decode_strike(const uint8_t *, size_t, uint8_t *, size_t, uint32_t, uint32_t);

typedef struct {
    void *font;
    const uint8_t *text;
    const uint32_t *ends;
    uint8_t *dst;
    uint32_t w, h, start, end;
    int complete;
} CbdtRange;

// The font is immutable. Each range owns its shaping buffer and writes
// only its own pixels. Neither worker needs a Node handle.
static void *decode_range(void *context) {
    CbdtRange *r = context;
    void *buffer = HB(buffer_create)();
    size_t stride = (size_t)r->w * r->h * 4;
    uint32_t i = r->start;
    for (; i < r->end; i++) {
        uint32_t start = i ? r->ends[i - 1] : 0;
        int length = r->ends[i] - start;
        HB(buffer_reset)(buffer);
        HB(buffer_add_utf8)(buffer, (const char *)r->text + start, length, 0, length);
        HB(buffer_guess_segment_properties)(buffer);
        HB(shape)(r->font, buffer, NULL, 0);
        unsigned count;
        const GlyphInfo *info = HB(buffer_get_glyph_infos)(buffer, &count);
        if (count != 1 || !info || !info->codepoint) break;
        void *blob = HB(ot_color_glyph_reference_png)(r->font, info->codepoint);
        unsigned size;
        const uint8_t *png = (const uint8_t *)HB(blob_get_data)(blob, &size);
        int ok = png && bediz_system_decode_strike(png, size, r->dst + stride*i, stride, r->w, r->h);
        HB(blob_destroy)(blob);
        if (!ok) break;
    }
    HB(buffer_destroy)(buffer);
    r->complete = i == r->end;
    return NULL;
}

int bediz_system_cbdt_batch(const uint8_t *data, size_t len, const uint8_t *text, const uint32_t *ends,
                            uint32_t count, uint32_t w, uint32_t h, uint8_t *dst) {
#ifndef BEDIZ_BUNDLED_HARFBUZZ
    ensure_shaper();
    if (!ready || !hb.ot_color_glyph_reference_png || !hb.blob_get_data ||
        !hb.font_make_immutable || !hb.buffer_reset) return 0;
#endif
    void *blob = HB(blob_create)((const char *)data, len, 1, NULL, NULL);
    void *face = HB(face_create)(blob, 0);
    void *font = HB(font_create)(face);
    HB(ot_font_set_funcs)(font);
    HB(font_make_immutable)(font);
    CbdtRange a = {font, text, ends, dst, w, h, 0, count, 0};
    CbdtRange b = a;
    b.start = count / 2;
    pthread_t worker;
    int parallel = count >= 4 && pthread_create(&worker, NULL, decode_range, &b) == 0;
    if (parallel) a.end = b.start;
    decode_range(&a);
    if (parallel) pthread_join(worker, NULL);
    HB(font_destroy)(font);
    HB(face_destroy)(face);
    HB(blob_destroy)(blob);
    return a.complete && (!parallel || b.complete);
}
#endif

// Return the font's embedded PNG. Bediz decodes and resamples the strike.
size_t bediz_emoji(const uint8_t *data, size_t len, const uint8_t *utf8, size_t bytes,
                   uint32_t side, uint8_t *dst, size_t cap) {
    double out[5];
    void *png = NULL;
    shape_run(data, len, utf8, bytes, 1, out, 1, &png);
    if (!png) return 0;
    unsigned length = 0;
    const char *image = HB(blob_get_data)(png, &length);
    // Report the required length to let the caller retry a large strike.
    if (!image) length = 0;
    else if (length <= cap) memcpy(dst, image, length);
    HB(blob_destroy)(png);
    return length;
}
#endif
