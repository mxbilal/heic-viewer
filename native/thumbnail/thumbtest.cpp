// Checks the thumbnail DLL without going through Explorer: loads it, asks for one
// thumbnail the same way the shell does, and saves the result as a .bmp to look at.
//
//   thumbtest <HeicThumbnail.dll> <photo.heic> <size> <out.bmp>
//   thumbtest <HeicThumbnail.dll> <broken.heic> <size> --expect-fail

#include <windows.h>
#include <propsys.h>
#include <shlwapi.h>
#include <thumbcache.h>

#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cwchar>
#include <set>
#include <vector>

#include "clsid.h"

static int fail(const wchar_t* what, HRESULT hr = S_OK) {
    fwprintf(stderr, L"FAILED: %ls (0x%08lx)\n", what, static_cast<unsigned long>(hr));
    return 1;
}

int wmain(int argc, wchar_t** argv) {
    if (argc != 5) return fail(L"usage: thumbtest <dll> <file> <size> <out.bmp | --expect-fail>");
    const wchar_t* dllPath = argv[1];
    const wchar_t* filePath = argv[2];
    const UINT size = static_cast<UINT>(_wtoi(argv[3]));
    const bool expectFail = wcscmp(argv[4], L"--expect-fail") == 0;

    HRESULT hr = CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
    if (FAILED(hr)) return fail(L"CoInitializeEx", hr);

    HMODULE dll = LoadLibraryW(dllPath);
    if (!dll) return fail(L"the DLL did not load", HRESULT_FROM_WIN32(GetLastError()));

    typedef HRESULT(STDAPICALLTYPE * GetClassObject)(REFCLSID, REFIID, void**);
    GetClassObject getClassObject = reinterpret_cast<GetClassObject>(GetProcAddress(dll, "DllGetClassObject"));
    if (!getClassObject) return fail(L"DllGetClassObject is not exported");

    IClassFactory* factory = nullptr;
    hr = getClassObject(CLSID_HeicThumbnail, IID_IClassFactory, reinterpret_cast<void**>(&factory));
    if (FAILED(hr)) return fail(L"DllGetClassObject", hr);

    IThumbnailProvider* provider = nullptr;
    hr = factory->CreateInstance(nullptr, __uuidof(IThumbnailProvider), reinterpret_cast<void**>(&provider));
    if (FAILED(hr)) return fail(L"CreateInstance", hr);

    IInitializeWithStream* init = nullptr;
    hr = provider->QueryInterface(__uuidof(IInitializeWithStream), reinterpret_cast<void**>(&init));
    if (FAILED(hr)) return fail(L"IInitializeWithStream is missing", hr);

    IStream* stream = nullptr;
    hr = SHCreateStreamOnFileEx(filePath, STGM_READ | STGM_SHARE_DENY_WRITE, 0, FALSE, nullptr, &stream);
    if (FAILED(hr)) return fail(L"the photo could not be opened", hr);
    hr = init->Initialize(stream, STGM_READ);
    if (FAILED(hr)) return fail(L"Initialize", hr);

    HBITMAP bitmap = nullptr;
    WTS_ALPHATYPE alpha = WTSAT_UNKNOWN;
    hr = provider->GetThumbnail(size, &bitmap, &alpha);

    if (expectFail) {
        if (SUCCEEDED(hr)) return fail(L"a damaged file produced a thumbnail");
        wprintf(L"ok  damaged file refused cleanly (0x%08lx)\n", static_cast<unsigned long>(hr));
        return 0;
    }
    if (FAILED(hr) || !bitmap) return fail(L"GetThumbnail", hr);

    DIBSECTION dib = {};
    if (GetObjectW(bitmap, sizeof(dib), &dib) != sizeof(dib) || !dib.dsBm.bmBits) {
        return fail(L"the thumbnail is not a 32-bit bitmap");
    }
    const int width = dib.dsBm.bmWidth;
    const int height = dib.dsBm.bmHeight;
    const int longest = width > height ? width : height;
    if (width <= 0 || height <= 0 || longest > static_cast<int>(size)) {
        fwprintf(stderr, L"got %dx%d for a request of %u\n", width, height, size);
        return fail(L"the thumbnail has the wrong size");
    }

    // A real photo has many colours; a blank or garbage bitmap has one or two.
    const uint32_t* pixels = static_cast<const uint32_t*>(dib.dsBm.bmBits);
    std::set<uint32_t> colours;
    for (int i = 0; i < width * height; i += 7) colours.insert(pixels[i] & 0x00f8f8f8);
    if (colours.size() < 8) return fail(L"the thumbnail is blank");

    BITMAPFILEHEADER fileHeader = {};
    BITMAPINFOHEADER infoHeader = {};
    infoHeader.biSize = sizeof(infoHeader);
    infoHeader.biWidth = width;
    infoHeader.biHeight = -height;
    infoHeader.biPlanes = 1;
    infoHeader.biBitCount = 32;
    infoHeader.biCompression = BI_RGB;
    const DWORD bytes = static_cast<DWORD>(width) * height * 4;
    fileHeader.bfType = 0x4d42;
    fileHeader.bfOffBits = sizeof(fileHeader) + sizeof(infoHeader);
    fileHeader.bfSize = fileHeader.bfOffBits + bytes;
    FILE* out = nullptr;
    if (_wfopen_s(&out, argv[4], L"wb") != 0 || !out) return fail(L"the .bmp could not be written");
    fwrite(&fileHeader, sizeof(fileHeader), 1, out);
    fwrite(&infoHeader, sizeof(infoHeader), 1, out);
    fwrite(pixels, 1, bytes, out);
    fclose(out);

    wprintf(L"ok  %dx%d thumbnail for a request of %u, %zu colours sampled\n", width, height, size,
            colours.size());

    DeleteObject(bitmap);
    stream->Release();
    init->Release();
    provider->Release();
    return 0;
}
