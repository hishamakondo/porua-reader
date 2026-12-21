cmake_minimum_required(VERSION 3.22.1)

project("porua_native_cpp" LANGUAGES CXX)

get_filename_component(PORUA_NATIVE_CPP_DIR "${CMAKE_CURRENT_SOURCE_DIR}/../../../../../native_cpp" ABSOLUTE)

add_library(porua_native_cpp SHARED
    "${PORUA_NATIVE_CPP_DIR}/porua_cpp_engine.cpp"
    porua_cpp_jni.cpp
)

target_include_directories(porua_native_cpp PRIVATE
    "${PORUA_NATIVE_CPP_DIR}"
)

target_compile_features(porua_native_cpp PUBLIC cxx_std_17)

target_compile_options(porua_native_cpp PRIVATE
    -Wall
    -Wextra
    -O2
)

find_library(log-lib log)

target_link_libraries(porua_native_cpp
    ${log-lib}
    m
)
