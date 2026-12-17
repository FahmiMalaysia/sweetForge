#pragma once

#include <memory>
#include <string>
#include <string_view>

namespace standalone_cpp {

class Runtime {
 public:
  Runtime();
  ~Runtime();
  Runtime(Runtime&&) noexcept;
  Runtime& operator=(Runtime&&) noexcept;
  Runtime(const Runtime&) = delete;
  Runtime& operator=(const Runtime&) = delete;

  bool load(std::string_view package_json);
  void key_event(std::string_view key, bool down);
  void pointer_event(std::string_view kind, double x, double y, int pointer_id);
  bool frame(double timestamp_ms);
  std::string snapshot() const;
  std::string last_error() const;
  bool loaded() const;

 private:
  struct Impl;
  std::unique_ptr<Impl> impl_;
};

}  // namespace standalone_cpp
