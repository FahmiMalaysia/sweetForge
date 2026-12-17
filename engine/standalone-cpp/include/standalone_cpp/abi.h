#pragma once

#include <stddef.h>

#ifdef __cplusplus
extern "C" {
#endif

void* cpp_runner_create(void);
void cpp_runner_destroy(void* handle);
int cpp_runner_load(void* handle, const char* package_json, size_t length);
void cpp_runner_key_event(void* handle, const char* key, int down);
void cpp_runner_pointer_event(void* handle, const char* kind, double x, double y, int pointer_id);
int cpp_runner_frame(void* handle, double timestamp_ms);
const char* cpp_runner_snapshot(void* handle, size_t* length);
const char* cpp_runner_last_error(void* handle);

#ifdef __cplusplus
}
#endif
