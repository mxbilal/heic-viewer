// Thumbnails for .heic photos in Windows Explorer.
//
// Windows only draws HEIC thumbnails when Microsoft's paid HEVC extension is installed.
// This is a shell extension (a thumbnail provider) that Explorer loads instead: it
// decodes the photo with libheif and hands back a small bitmap.
//
// Explorer runs thumbnail providers in a separate helper process, so a photo that
// crashes the decoder cannot take Explorer down.

#include <windows.h>
#include <propsys.h>
#include <thumbcache.h>

#include <algorithm>
#include <cstdint>
#include <cstring>
#include <mutex>
#include <new>
#include <vector>

#include <libheif/heif.h>

#include "clsid.h"

namespace {

long g_objects = 0;

// Larger than any photo; stops a huge or bogus file from being read into memory.
const ULONGLONG kMaxFileBytes = 512ull * 1024 * 1024;

struct Pixels {
    int width = 0;
    int height = 0;
    std::vector<uint8_t> bgra; // 4 bytes per pixel, rows top to bottom
};

// Decodes one image and shrinks it so its longest edge is at most `edge` pixels.
bool decodeScaled(const heif_image_handle* handle, UINT edge, Pixels& out) {
    heif_image* image = nullptr;
    heif_error err = heif_decode_image(handle, &image, heif_colorspace_RGB,
                                       heif_chroma_interleaved_RGBA, nullptr);
    if (err.code != heif_error_Ok || !image) return false;

    int stride = 0;
    const uint8_t* src = heif_image_get_plane_readonly(image, heif_channel_interleaved, &stride);
    const int width = heif_image_get_width(image, heif_channel_interleaved);
    const int height = heif_image_get_height(image, heif_channel_interleaved);
    if (!src || width <= 0 || height <= 0) {
        heif_image_release(image);
        return false;
    }

    const int longest = std::max(width, height);
    const double scale = std::min(1.0, static_cast<double>(edge) / longest);
    const int outW = std::max(1, static_cast<int>(width * scale + 0.5));
    const int outH = std::max(1, static_cast<int>(height * scale + 0.5));

    out.width = outW;
    out.height = outH;
    out.bgra.assign(static_cast<size_t>(outW) * outH * 4, 255);

    // Each output pixel is the average of the block of source pixels it covers.
    for (int y = 0; y < outH; y++) {
        const int y0 = static_cast<int>(static_cast<int64_t>(y) * height / outH);
        const int y1 = std::max(y0 + 1, static_cast<int>(static_cast<int64_t>(y + 1) * height / outH));
        for (int x = 0; x < outW; x++) {
            const int x0 = static_cast<int>(static_cast<int64_t>(x) * width / outW);
            const int x1 = std::max(x0 + 1, static_cast<int>(static_cast<int64_t>(x + 1) * width / outW));
            uint64_t r = 0, g = 0, b = 0, n = 0;
            for (int sy = y0; sy < y1; sy++) {
                const uint8_t* p = src + static_cast<size_t>(sy) * stride + static_cast<size_t>(x0) * 4;
                for (int sx = x0; sx < x1; sx++, p += 4) {
                    // See-through pixels are shown on white, as a photo viewer would.
                    const unsigned a = p[3];
                    r += (p[0] * a + 255 * (255 - a)) / 255;
                    g += (p[1] * a + 255 * (255 - a)) / 255;
                    b += (p[2] * a + 255 * (255 - a)) / 255;
                    n++;
                }
            }
            uint8_t* o = &out.bgra[(static_cast<size_t>(y) * outW + x) * 4];
            o[0] = static_cast<uint8_t>(b / n);
            o[1] = static_cast<uint8_t>(g / n);
            o[2] = static_cast<uint8_t>(r / n);
            o[3] = 255;
        }
    }

    heif_image_release(image);
    return true;
}

// Turns the bytes of a HEIC file into a thumbnail no larger than `edge`.
bool makeThumbnail(const std::vector<uint8_t>& file, UINT edge, Pixels& out) {
    static std::once_flag once;
    std::call_once(once, [] { heif_init(nullptr); });

    heif_context* ctx = heif_context_alloc();
    if (!ctx) return false;

    bool ok = false;
    heif_image_handle* primary = nullptr;
    heif_error err = heif_context_read_from_memory_without_copy(ctx, file.data(), file.size(), nullptr);
    if (err.code == heif_error_Ok) err = heif_context_get_primary_image_handle(ctx, &primary);

    if (err.code == heif_error_Ok && primary) {
        // iPhone photos carry a small preview of themselves. When it is big enough it
        // decodes in a fraction of the time the 12-megapixel photo takes.
        heif_item_id thumbId = 0;
        if (heif_image_handle_get_list_of_thumbnail_IDs(primary, &thumbId, 1) == 1) {
            heif_image_handle* thumb = nullptr;
            if (heif_image_handle_get_thumbnail(primary, thumbId, &thumb).code == heif_error_Ok && thumb) {
                const int longest = std::max(heif_image_handle_get_width(thumb),
                                             heif_image_handle_get_height(thumb));
                if (longest >= static_cast<int>(edge)) ok = decodeScaled(thumb, edge, out);
                heif_image_handle_release(thumb);
                // A preview whose shape does not match the photo (stored unrotated, or
                // cropped differently) is not trusted; the photo itself is used.
                if (ok) {
                    const double photo = static_cast<double>(heif_image_handle_get_width(primary)) /
                                         std::max(1, heif_image_handle_get_height(primary));
                    const double preview = static_cast<double>(out.width) / std::max(1, out.height);
                    if (preview < photo * 0.9 || preview > photo * 1.1) ok = false;
                }
            }
        }
        if (!ok) ok = decodeScaled(primary, edge, out);
    }

    if (primary) heif_image_handle_release(primary);
    heif_context_free(ctx);
    return ok;
}

class ThumbnailProvider final : public IInitializeWithStream, public IThumbnailProvider {
public:
    ThumbnailProvider() { InterlockedIncrement(&g_objects); }

    // IUnknown
    IFACEMETHODIMP QueryInterface(REFIID riid, void** ppv) override {
        if (!ppv) return E_POINTER;
        if (riid == IID_IUnknown || riid == __uuidof(IInitializeWithStream)) {
            *ppv = static_cast<IInitializeWithStream*>(this);
        } else if (riid == __uuidof(IThumbnailProvider)) {
            *ppv = static_cast<IThumbnailProvider*>(this);
        } else {
            *ppv = nullptr;
            return E_NOINTERFACE;
        }
        AddRef();
        return S_OK;
    }
    IFACEMETHODIMP_(ULONG) AddRef() override { return InterlockedIncrement(&refs_); }
    IFACEMETHODIMP_(ULONG) Release() override {
        const long left = InterlockedDecrement(&refs_);
        if (left == 0) delete this;
        return left;
    }

    // IInitializeWithStream: Explorer hands over the file as a read-only stream.
    IFACEMETHODIMP Initialize(IStream* stream, DWORD) override {
        if (!stream) return E_INVALIDARG;
        if (stream_) return HRESULT_FROM_WIN32(ERROR_ALREADY_INITIALIZED);
        stream_ = stream;
        stream_->AddRef();
        return S_OK;
    }

    // IThumbnailProvider
    IFACEMETHODIMP GetThumbnail(UINT cx, HBITMAP* phbmp, WTS_ALPHATYPE* pdwAlpha) override {
        if (!phbmp || !pdwAlpha) return E_POINTER;
        *phbmp = nullptr;
        *pdwAlpha = WTSAT_UNKNOWN;
        if (!stream_) return E_UNEXPECTED;
        if (cx == 0) return E_INVALIDARG;

        // Nothing thrown in here may reach Explorer.
        try {
            STATSTG stat = {};
            if (FAILED(stream_->Stat(&stat, STATFLAG_NONAME))) return E_FAIL;
            const ULONGLONG size = stat.cbSize.QuadPart;
            if (size == 0 || size > kMaxFileBytes) return E_FAIL;

            std::vector<uint8_t> file(static_cast<size_t>(size));
            LARGE_INTEGER start = {};
            if (FAILED(stream_->Seek(start, STREAM_SEEK_SET, nullptr))) return E_FAIL;
            size_t done = 0;
            while (done < file.size()) {
                const ULONG want = static_cast<ULONG>(std::min<size_t>(file.size() - done, 1 << 20));
                ULONG got = 0;
                const HRESULT hr = stream_->Read(file.data() + done, want, &got);
                if (FAILED(hr) || got == 0) return E_FAIL;
                done += got;
            }

            Pixels pixels;
            if (!makeThumbnail(file, cx, pixels)) return E_FAIL;

            BITMAPINFO info = {};
            info.bmiHeader.biSize = sizeof(BITMAPINFOHEADER);
            info.bmiHeader.biWidth = pixels.width;
            info.bmiHeader.biHeight = -pixels.height; // negative: rows run top to bottom
            info.bmiHeader.biPlanes = 1;
            info.bmiHeader.biBitCount = 32;
            info.bmiHeader.biCompression = BI_RGB;
            void* bits = nullptr;
            HBITMAP bitmap = CreateDIBSection(nullptr, &info, DIB_RGB_COLORS, &bits, nullptr, 0);
            if (!bitmap || !bits) return E_OUTOFMEMORY;
            std::memcpy(bits, pixels.bgra.data(), pixels.bgra.size());

            *phbmp = bitmap;
            *pdwAlpha = WTSAT_RGB;
            return S_OK;
        } catch (const std::bad_alloc&) {
            return E_OUTOFMEMORY;
        } catch (...) {
            return E_FAIL;
        }
    }

private:
    ~ThumbnailProvider() {
        if (stream_) stream_->Release();
        InterlockedDecrement(&g_objects);
    }

    long refs_ = 1;
    IStream* stream_ = nullptr;
};

class ClassFactory final : public IClassFactory {
public:
    // The factory lives for as long as the DLL is loaded, so it is not counted.
    IFACEMETHODIMP QueryInterface(REFIID riid, void** ppv) override {
        if (!ppv) return E_POINTER;
        if (riid == IID_IUnknown || riid == IID_IClassFactory) {
            *ppv = static_cast<IClassFactory*>(this);
            return S_OK;
        }
        *ppv = nullptr;
        return E_NOINTERFACE;
    }
    IFACEMETHODIMP_(ULONG) AddRef() override { return 2; }
    IFACEMETHODIMP_(ULONG) Release() override { return 1; }

    IFACEMETHODIMP CreateInstance(IUnknown* outer, REFIID riid, void** ppv) override {
        if (!ppv) return E_POINTER;
        *ppv = nullptr;
        if (outer) return CLASS_E_NOAGGREGATION;
        ThumbnailProvider* provider = new (std::nothrow) ThumbnailProvider();
        if (!provider) return E_OUTOFMEMORY;
        const HRESULT hr = provider->QueryInterface(riid, ppv);
        provider->Release();
        return hr;
    }
    IFACEMETHODIMP LockServer(BOOL lock) override {
        if (lock) InterlockedIncrement(&g_objects);
        else InterlockedDecrement(&g_objects);
        return S_OK;
    }
};

ClassFactory g_factory;

} // namespace

STDAPI DllGetClassObject(REFCLSID clsid, REFIID riid, void** ppv) {
    if (!ppv) return E_POINTER;
    *ppv = nullptr;
    if (clsid != CLSID_HeicThumbnail) return CLASS_E_CLASSNOTAVAILABLE;
    return g_factory.QueryInterface(riid, ppv);
}

STDAPI DllCanUnloadNow() {
    return g_objects == 0 ? S_OK : S_FALSE;
}

BOOL APIENTRY DllMain(HMODULE module, DWORD reason, LPVOID) {
    if (reason == DLL_PROCESS_ATTACH) DisableThreadLibraryCalls(module);
    return TRUE;
}
