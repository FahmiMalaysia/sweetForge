#include "standalone_cpp/abi.h"
#include "standalone_cpp/runtime.hpp"

#include <exception>
#include <string>
#include <string_view>

#if defined(__EMSCRIPTEN__)
#include <emscripten/emscripten.h>
#define CPP_KEEPALIVE EMSCRIPTEN_KEEPALIVE
#else
#define CPP_KEEPALIVE
#endif

namespace {
struct Handle {
  standalone_cpp::Runtime runtime;
  std::string snapshot;
  std::string error;
};

Handle* as_handle(void* value) { return static_cast<Handle*>(value); }
}

extern "C" {
CPP_KEEPALIVE void* cpp_runner_create(void) {
  try { return new Handle(); }
  catch (...) { return nullptr; }
}

CPP_KEEPALIVE void cpp_runner_destroy(void* handle) {
  delete as_handle(handle);
}

CPP_KEEPALIVE int cpp_runner_load(void* handle, const char* package_json, size_t length) {
  if (!handle || !package_json) return 0;
  auto* state = as_handle(handle);
  try {
    const bool ok = state->runtime.load(std::string_view(package_json, length));
    state->error = state->runtime.last_error();
    state->snapshot = state->runtime.snapshot();
    return ok ? 1 : 0;
  } catch (const std::exception& ex) {
    state->error = ex.what();
  } catch (...) {
    state->error = "C++ runner load failed with an unknown error";
  }
  return 0;
}

CPP_KEEPALIVE void cpp_runner_key_event(void* handle, const char* key, int down) {
  if (!handle || !key) return;
  try { as_handle(handle)->runtime.key_event(key, down != 0); }
  catch (...) { as_handle(handle)->error = "C++ runner key event failed"; }
}

CPP_KEEPALIVE void cpp_runner_pointer_event(void* handle, const char* kind, double x, double y, int pointer_id) {
  if (!handle || !kind) return;
  try { as_handle(handle)->runtime.pointer_event(kind, x, y, pointer_id); }
  catch (...) { as_handle(handle)->error = "C++ runner pointer event failed"; }
}

CPP_KEEPALIVE int cpp_runner_frame(void* handle, double timestamp_ms) {
  if (!handle) return 0;
  auto* state = as_handle(handle);
  try {
    const bool advanced = state->runtime.frame(timestamp_ms);
    state->error = state->runtime.last_error();
    state->snapshot = state->runtime.snapshot();
    return advanced ? 1 : 0;
  } catch (const std::exception& ex) {
    state->error = ex.what();
  } catch (...) {
    state->error = "C++ runner frame failed with an unknown error";
  }
  return 0;
}

CPP_KEEPALIVE const char* cpp_runner_snapshot(void* handle, size_t* length) {
  if (!handle) return nullptr;
  auto* state = as_handle(handle);
  try { state->snapshot = state->runtime.snapshot(); }
  catch (...) { state->error = "C++ runner snapshot serialization failed"; }
  if (length) *length = state->snapshot.size();
  return state->snapshot.c_str();
}

CPP_KEEPALIVE const char* cpp_runner_last_error(void* handle) {
  if (!handle) return "invalid C++ runner handle";
  auto* state = as_handle(handle);
  state->error = state->runtime.last_error().empty() ? state->error : state->runtime.last_error();
  return state->error.c_str();
}
}
