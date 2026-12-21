cmake_minimum_required(VERSION 3.21)

# The C runtime is linked in, so the DLL loads on a PC that has no Visual C++
# redistributable installed. Must be set before the project is declared.
set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")

project(HeicThumbnail LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

find_package(libheif CONFIG REQUIRED)

# The extension Explorer loads to draw thumbnails for .heic files.
add_library(HeicThumbnail SHARED HeicThumbnail.cpp HeicThumbnail.def)
target_compile_definitions(HeicThumbnail PRIVATE UNICODE _UNICODE NOMINMAX)
target_link_libraries(HeicThumbnail PRIVATE heif shlwapi)

# Loads the DLL the way Explorer does and asks it for one thumbnail.
add_executable(thumbtest thumbtest.cpp)
target_compile_definitions(thumbtest PRIVATE UNICODE _UNICODE NOMINMAX)
target_link_libraries(thumbtest PRIVATE shlwapi ole32 gdi32)
