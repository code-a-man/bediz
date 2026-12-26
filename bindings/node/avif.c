// Keep libavif structs on the C side of the Blood interface.
#include <avif/avif.h>
#include <string.h>

#define MAX_PIXELS 32000000u
#define MAX_BYTES (128u * 1024u * 1024u)

extern uint32_t bediz_cicp(uint8_t *, size_t, uint32_t, uint32_t);
extern uint32_t bediz_icc(const uint8_t *, size_t, uint32_t);
typedef struct {
    uint32_t w, h, sy, su, sv, sa, depth, sub_x, sub_y, full, matrix, primaries;
} YuvInfo;

extern uint32_t bediz_yuv(uint8_t *, size_t, const uint8_t *, size_t,
    const uint8_t *, size_t, const uint8_t *, size_t, const uint8_t *, size_t, const YuvInfo *);
extern uint32_t bediz_rgba_to_yuv(const uint8_t *, size_t, uint8_t *, size_t,
    uint8_t *, size_t, uint8_t *, size_t, uint8_t *, size_t, uint32_t, uint32_t);

static avifResult avif_planes(avifImage *image, const uint8_t *rgba, uint32_t chroma) {
    avifResult r = avifImageAllocatePlanes(image, AVIF_PLANES_ALL);
    if (r != AVIF_RESULT_OK) return r;
    const uint32_t w = image->width, h = image->height;
    const uint32_t cw = chroma == 0 ? w : (w+1)/2;
    const size_t n = (size_t)w*h;
    const size_t uv = chroma == 3 ? 0 : (size_t)cw*(chroma == 2 ? (h+1)/2 : h);
    if (image->yuvRowBytes[0] != w || image->alphaRowBytes != w ||
        (uv && (image->yuvRowBytes[1] != cw || image->yuvRowBytes[2] != cw))) {
        return AVIF_RESULT_INVALID_ARGUMENT;
    }
    const uint32_t layout = image->matrixCoefficients == AVIF_MATRIX_COEFFICIENTS_IDENTITY ? 4 : chroma;
    return bediz_rgba_to_yuv(rgba,n*4,image->yuvPlanes[0],n,image->yuvPlanes[1],uv,
        image->yuvPlanes[2],uv,image->alphaPlane,n,w,layout) ? AVIF_RESULT_OK : AVIF_RESULT_INVALID_ARGUMENT;
}

void *bediz_avif_encode(const uint8_t *rgba, uint32_t w, uint32_t h,
    uint32_t quality, uint32_t alpha_quality, uint32_t speed, uint32_t threads,
    uint32_t chroma, uint32_t p3, size_t *size) {
    static const avifPixelFormat formats[] = {AVIF_PIXEL_FORMAT_YUV444,
        AVIF_PIXEL_FORMAT_YUV422, AVIF_PIXEL_FORMAT_YUV420, AVIF_PIXEL_FORMAT_YUV400};
    if (!w || !h || (uint64_t)w*h > MAX_PIXELS || chroma > 3) return NULL;
    avifImage *image = avifImageCreate(w, h, 8, formats[chroma]);
    if (!image) return NULL;
    avifEncoder *encoder = avifEncoderCreate();
    avifRWData output = AVIF_DATA_EMPTY;
    void *result = NULL;
    if (!encoder) goto done;
    image->colorPrimaries = p3 ? AVIF_COLOR_PRIMARIES_SMPTE432 : AVIF_COLOR_PRIMARIES_BT709;
    image->transferCharacteristics = AVIF_TRANSFER_CHARACTERISTICS_SRGB;
    image->matrixCoefficients = quality == 100 && !chroma
        ? AVIF_MATRIX_COEFFICIENTS_IDENTITY : AVIF_MATRIX_COEFFICIENTS_BT601;
    image->yuvRange = AVIF_RANGE_FULL;
    if (avif_planes(image, rgba, chroma) != AVIF_RESULT_OK) goto done;
    encoder->quality = (int)quality;
    encoder->qualityAlpha = (int)alpha_quality;
    encoder->speed = (int)speed;
    encoder->maxThreads = (int)threads;
    if (avifEncoderWrite(encoder, image, &output) != AVIF_RESULT_OK) goto done;
    if (!output.size || output.size > MAX_BYTES) goto done;
    result = output.data;
    *size = output.size;
    output.data = NULL;
done:
    if (output.data) avifRWDataFree(&output);
    if (encoder) avifEncoderDestroy(encoder);
    avifImageDestroy(image);
    return result;
}

static int decode_rgba(const avifImage *im, uint8_t *rgba) {
    uint32_t w = im->width, h = im->height;
    if (!im->alphaPremultiplied) {
        const uint32_t *s = im->yuvRowBytes;
        YuvInfo info = {w, h, s[0], s[1], s[2], im->alphaRowBytes, im->depth,
            im->yuvFormat != AVIF_PIXEL_FORMAT_YUV444, im->yuvFormat == AVIF_PIXEL_FORMAT_YUV420,
            im->yuvRange == AVIF_RANGE_FULL, im->matrixCoefficients, im->colorPrimaries};
        size_t ch = im->yuvFormat == AVIF_PIXEL_FORMAT_YUV400 ? 0 : (info.sub_y ? (h+1)/2 : h);
        uint32_t result = bediz_yuv(rgba, (size_t)w*h*4, im->yuvPlanes[0], (size_t)s[0]*h,
            im->yuvPlanes[1], s[1]*ch, im->yuvPlanes[2], s[2]*ch,
            im->alphaPlane, im->alphaPlane ? (size_t)info.sa*h : 0, &info);
        if (result != 2) return result == 1;
    }
    avifRGBImage rgb;
    avifRGBImageSetDefaults(&rgb, im);
    rgb.depth = 8;
    rgb.pixels = rgba;
    rgb.rowBytes = 4*w;
    rgb.chromaUpsampling = AVIF_CHROMA_UPSAMPLING_BEST_QUALITY;
    return avifImageYUVToRGB(im, &rgb) == AVIF_RESULT_OK;
}

void *bediz_avif_decode(const uint8_t *data, size_t len, uint32_t *w, uint32_t *h, uint32_t *flags) {
    avifDecoder *decoder = avifDecoderCreate();
    if (!decoder) return NULL;
    uint8_t *pixels = NULL;
    decoder->ignoreExif = decoder->ignoreXMP = AVIF_TRUE;
    decoder->imageSizeLimit = MAX_PIXELS;
    decoder->maxThreads = 1;
    if (avifDecoderSetIOMemory(decoder, data, len) != AVIF_RESULT_OK ||
        avifDecoderParse(decoder) != AVIF_RESULT_OK || !decoder->image ||
        (uint64_t)decoder->image->width*decoder->image->height > MAX_PIXELS ||
        avifDecoderNextImage(decoder) != AVIF_RESULT_OK) goto done;
    const avifImage *im = decoder->image;
    const uint64_t n = (uint64_t)im->width*im->height;
    if (!n || n > MAX_PIXELS) goto done;
    uint32_t profile = 0;
    if (im->icc.size) {
        uint32_t icc = bediz_icc(im->icc.data, im->icc.size, im->yuvFormat == AVIF_PIXEL_FORMAT_YUV400);
        if (!icc) goto done;
        if (icc == 2) profile = 2;
    } else {
        if (im->transferCharacteristics >= 9 && im->transferCharacteristics <= 12) goto done;
        if (im->colorPrimaries == AVIF_COLOR_PRIMARIES_SMPTE432 && im->matrixCoefficients != 12) profile = 1;
    }
    avifCropRect r = {0, 0, im->width, im->height};
    if (im->transformFlags & AVIF_TRANSFORM_CLAP) {
        if (!avifCropRectFromCleanApertureBox(&r, &im->clap, im->width, im->height, &decoder->diag)) goto done;
    }
    if (!r.width || !r.height || r.x > im->width || r.width > im->width-r.x ||
        r.y > im->height || r.height > im->height-r.y) goto done;
    pixels = avifAlloc(n*4);
    if (!pixels || !decode_rgba(im, pixels)) {
        avifFree(pixels);
        pixels = NULL;
        goto done;
    }
    if (r.x || r.y || r.width != im->width) {
        for (size_t i = 0; i < r.height; ++i)
            memmove(pixels + i*r.width*4, pixels + ((r.y+i)*im->width+r.x)*4, r.width*4);
    }
    if (!im->icc.size && !profile && im->matrixCoefficients != 12 &&
        !bediz_cicp(pixels, (size_t)r.width*r.height*4, im->colorPrimaries, im->transferCharacteristics)) {
        avifFree(pixels);
        pixels = NULL;
        goto done;
    }
    *w = r.width;
    *h = r.height;
    // Bits 0-1 are the gamut, 2-3 the turn count, 4-5 the mirror axis plus one.
    *flags = profile;
    if (im->transformFlags & AVIF_TRANSFORM_IROT) *flags |= (im->irot.angle & 3u) << 2;
    if (im->transformFlags & AVIF_TRANSFORM_IMIR) *flags |= (1u + (im->imir.axis & 1u)) << 4;
done:
    avifDecoderDestroy(decoder);
    return pixels;
}
