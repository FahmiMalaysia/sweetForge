#include "standalone_cpp/runtime.hpp"

#include "third_party/json.hpp"

#include <algorithm>
#include <cctype>
#include <cmath>
#include <cstdlib>
#include <limits>
#include <sstream>
#include <unordered_map>
#include <unordered_set>
#include <utility>
#include <vector>

namespace standalone_cpp {
namespace {
using Json = nlohmann::json;
constexpr double kWorldGravity = 1500.0;
constexpr double kTerminalVelocity = 3000.0;
constexpr double kPositionSlop = 0.5;
constexpr double kContactSlop = 1.0;
// === SLEEP / SETTLE CONSTANTS (ported from physicsTick.ts — "getaran kecil" fix) ===
constexpr double kSleepLinearTol = 8.0;    // px/s — below this the body counts as calm
constexpr double kSleepAngularTol = 8.0;   // deg/s
constexpr double kSleepDelay = 0.4;        // s of calm before sleeping
constexpr double kWakeImpactVel = 90.0;    // px/s along normal — wakes sleeping bodies
constexpr double kRestBounceVel = 40.0;    // px/s — below this contacts are inelastic
constexpr double kBaumgarteBeta = 0.4;     // partial positional correction (no pops)
constexpr double kResidVelTol = 60.0;      // solver-residual ceiling for stillness sleep
constexpr double kAngDampAir = 0.998;      // per-frame air drag on vrot
constexpr double kAngDampGround = 0.93;    // per-frame settling resistance on vrot

std::string trim(std::string value) {
  auto first = std::find_if_not(value.begin(), value.end(), [](unsigned char c) { return std::isspace(c); });
  auto last = std::find_if_not(value.rbegin(), value.rend(), [](unsigned char c) { return std::isspace(c); }).base();
  if (first >= last) return {};
  return std::string(first, last);
}

std::string lower(std::string value) {
  std::transform(value.begin(), value.end(), value.begin(), [](unsigned char c) { return static_cast<char>(std::tolower(c)); });
  return value;
}

double number(const Json& value, const char* key, double fallback = 0.0) {
  try {
    if (!value.contains(key) || value[key].is_null()) return fallback;
    if (value[key].is_number()) return value[key].get<double>();
    if (value[key].is_boolean()) return value[key].get<bool>() ? 1.0 : 0.0;
    if (value[key].is_string()) return std::stod(value[key].get<std::string>());
  } catch (...) {}
  return fallback;
}

std::string text(const Json& value, const char* key, std::string fallback = {}) {
  try {
    if (value.contains(key) && value[key].is_string()) return value[key].get<std::string>();
  } catch (...) {}
  return fallback;
}

bool boolean(const Json& value, const char* key, bool fallback = false) {
  try {
    if (!value.contains(key) || value[key].is_null()) return fallback;
    if (value[key].is_boolean()) return value[key].get<bool>();
    if (value[key].is_number()) return value[key].get<double>() != 0.0;
    if (value[key].is_string()) {
      const auto v = lower(value[key].get<std::string>());
      return v == "true" || v == "1" || v == "yes";
    }
  } catch (...) {}
  return fallback;
}

std::size_t findOutsideQuotes(const std::string& value, const std::string& needle, bool last = false) {
  bool quoted = false;
  char quote = 0;
  int depth = 0;
  std::size_t found = std::string::npos;
  for (std::size_t i = 0; i + needle.size() <= value.size(); ++i) {
    const char c = value[i];
    if ((c == '\'' || c == '"') && (i == 0 || value[i - 1] != '\\')) {
      if (!quoted) { quoted = true; quote = c; }
      else if (quote == c) quoted = false;
    }
    if (!quoted) {
      if (c == '(' || c == '[') ++depth;
      if (c == ')' || c == ']') --depth;
      if (depth == 0 && value.compare(i, needle.size(), needle) == 0) {
        found = i;
        if (!last) return found;
      }
    }
  }
  return found;
}

std::vector<std::string> splitArgs(const std::string& value) {
  std::vector<std::string> result;
  std::size_t start = 0;
  bool quoted = false;
  char quote = 0;
  int depth = 0;
  for (std::size_t i = 0; i < value.size(); ++i) {
    const char c = value[i];
    if ((c == '\'' || c == '"') && (i == 0 || value[i - 1] != '\\')) {
      if (!quoted) { quoted = true; quote = c; }
      else if (quote == c) quoted = false;
    } else if (!quoted) {
      if (c == '(' || c == '[') ++depth;
      else if (c == ')' || c == ']') --depth;
      else if (c == ',' && depth == 0) {
        result.push_back(trim(value.substr(start, i - start)));
        start = i + 1;
      }
    }
  }
  const auto tail = trim(value.substr(start));
  if (!tail.empty()) result.push_back(tail);
  return result;
}

bool parseQuoted(const std::string& value, std::string& result) {
  if (value.size() < 2 || (value.front() != '\'' && value.front() != '"') || value.back() != value.front()) return false;
  result = value.substr(1, value.size() - 2);
  return true;
}

struct ScriptLine { int indent = 0; std::string source; };
struct Handler { std::vector<ScriptLine> lines; };

struct Object {
  std::string id;
  std::string name;
  std::string full_name;
  std::string type;
  std::string color;
  std::string asset_url;
  std::string display_text;
  bool stretch = false;
  bool tile = false;
  bool tint = false;
  double tile_scale = 1.0;
  double tile_offset_x = 0.0;
  double tile_offset_y = 0.0;
  int parent = -1;
  std::vector<int> children;
  double x = 0, y = 0, rot = 0, sx = 50, sy = 50, z = 0, opacity = 1;
  double world_x = 0, world_y = 0, world_rot = 0, world_sx = 1, world_sy = 1;
  bool visible = true;
  bool world_visible = true;
  bool has_rigidbody = false;
  bool dynamic = false;
  bool freeze_rotation = false;
  double gravity = 0, mass = 1, restitution = 0, friction = 0.3;
  bool has_collider = false;
  std::string collider_type = "box";
  double collider_width = 0, collider_height = 0, offset_x = 0, offset_y = 0;
  int sensor_type = 1;  // 0 none, 1 solid, 2 sensor
  double vx = 0, vy = 0, vrot = 0;
  bool grounded = false;
  std::string ground_id;
  // === SLEEP SYSTEM STATE (ported from physicsTick.ts) ===
  bool asleep = false;
  double sleep_time = 0;       // velocity-calm accumulator
  double still_time = 0;       // position-stillness accumulator
  double still_ref_x = 0, still_ref_y = 0, still_ref_rot = 0;
  bool has_still_ref = false;
  double ground_normal_y = 0;  // |normalY| of the last ground contact
  std::unordered_map<std::string, Json> locals;
  std::unordered_map<std::string, Handler> handlers;
};

struct PointerState {
  bool down = false;
  bool pressed = false;
  bool released = false;
  bool moved = false;
  double x = 0;
  double y = 0;
  int id = 0;
  int target = -1;
  std::string last_kind;
};

struct Contact {
  int a = -1;
  int b = -1;
  double nx = 0;
  double ny = 0;
  double overlap = 0;
  bool sensor = false;
  std::string key;
};

}  // namespace

struct Runtime::Impl {
  std::vector<Object> objects;
  std::unordered_map<std::string, int> by_id;
  std::unordered_map<std::string, int> by_name;
  std::unordered_map<std::string, Json> globals;
  std::unordered_set<std::string> keys_down;
  std::unordered_set<std::string> keys_pressed;
  std::unordered_set<std::string> keys_released;
  PointerState pointer;
  std::vector<Contact> contacts;
  std::vector<Contact> previous_contacts;
  std::unordered_set<std::string> previous_contact_keys;
  std::vector<std::string> event_log;
  Json game_project = Json::object();
  std::unordered_map<std::string, Json> scenes_by_id;
  std::unordered_map<std::string, std::string> scene_ids_by_name;
  std::string pending_scene_id;
  std::string scene_id;
  std::string error;
  bool is_loaded = false;
  bool low_quality = false;
  double last_tick_ms = 0;
  double last_frame_ms = 0;
  double current_time_ms = 0;
  double delta_seconds = 0;
  double fixed_delta = 1.0 / 60.0;
  std::uint64_t frame_number = 0;

  static void decompress_object_defaults(Json& object) {
    if (!object.is_object()) return;
    if (!object.contains("transform") || !object["transform"].is_object()) object["transform"] = Json::object();
    auto& transform = object["transform"];
    if (!transform.contains("x")) transform["x"] = 0;
    if (!transform.contains("y")) transform["y"] = 0;
    if (!transform.contains("sX")) transform["sX"] = 1;
    if (!transform.contains("sY")) transform["sY"] = 1;
    if (!transform.contains("rot")) transform["rot"] = 0;
    if (!transform.contains("opacity")) transform["opacity"] = 1;
    if (!transform.contains("anchor")) transform["anchor"] = "free";
    if (!transform.contains("visible")) transform["visible"] = true;
    if (!object.contains("components") || !object["components"].is_array()) object["components"] = Json::array();
    if (!object.contains("children") || !object["children"].is_array()) object["children"] = Json::array();
    // Keep visibility on its original field. Adding a root-level visible=true
    // would override transform.visible=false in add_object().
    for (auto& child : object["children"]) decompress_object_defaults(child);
  }

  static void decompress_project_defaults(Json& project) {
    if (!project.is_object()) return;
    const Json default_settings = {
      {"appName", "My Game"}, {"packageName", "com.example.mygame"}, {"version", "1.0.0"},
      {"orientation", "landscape"}, {"displayMode", "cover"}, {"themeColor", "#1e1e1e"},
      {"author", ""}, {"description", ""}
    };
    if (!project.contains("gameSettings") || !project["gameSettings"].is_object()) project["gameSettings"] = default_settings;
    else for (auto it = default_settings.begin(); it != default_settings.end(); ++it) {
      if (!project["gameSettings"].contains(it.key())) project["gameSettings"][it.key()] = it.value();
    }
    if (!project.contains("assets") || !project["assets"].is_array()) project["assets"] = Json::array();
    if (!project.contains("scenes") || !project["scenes"].is_array()) project["scenes"] = Json::array();
    for (auto& scene : project["scenes"]) {
      if (!scene.is_object()) continue;
      if (!scene.contains("variables") || !scene["variables"].is_array()) scene["variables"] = Json::array();
      if (!scene.contains("objects") || !scene["objects"].is_array()) scene["objects"] = Json::array();
      for (auto& object : scene["objects"]) decompress_object_defaults(object);
    }
    if (!project.contains("resolutionMode")) {
      project["resolutionMode"] = text(project["gameSettings"], "orientation") == "portrait" ? "portrait" : "landscape";
    }
    if (!project.contains("devicePreview")) project["devicePreview"] = "native";
  }

  int add_object(const Json& source, int parent, const std::string& parent_name) {
    Object object;
    object.id = text(source, "id", "object-" + std::to_string(objects.size()));
    object.name = text(source, "name", object.id);
    object.full_name = parent_name.empty() ? object.name : parent_name + "." + object.name;
    object.type = text(source, "type", "node");
    object.parent = parent;
    const Json transform = source.value("transform", Json::object());
    object.visible = boolean(source, "visible", boolean(transform, "visible", true));
    object.x = number(transform, "x", 0);
    object.y = number(transform, "y", 0);
    object.rot = number(transform, "rot", 0);
    object.sx = number(transform, "sX", number(transform, "width", 1));
    object.sy = number(transform, "sY", number(transform, "height", 1));
    object.z = number(transform, "z", 0);
    object.opacity = number(transform, "opacity", 1);

    const Json components = source.value("components", Json::array());
    if (components.is_array()) {
      for (const auto& component : components) {
        const auto kind = text(component, "type");
        if (kind == "rigidbody") {
          object.has_rigidbody = true;
          object.dynamic = text(component, "bodyType", "dynamic") == "dynamic";
          object.gravity = number(component, "gravity", 0);
          object.mass = std::max(0.01, number(component, "mass", 1));
          object.restitution = number(component, "restitution", 0);
          object.friction = number(component, "friction", 0.3);
          object.freeze_rotation = boolean(component, "freezeRotation", false);
          const auto sensor = text(component, "sensorType", "solid");
          object.sensor_type = sensor == "none" ? 0 : (sensor == "sensor" ? 2 : 1);
        } else if (kind == "collision") {
          object.has_collider = true;
          object.collider_type = text(component, "collisionType", "box");
          object.collider_width = number(component, "width", object.sx);
          object.collider_height = number(component, "height", object.sy);
          object.offset_x = number(component, "offsetX", 0);
          object.offset_y = number(component, "offsetY", 0);
        } else if (kind == "sprite") {
          object.color = text(component, "color", text(source, "color"));
          object.asset_url = text(component, "assetUrl", text(component, "url"));
          object.stretch = boolean(component, "stretch", false);
          object.tile = boolean(component, "tile", false);
          object.tint = boolean(component, "tint", false);
          const double tile_scale = number(component, "tileScale", 1.0);
          const double tile_offset_x = number(component, "tileOffsetX", 0.0);
          const double tile_offset_y = number(component, "tileOffsetY", 0.0);
          object.tile_scale = std::isfinite(tile_scale) ? std::clamp(tile_scale, 0.0, 64.0) : 1.0;
          object.tile_offset_x = std::isfinite(tile_offset_x) ? std::clamp(tile_offset_x, -1000000.0, 1000000.0) : 0.0;
          object.tile_offset_y = std::isfinite(tile_offset_y) ? std::clamp(tile_offset_y, -1000000.0, 1000000.0) : 0.0;
        } else if (kind == "text") {
          object.display_text = text(component, "text");
          object.color = text(component, "color", object.color);
        } else if (kind == "script") {
          parse_script(object, text(component, "code"));
        }
      }
    }
    if (object.color.empty()) object.color = text(source, "color");
    const Json velocity = source.value("velocity", Json::object());
    object.vx = number(velocity, "vx", 0);
    object.vy = number(velocity, "vy", 0);
    object.vrot = number(velocity, "vrot", 0);

    const int index = static_cast<int>(objects.size());
    objects.push_back(std::move(object));
    by_id[objects[index].id] = index;
    by_name[objects[index].full_name] = index;
    // Preserve exact qualified lookup first; short-name lookup is a convenience
    // for scripts, just like the old engine's name resolution.
    by_name[objects[index].name] = index;
    if (parent >= 0) objects[parent].children.push_back(index);

    const Json children = source.value("children", Json::array());
    if (children.is_array()) {
      for (const auto& child : children) add_object(child, index, objects[index].full_name);
    }
    return index;
  }

  void parse_script(Object& object, const std::string& code) {
    std::istringstream stream(code);
    std::string line;
    std::string current_event;
    while (std::getline(stream, line)) {
      if (!line.empty() && line.back() == '\r') line.pop_back();
      int indent = 0;
      while (indent < static_cast<int>(line.size()) && line[indent] == ' ') ++indent;
      auto body = trim(line);
      if (body.empty() || body[0] == '#') continue;
      const auto comment = findOutsideQuotes(body, " #");
      if (comment != std::string::npos) body = trim(body.substr(0, comment));
      if (body.rfind("on ", 0) == 0 && body.back() == ':') {
        current_event = trim(body.substr(3, body.size() - 4));
        if (current_event == "run") current_event = "run";
        if (current_event == "tick") current_event = "tick";
        object.handlers[current_event] = Handler{};
        continue;
      }
      if (current_event.empty()) continue;
      object.handlers[current_event].lines.push_back({indent, body});
    }
  }

  void rebuild_world(int index, double parent_x, double parent_y, double parent_rot,
                     bool parent_visible) {
    Object& object = objects[index];
    const double radians = parent_rot * 3.14159265358979323846 / 180.0;
    // In this engine sX/sY are object dimensions, not multiplicative parent
    // scales. Keep child positions in local game units and compose only the
    // parent translation/rotation here. Full custom scale inheritance remains
    // a porting task; this avoids treating a 100px parent as a 100x scale.
    const double lx = object.x;
    const double ly = object.y;
    object.world_x = parent_x + lx * std::cos(radians) - ly * std::sin(radians);
    object.world_y = parent_y + lx * std::sin(radians) + ly * std::cos(radians);
    object.world_rot = parent_rot + object.rot;
    object.world_sx = object.sx;
    object.world_sy = object.sy;
    object.world_visible = parent_visible && object.visible;
    for (const int child : object.children) {
      rebuild_world(child, object.world_x, object.world_y, object.world_rot,
                    object.world_visible);
    }
  }

  void refresh_world() {
    for (int i = 0; i < static_cast<int>(objects.size()); ++i) {
      if (objects[i].parent < 0) rebuild_world(i, 0, 0, 0, true);
    }
  }

  int find_object(const std::string& name) const {
    const auto found = by_name.find(name);
    if (found != by_name.end()) return found->second;
    const auto id = by_id.find(name);
    return id == by_id.end() ? -1 : id->second;
  }

  Json variable(const Object& object, const std::string& name) const {
    if (name.rfind("g.", 0) == 0) {
      const auto found = globals.find(name.substr(2));
      return found == globals.end() ? Json(nullptr) : found->second;
    }
    if (name.rfind("self.", 0) == 0) {
      const auto property = name.substr(5);
      if (property == "x") return object.x;
      if (property == "y") return object.y;
      if (property == "world_x") return object.world_x;
      if (property == "world_y") return object.world_y;
      if (property == "rot" || property == "rotation") return object.rot;
      if (property == "vx") return object.vx;
      if (property == "vy") return object.vy;
      if (property == "vrot") return object.vrot;
      if (property == "visible") return object.visible;
      if (property == "name") return object.name;
      if (property == "id") return object.id;
    }
    if (name == "delta_time" || name == "dt") return delta_seconds;
    if (name == "fixed_delta_time") return fixed_delta;
    if (name == "time" || name == "time_seconds") return current_time_ms / 1000.0;
    if (name == "frame" || name == "frame_count") return frame_number;
    if (name == "pointer_down" || name == "mouse_down") return pointer.down;
    if (name == "pointer_x" || name == "mouse_x") return pointer.x;
    if (name == "pointer_y" || name == "mouse_y") return pointer.y;
    if (name == "pointer_pressed") return pointer.pressed;
    if (name == "pointer_released") return pointer.released;
    const auto local = object.locals.find(name);
    if (local != object.locals.end()) return local->second;
    const auto global = globals.find(name);
    return global == globals.end() ? Json(nullptr) : global->second;
  }

  static bool truthy(const Json& value) {
    if (value.is_null()) return false;
    if (value.is_boolean()) return value.get<bool>();
    if (value.is_number()) return value.get<double>() != 0;
    if (value.is_string()) return !value.get<std::string>().empty();
    return !value.empty();
  }

  static std::string scalar_string(const Json& value) {
    if (value.is_null()) return "";
    if (value.is_string()) return value.get<std::string>();
    if (value.is_boolean()) return value.get<bool>() ? "true" : "false";
    return value.dump();
  }

  static double numeric_value(const Json& value, double fallback = 0.0) {
    try {
      if (value.is_number()) return value.get<double>();
      if (value.is_boolean()) return value.get<bool>() ? 1.0 : 0.0;
      if (value.is_string()) return std::stod(value.get<std::string>());
    } catch (...) {}
    return fallback;
  }

  static std::string normalize_key(std::string key) {
    key = lower(trim(std::move(key)));
    if (key == " ") key = "space";
    if (key == "spacebar") key = "space";
    if (key == "arrowleft") key = "left";
    if (key == "arrowright") key = "right";
    if (key == "arrowup") key = "up";
    if (key == "arrowdown") key = "down";
    if (key == "escape") key = "esc";
    for (auto& c : key) {
      const auto u = static_cast<unsigned char>(c);
      if (!std::isalnum(u) && c != '_') c = '_';
    }
    return key;
  }

  Json eval_value(Object& object, std::string expression) {
    expression = trim(expression);
    while (expression.size() >= 2 && expression.front() == '(' && expression.back() == ')') {
      expression = trim(expression.substr(1, expression.size() - 2));
    }
    if (expression.empty()) return nullptr;
    const auto lowered = lower(expression);
    if (lowered == "true") return true;
    if (lowered == "false") return false;
    if (lowered == "none" || lowered == "null") return nullptr;
    std::string quoted;
    if (parseQuoted(expression, quoted)) return quoted;

    if (!expression.empty() && expression.back() == ']') {
      const auto bracket = expression.rfind('[');
      if (bracket != std::string::npos) {
        const Json container = eval_value(object, expression.substr(0, bracket));
        const Json key = eval_value(object, expression.substr(bracket + 1, expression.size() - bracket - 2));
        if (container.is_object()) {
          const std::string property = scalar_string(key);
          return container.contains(property) ? container[property] : Json(nullptr);
        }
        if (container.is_array()) {
          const auto index = static_cast<std::size_t>(std::max(0.0, numeric_value(key, -1.0)));
          return index < container.size() ? container[index] : Json(nullptr);
        }
      }
    }

    char* end = nullptr;
    const double parsed = std::strtod(expression.c_str(), &end);
    if (end && end != expression.c_str() && *end == '\0') return parsed;

    const auto open = expression.find('(');
    if (open != std::string::npos && expression.back() == ')') {
      const auto fn = trim(expression.substr(0, open));
      const auto args = splitArgs(expression.substr(open + 1, expression.size() - open - 2));
      const auto arg_value = [&](std::size_t index) -> Json {
        return index < args.size() ? eval_value(object, args[index]) : Json(nullptr);
      };
      const auto arg_number = [&](std::size_t index, double fallback = 0.0) -> double {
        return numeric_value(arg_value(index), fallback);
      };
      if (fn == "key_down" || fn == "key_pressed" || fn == "key_released") {
        const auto& keys = fn == "key_down" ? keys_down : (fn == "key_pressed" ? keys_pressed : keys_released);
        if (args.empty()) return !keys.empty();
        const std::string key = normalize_key(scalar_string(arg_value(0)));
        return keys.find(key) != keys.end();
      }
      if (fn == "pointer_down" || fn == "mouse_down") return pointer.down;
      if (fn == "pointer_pressed" || fn == "mouse_pressed") return pointer.pressed;
      if (fn == "pointer_released" || fn == "mouse_released") return pointer.released;
      if (fn == "pointer_x" || fn == "mouse_x") return pointer.x;
      if (fn == "pointer_y" || fn == "mouse_y") return pointer.y;
      if (fn == "get_position_x") return object.world_x;
      if (fn == "get_position_y") return object.world_y;
      if (fn == "get_velocity_x" || fn == "velocity_x") return object.vx;
      if (fn == "get_velocity_y" || fn == "velocity_y") return object.vy;
      if (fn == "get_velocity" || fn == "velocity") {
        if (!args.empty()) {
          const auto component = scalar_string(arg_value(0));
          if (component == "vx") return object.vx;
          if (component == "vy") return object.vy;
          if (component == "vrot") return object.vrot;
        }
        return Json{{"vx", object.vx}, {"vy", object.vy}, {"vrot", object.vrot}};
      }
      if (fn == "get_rotation" || fn == "rotation") return object.world_rot;
      if (fn == "get_text") return object.display_text;
      if (fn == "position") return Json{{"x", object.world_x}, {"y", object.world_y}};
      if (fn == "delta_time" || fn == "dt") return delta_seconds;
      if (fn == "time" || fn == "time_seconds") return current_time_ms / 1000.0;
      if (fn == "frame" || fn == "frame_count") return frame_number;
      if (fn == "str" || fn == "string") return scalar_string(arg_value(0));
      if (fn == "int") return std::trunc(arg_number(0));
      if (fn == "float" || fn == "number") return arg_number(0);
      if (fn == "bool") return truthy(arg_value(0));
      if (fn == "abs") return std::abs(arg_number(0));
      if (fn == "sqrt") return std::sqrt(std::max(0.0, arg_number(0)));
      if (fn == "sin") return std::sin(arg_number(0));
      if (fn == "cos") return std::cos(arg_number(0));
      if (fn == "tan") return std::tan(arg_number(0));
      if (fn == "floor") return std::floor(arg_number(0));
      if (fn == "ceil") return std::ceil(arg_number(0));
      if (fn == "round") return std::round(arg_number(0));
      if (fn == "min" || fn == "max") {
        if (args.empty()) return nullptr;
        double result = arg_number(0);
        for (std::size_t i = 1; i < args.size(); ++i) {
          result = fn == "min" ? std::min(result, arg_number(i)) : std::max(result, arg_number(i));
        }
        return result;
      }
      if (fn == "clamp") return std::clamp(arg_number(0), arg_number(1), arg_number(2));
      if (fn == "len") {
        const Json value = arg_value(0);
        if (value.is_string()) return value.get<std::string>().size();
        if (value.is_array() || value.is_object()) return value.size();
        return 0;
      }
      if (fn == "get_var") {
        const auto name = scalar_string(arg_value(0));
        const auto found = globals.find(name);
        return found == globals.end() ? Json(nullptr) : found->second;
      }
      error = "C++ script VM: unsupported expression builtin '" + fn + "' on " + object.full_name;
      return nullptr;
    }

    const auto plus = findOutsideQuotes(expression, " + ");
    if (plus != std::string::npos) {
      const auto left = eval_value(object, expression.substr(0, plus));
      const auto right = eval_value(object, expression.substr(plus + 3));
      if (left.is_number() && right.is_number()) return left.get<double>() + right.get<double>();
      return scalar_string(left) + scalar_string(right);
    }
    const auto minus = findOutsideQuotes(expression, " - ");
    if (minus != std::string::npos) return numeric_value(eval_value(object, expression.substr(0, minus))) - numeric_value(eval_value(object, expression.substr(minus + 3)));
    const auto multiply = findOutsideQuotes(expression, " * ");
    if (multiply != std::string::npos) return numeric_value(eval_value(object, expression.substr(0, multiply))) * numeric_value(eval_value(object, expression.substr(multiply + 3)));
    const auto divide = findOutsideQuotes(expression, " / ");
    if (divide != std::string::npos) {
      const double denominator = numeric_value(eval_value(object, expression.substr(divide + 3)));
      return denominator == 0 ? 0.0 : numeric_value(eval_value(object, expression.substr(0, divide))) / denominator;
    }
    if (expression.size() > 1 && expression[0] == '-') return -numeric_value(eval_value(object, expression.substr(1)));
    return variable(object, expression);
  }

  bool eval_condition(Object& object, std::string expression) {
    expression = trim(expression);
    if (expression.size() >= 2 && expression.front() == '(' && expression.back() == ')') {
      return eval_condition(object, expression.substr(1, expression.size() - 2));
    }
    auto pos = findOutsideQuotes(expression, " or ");
    if (pos != std::string::npos) return eval_condition(object, expression.substr(0, pos)) || eval_condition(object, expression.substr(pos + 4));
    pos = findOutsideQuotes(expression, " || ");
    if (pos != std::string::npos) return eval_condition(object, expression.substr(0, pos)) || eval_condition(object, expression.substr(pos + 4));
    pos = findOutsideQuotes(expression, " and ");
    if (pos != std::string::npos) return eval_condition(object, expression.substr(0, pos)) && eval_condition(object, expression.substr(pos + 5));
    pos = findOutsideQuotes(expression, " && ");
    if (pos != std::string::npos) return eval_condition(object, expression.substr(0, pos)) && eval_condition(object, expression.substr(pos + 4));
    if (expression.rfind("not ", 0) == 0 || expression.rfind("!", 0) == 0) {
      const std::size_t offset = expression[0] == '!' ? 1 : 4;
      return !eval_condition(object, expression.substr(offset));
    }
    for (const std::string op : {"==", "!=", ">=", "<=", ">", "<"}) {
      pos = findOutsideQuotes(expression, op);
      if (pos == std::string::npos) continue;
      const Json left = eval_value(object, expression.substr(0, pos));
      const Json right = eval_value(object, expression.substr(pos + op.size()));
      if (left.is_number() && right.is_number()) {
        const double a = left.get<double>(), b = right.get<double>();
        if (op == "==") return a == b;
        if (op == "!=") return a != b;
        if (op == ">=") return a >= b;
        if (op == "<=") return a <= b;
        if (op == ">") return a > b;
        return a < b;
      }
      const std::string a = left.is_string() ? left.get<std::string>() : left.dump();
      const std::string b = right.is_string() ? right.get<std::string>() : right.dump();
      if (op == "==") return a == b;
      if (op == "!=") return a != b;
      if (op == ">=") return a >= b;
      if (op == "<=") return a <= b;
      if (op == ">") return a > b;
      return a < b;
    }
    return truthy(eval_value(object, expression));
  }

  void set_velocity(Object& object, const std::vector<std::string>& args, std::size_t offset = 0) {
    std::size_t positional = 0;
    for (std::size_t i = offset; i < args.size(); ++i) {
      const auto eq = findOutsideQuotes(args[i], "=");
      std::string key;
      Json value;
      if (eq != std::string::npos) {
        key = trim(args[i].substr(0, eq));
        value = eval_value(object, args[i].substr(eq + 1));
      } else {
        key = positional == 0 ? "vx" : (positional == 1 ? "vy" : "vrot");
        value = eval_value(object, args[i]);
        ++positional;
      }
      const double numeric = numeric_value(value);
      if (key == "vx") object.vx = numeric;
      else if (key == "vy") object.vy = numeric;
      else if (key == "vrot") object.vrot = numeric;
    }
  }

  void execute_call(Object& self, const std::string& source) {
    const auto open = source.find('(');
    if (open == std::string::npos || source.back() != ')') return;
    const std::string fn = trim(source.substr(0, open));
    const auto args = splitArgs(source.substr(open + 1, source.size() - open - 2));
    if (fn == "velocity") {
      set_velocity(self, args);
      return;
    }
    if (fn == "velocity_obj" || fn == "velocity_obj_by_id") {
      if (args.empty()) return;
      const Json target = eval_value(self, args[0]);
      const int index = find_object(target.is_string() ? target.get<std::string>() : target.dump());
      if (index >= 0) set_velocity(objects[index], args, 1);
      return;
    }
    if (fn == "position") {
      std::vector<std::string> position_args = args;
      for (auto& arg : position_args) {
        const auto eq = findOutsideQuotes(arg, "=");
        if (eq != std::string::npos) {
          const auto key = trim(arg.substr(0, eq));
          const double val = numeric_value(eval_value(self, arg.substr(eq + 1)));
          if (key == "x") self.x = val;
          else if (key == "y") self.y = val;
        }
      }
      if (!position_args.empty() && findOutsideQuotes(position_args[0], "=") == std::string::npos) self.x = numeric_value(eval_value(self, position_args[0]));
      if (position_args.size() > 1 && findOutsideQuotes(position_args[1], "=") == std::string::npos) self.y = numeric_value(eval_value(self, position_args[1]));
      return;
    }
    if (fn == "position_obj" && args.size() >= 2) {
      const Json target = eval_value(self, args[0]);
      const int index = find_object(target.is_string() ? target.get<std::string>() : target.dump());
      if (index >= 0) {
        for (std::size_t i = 1; i < args.size(); ++i) {
          const auto eq = findOutsideQuotes(args[i], "=");
          if (eq == std::string::npos) continue;
          const auto key = trim(args[i].substr(0, eq));
          const auto value = eval_value(self, args[i].substr(eq + 1));
          if (key == "x" && value.is_number()) objects[index].x = value.get<double>();
          if (key == "y" && value.is_number()) objects[index].y = value.get<double>();
        }
      }
      return;
    }
    if (fn == "set_var" && args.size() >= 2) {
      const Json key = eval_value(self, args[0]);
      if (key.is_string()) globals[key.get<std::string>()] = eval_value(self, args[1]);
      return;
    }
    if (fn == "set_text") {
      if (!args.empty()) self.display_text = scalar_string(eval_value(self, args[0]));
      return;
    }
    if (fn == "set_text_obj" || fn == "set_text_obj_by_id") {
      if (args.size() < 2) return;
      const std::string target_name = scalar_string(eval_value(self, args[0]));
      const int index = find_object(target_name);
      if (index >= 0) objects[index].display_text = scalar_string(eval_value(self, args[1]));
      return;
    }
    if (fn == "hide") { self.visible = false; return; }
    if (fn == "show") { self.visible = true; return; }
    if (fn == "set_visible" && !args.empty()) { self.visible = truthy(eval_value(self, args[0])); return; }
    if (fn == "set_visible_obj" && args.size() >= 2) {
      const int index = find_object(scalar_string(eval_value(self, args[0])));
      if (index >= 0) objects[index].visible = truthy(eval_value(self, args[1]));
      return;
    }
    if (fn == "set_opacity" && !args.empty()) { self.opacity = std::clamp(numeric_value(eval_value(self, args[0])), 0.0, 1.0); return; }
    if ((fn == "set_rotation" || fn == "rotation") && !args.empty()) { self.rot = numeric_value(eval_value(self, args[0])); return; }
    if (fn == "set_color" && !args.empty()) { self.color = scalar_string(eval_value(self, args[0])); return; }
    if ((fn == "load_scene" || fn == "change_scene") && !args.empty()) {
      pending_scene_id = scalar_string(eval_value(self, args[0]));
      return;
    }
    if (fn == "say" || fn == "print" || fn == "print_debug") {
      if (!args.empty()) event_log.push_back(eval_value(self, args[0]).dump());
      return;
    }
    // Fail closed instead of silently asking the JS runner to execute an
    // unported command. The legacy interpreter remains intact as reference.
    error = "C++ script VM: unsupported builtin '" + fn + "' on " + self.full_name;
  }

  void execute_statement(Object& object, const std::string& source) {
    std::size_t eq = std::string::npos;
    std::string assignment_op;
    for (const std::string op : {"+=", "-=", "*=", "/="}) {
      eq = findOutsideQuotes(source, op);
      if (eq != std::string::npos) { assignment_op = op; break; }
    }
    if (eq == std::string::npos) {
      eq = findOutsideQuotes(source, "=");
      if (eq != std::string::npos && eq + 1 < source.size() && source[eq + 1] == '=') eq = std::string::npos;
      if (eq != std::string::npos && eq > 0 && (source[eq - 1] == '=' || source[eq - 1] == '!' || source[eq - 1] == '<' || source[eq - 1] == '>')) eq = std::string::npos;
      if (eq != std::string::npos) assignment_op = "=";
    }
    if (eq != std::string::npos) {
      const std::string lhs = trim(source.substr(0, eq));
      const std::size_t rhs_start = eq + assignment_op.size();
      const Json rhs = eval_value(object, source.substr(rhs_start));
      Json value = rhs;
      if (assignment_op != "=") {
        Json current = nullptr;
        if (lhs.rfind("g.", 0) == 0) {
          const auto it = globals.find(lhs.substr(2));
          if (it != globals.end()) current = it->second;
        } else {
          const auto it = object.locals.find(lhs);
          if (it != object.locals.end()) current = it->second;
        }
        const double a = numeric_value(current), b = numeric_value(rhs);
        if (assignment_op == "+=" && (current.is_string() || rhs.is_string())) value = scalar_string(current) + scalar_string(rhs);
        else if (assignment_op == "+=") value = a + b;
        else if (assignment_op == "-=") value = a - b;
        else if (assignment_op == "*=") value = a * b;
        else if (assignment_op == "/=") value = b == 0 ? 0.0 : a / b;
      }
      if (lhs.rfind("g.", 0) == 0) globals[lhs.substr(2)] = value;
      else object.locals[lhs] = value;
      return;
    }
    if (source.find('(') != std::string::npos && source.back() == ')') execute_call(object, source);
  }

  void execute_block(Object& object, const std::vector<ScriptLine>& lines, std::size_t& cursor, int indent) {
    while (cursor < lines.size()) {
      const auto line = lines[cursor];
      if (line.indent < indent) return;
      if (line.indent > indent) { ++cursor; continue; }
      if (line.source.rfind("if ", 0) == 0 && line.source.back() == ':') {
        const std::string condition = trim(line.source.substr(3, line.source.size() - 4));
        ++cursor;
        const int body_indent = cursor < lines.size() && lines[cursor].indent > indent ? lines[cursor].indent : indent + 4;
        if (eval_condition(object, condition)) {
          execute_block(object, lines, cursor, body_indent);
          while (cursor < lines.size() && lines[cursor].indent > indent) ++cursor;
          if (cursor < lines.size() && lines[cursor].indent == indent && lines[cursor].source.rfind("else:", 0) == 0) {
            ++cursor;
            while (cursor < lines.size() && lines[cursor].indent > indent) ++cursor;
          }
        } else {
          while (cursor < lines.size() && lines[cursor].indent > indent) ++cursor;
          if (cursor < lines.size() && lines[cursor].indent == indent && lines[cursor].source.rfind("else:", 0) == 0) {
            ++cursor;
            const int else_indent = cursor < lines.size() && lines[cursor].indent > indent ? lines[cursor].indent : indent + 4;
            execute_block(object, lines, cursor, else_indent);
          }
        }
        continue;
      }
      if (line.source == "else:") { ++cursor; return; }
      execute_statement(object, line.source);
      ++cursor;
      if (!error.empty()) return;
    }
  }

  void dispatch(const std::string& event, int only_object = -1) {
    if (!error.empty()) return;
    const std::size_t begin = only_object >= 0 ? static_cast<std::size_t>(only_object) : 0;
    const std::size_t end = only_object >= 0 ? std::min(objects.size(), begin + 1) : objects.size();
    for (std::size_t i = begin; i < end; ++i) {
      auto& object = objects[i];
      const auto found = object.handlers.find(event);
      if (found == object.handlers.end()) continue;
      std::size_t cursor = 0;
      if (!found->second.lines.empty()) execute_block(object, found->second.lines, cursor, found->second.lines.front().indent);
      if (!error.empty()) return;
    }
  }

  void dispatch_aliases(int object_index, const std::vector<std::string>& names) {
    for (const auto& name : names) {
      dispatch(name, object_index);
      if (!error.empty()) return;
    }
  }

  void clear_input_edges() {
    keys_pressed.clear();
    keys_released.clear();
    pointer.pressed = false;
    pointer.released = false;
    pointer.moved = false;
    for (const auto& name : {"_keysPressed", "_keysReleased"}) {
      auto found = globals.find(name);
      if (found != globals.end() && found->second.is_object()) {
        for (auto it = found->second.begin(); it != found->second.end(); ++it) it.value() = false;
      }
    }
  }

  struct Bounds { double l, r, t, b; };
  Bounds bounds(const Object& object) const {
    const double width = std::max(5.0, object.collider_width > 0 ? object.collider_width : object.sx);
    const double height = std::max(5.0, object.collider_height > 0 ? object.collider_height : object.sy);
    const double half_w = width * 0.5;
    const double half_h = height * 0.5;
    const double cx = object.world_x + object.offset_x;
    const double cy = object.world_y + object.offset_y;
    return {cx - half_w, cx + half_w, cy - half_h, cy + half_h};
  }

  int hit_test(double x, double y) const {
    int target = -1;
    double top_z = -std::numeric_limits<double>::infinity();
    for (int i = 0; i < static_cast<int>(objects.size()); ++i) {
      const auto& object = objects[i];
      if (!object.world_visible || object.opacity <= 0) continue;
      const double radians = object.world_rot * 3.14159265358979323846 / 180.0;
      const double half_w = (std::abs(std::cos(radians)) * std::abs(object.world_sx) +
                             std::abs(std::sin(radians)) * std::abs(object.world_sy)) * 0.5;
      const double half_h = (std::abs(std::sin(radians)) * std::abs(object.world_sx) +
                             std::abs(std::cos(radians)) * std::abs(object.world_sy)) * 0.5;
      if (x < object.world_x - half_w || x > object.world_x + half_w ||
          y < object.world_y - half_h || y > object.world_y + half_h) continue;
      if (object.z > top_z || (object.z == top_z && i > target)) {
        target = i;
        top_z = object.z;
      }
    }
    return target;
  }

  void dispatch_touch(int target, const std::string& phase) {
    if (target < 0) return;
    if (phase == "down") {
      dispatch_aliases(target, {"touch", "touch_down", "touchdown", "click", "tap", "press",
                                "obj_touch", "obj_touch(\"down\")", "obj_touch('down')", "pointer_down"});
    } else if (phase == "move") {
      dispatch_aliases(target, {"touch_move", "touchmove", "obj_touch_move", "obj_touch(\"move\")",
                                "obj_touch('move')", "pointer_move"});
    } else {
      dispatch_aliases(target, {"touch_up", "touchup", "obj_touch_up", "obj_touch(\"up\")",
                                "obj_touch('up')", "pointer_up"});
    }
  }

  void integrate(double dt) {
    for (auto& object : objects) {
      object.grounded = false;
      object.ground_id.clear();
      object.ground_normal_y = 0;
      if (object.has_rigidbody && object.dynamic) {
        // === SLEEP CHECK (ported from applyDynamicForces) ===
        const bool awake_vel = std::abs(object.vx) > kSleepLinearTol ||
                               std::abs(object.vy) > kSleepLinearTol ||
                               std::abs(object.vrot) > kSleepAngularTol;
        if (object.asleep) {
          // External writes (script set velocity / apply force) exceed the
          // tolerance → wake. Otherwise stay frozen: no gravity, no motion.
          if (awake_vel) {
            object.asleep = false;
            object.sleep_time = 0;
            object.still_time = 0;
          } else {
            continue;
          }
        }
        // === POSITION-STILLNESS TRACKING (sleep criterion #2) ===
        // A single-pass solver leaves O(gravity·dt) residual velocities that
        // ping-pong between stacked bodies forever — invisible, but above the
        // velocity sleep tolerance. A grounded body whose transform stays
        // within a ±0.5px window for kSleepDelay seconds also sleeps.
        if (object.grounded) {
          const double rx = object.has_still_ref ? object.still_ref_x : object.x;
          const double ry = object.has_still_ref ? object.still_ref_y : object.y;
          const double rr = object.has_still_ref ? object.still_ref_rot : object.rot;
          const double pos_delta = std::abs(object.x - rx) + std::abs(object.y - ry);
          const double rot_delta = std::abs(object.rot - rr);
          if (pos_delta < 0.5 && rot_delta < 0.25) {
            object.still_time += dt;
          } else {
            object.still_ref_x = object.x;
            object.still_ref_y = object.y;
            object.still_ref_rot = object.rot;
            object.still_time = 0;
          }
          object.has_still_ref = true;
        } else {
          object.still_time = 0;
          object.still_ref_x = object.x;
          object.still_ref_y = object.y;
          object.still_ref_rot = object.rot;
          object.has_still_ref = true;
        }
        const bool calm = !awake_vel && (object.grounded || object.gravity == 0.0);
        object.sleep_time = calm ? object.sleep_time + dt : 0.0;
        const bool pos_still = object.still_time >= kSleepDelay &&
                               std::abs(object.vx) < kResidVelTol &&
                               std::abs(object.vy) < kResidVelTol &&
                               std::abs(object.vrot) < kResidVelTol;
        if ((calm && object.sleep_time >= kSleepDelay) || pos_still) {
          object.asleep = true;
          object.sleep_time = 0;
          object.still_time = 0;
          object.vx = 0;
          object.vy = 0;
          object.vrot = 0;
          continue;  // frozen — skip gravity AND integration
        }
        object.vy += object.gravity * kWorldGravity * dt;
        object.vy = std::clamp(object.vy, -kTerminalVelocity, kTerminalVelocity);
        // === GROUNDED GRAVITY COMPENSATION (dt-variance / bounce fix) ===
        // Semi-implicit Euler sinks a resting body by vy·dt = g·dt² every
        // frame before the solver cancels the velocity; on slow frames that's
        // several px of penetration → corrective pops → endless micro-bounce.
        // A body standing on a near-flat surface skips this frame's gravity.
        if (object.vy > 0 && object.grounded && object.ground_normal_y >= 0.9) {
          object.vy = 0;
        }
        if (object.gravity == 0.0) object.vx *= std::pow(0.5, dt);
        if (object.freeze_rotation) object.vrot = 0;
        // === ANGULAR DAMPING (anti-rocking) ===
        if (object.vrot != 0.0) {
          const double per_frame = dt * 60.0;
          object.vrot *= std::pow(kAngDampAir, per_frame) *
                         (object.grounded ? std::pow(kAngDampGround, per_frame) : 1.0);
          if (std::abs(object.vrot) < 0.8) object.vrot = 0;
        }
      }
      object.x += object.vx * dt;
      object.y += object.vy * dt;
      object.rot += object.vrot * dt;
    }
    refresh_world();
  }

  void resolve_collisions() {
    contacts.clear();
    std::unordered_set<std::string> new_keys;
    for (int i = 0; i < static_cast<int>(objects.size()); ++i) {
      auto& a = objects[i];
      if (!a.has_rigidbody || !a.dynamic || !a.has_collider || a.sensor_type == 0) continue;
      for (int j = 0; j < static_cast<int>(objects.size()); ++j) {
        if (i == j) continue;
        auto& b = objects[j];
        if (!b.has_collider || (b.has_rigidbody && b.sensor_type == 0)) continue;
        if (b.has_rigidbody && b.dynamic && j < i) continue;
        // Polygon colliders are not yet ported to the C++ kernel — skip them
        // (unchanged legacy behaviour). Circle colliders ARE supported below;
        // before this fix the box-only gate silently dropped every pair that
        // involved a circle, so circle colliders never collided at runtime.
        if (a.collider_type == "polygon" || b.collider_type == "polygon") continue;
        const bool a_circle = a.collider_type == "circle";
        const bool b_circle = b.collider_type == "circle";
        const bool a_box = a.collider_type == "box";
        const bool b_box = b.collider_type == "box";
        if (!a_circle && !b_circle && !a_box && !b_box) continue;
        const bool sensor = a.sensor_type == 2 || (b.has_rigidbody && b.sensor_type == 2);
        const std::string key = a.id + "|" + b.id;
        if (a_circle || b_circle) {
          // Shape-aware circle contact, matching the TypeScript reference
          // engine (collisionMath.ts): circle-circle uses center distance,
          // circle-box uses the closest point on the box AABB.
          double nx = 0.0, ny = 0.0, overlap = 0.0;
          if (a_circle && b_circle) {
            const double r1 = std::max(5.0, a.collider_width > 0 ? a.collider_width : a.sx) * 0.5;
            const double r2 = std::max(5.0, b.collider_width > 0 ? b.collider_width : b.sx) * 0.5;
            const double c1x = a.world_x + a.offset_x, c1y = a.world_y + a.offset_y;
            const double c2x = b.world_x + b.offset_x, c2y = b.world_y + b.offset_y;
            const double dx = c2x - c1x, dy = c2y - c1y;
            const double dist = std::sqrt(dx * dx + dy * dy);
            if (dist >= r1 + r2) continue;
            overlap = r1 + r2 - dist;
            if (dist > 1e-6) { nx = dx / dist; ny = dy / dist; }
            else { nx = 0.0; ny = 1.0; }
          } else {
            const Object& circle_obj = a_circle ? a : b;
            const Object& box_obj = a_circle ? b : a;
            const double r = std::max(5.0, circle_obj.collider_width > 0 ? circle_obj.collider_width : circle_obj.sx) * 0.5;
            const double ccx = circle_obj.world_x + circle_obj.offset_x;
            const double ccy = circle_obj.world_y + circle_obj.offset_y;
            const auto box_b = bounds(box_obj);
            const double px = std::clamp(ccx, box_b.l, box_b.r);
            const double py = std::clamp(ccy, box_b.t, box_b.b);
            double dx = ccx - px;
            double dy = ccy - py;
            const double dist = std::sqrt(dx * dx + dy * dy);
            if (dist > 1e-6) {
              if (dist >= r) continue;
              overlap = r - dist;
              dx /= dist; dy /= dist;
            } else {
              // Circle center inside the box: escape along the shallowest face.
              const double to_l = ccx - box_b.l, to_r = box_b.r - ccx;
              const double to_t = ccy - box_b.t, to_b = box_b.b - ccy;
              const double m = std::min(std::min(to_l, to_r), std::min(to_t, to_b));
              if (m >= r) continue;
              overlap = r + m;
              if (m == to_l) { dx = -1.0; dy = 0.0; }
              else if (m == to_r) { dx = 1.0; dy = 0.0; }
              else if (m == to_t) { dx = 0.0; dy = -1.0; }
              else { dx = 0.0; dy = 1.0; }
            }
            // (dx, dy) points from the box surface toward the circle center.
            // Convention: normal points FROM a TO b (a is pushed along -n).
            if (a_circle) { nx = -dx; ny = -dy; }
            else { nx = dx; ny = dy; }
          }
          contacts.push_back({i, j, nx, ny, overlap, sensor, key});
          new_keys.insert(key);
          if (sensor) continue;
          if (overlap > kPositionSlop) {
            const double correction = overlap - kPositionSlop;
            if (a.parent < 0) {
              a.x -= nx * correction;
              a.y -= ny * correction;
            }
          }
          const double rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
          if (rel > 0) {
            const double impulse = (1.0 + std::clamp(std::max(a.restitution, b.restitution), 0.0, 1.0)) * rel;
            a.vx -= impulse * nx;
            a.vy -= impulse * ny;
          }
          if (ny > 0.5) { a.grounded = true; a.ground_id = b.id; }
          continue;
        }
        const auto ba = bounds(a), bb = bounds(b);
        const double ox = std::min(ba.r, bb.r) - std::max(ba.l, bb.l);
        const double oy = std::min(ba.b, bb.b) - std::max(ba.t, bb.t);
        if (ox > 0 && std::abs(ba.b - bb.t) <= kContactSlop && ba.t < bb.t && a.vy >= 0) {
          contacts.push_back({i, j, 0, 1, 0, sensor, key});
          new_keys.insert(key);
          a.grounded = true;
          a.ground_id = b.id;
          if (!sensor && a.vy > 0) a.vy = -a.vy * std::max(0.0, std::max(a.restitution, b.restitution));
          continue;
        }
        if (!(ba.l < bb.r && ba.r > bb.l && ba.t < bb.b && ba.b > bb.t)) continue;
        const double nx = ox < oy ? (b.world_x >= a.world_x ? 1.0 : -1.0) : 0.0;
        const double ny = ox < oy ? 0.0 : (b.world_y >= a.world_y ? 1.0 : -1.0);
        const double overlap = std::min(ox, oy);
        contacts.push_back({i, j, nx, ny, overlap, sensor, key});
        new_keys.insert(key);
        if (sensor) continue;
        if (overlap > kPositionSlop) {
          const double correction = overlap - kPositionSlop;
          if (a.parent < 0) {
            a.x -= nx * correction;
            a.y -= ny * correction;
          }
        }
        const double rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
        if (rel > 0) {
          const double impulse = (1.0 + std::clamp(std::max(a.restitution, b.restitution), 0.0, 1.0)) * rel;
          a.vx -= impulse * nx;
          a.vy -= impulse * ny;
        }
        if (ny > 0.5) { a.grounded = true; a.ground_id = b.id; }
      }
    }
    refresh_world();
    for (const auto& contact : contacts) {
      if (contact.a < 0 || contact.b < 0 || contact.a >= static_cast<int>(objects.size()) || contact.b >= static_cast<int>(objects.size())) continue;
      if (previous_contact_keys.find(contact.key) == previous_contact_keys.end()) {
        dispatch("collision_enter", contact.a);
        dispatch("collision_enter", contact.b);
      }
      if (error.empty()) {
        dispatch("collision_stay", contact.a);
        dispatch("collision_stay", contact.b);
      }
      if (!error.empty()) return;
    }
    for (const auto& previous : previous_contacts) {
      if (new_keys.find(previous.key) != new_keys.end()) continue;
      if (previous.a >= 0 && previous.a < static_cast<int>(objects.size())) dispatch("collision_exit", previous.a);
      if (error.empty() && previous.b >= 0 && previous.b < static_cast<int>(objects.size())) dispatch("collision_exit", previous.b);
      if (!error.empty()) return;
    }
    previous_contact_keys.swap(new_keys);
    previous_contacts = contacts;
  }

  bool activate_scene(const std::string& requested_id, bool fire_events) {
    std::string resolved_id = requested_id;
    if (scenes_by_id.find(resolved_id) == scenes_by_id.end()) {
      const auto by_name = scene_ids_by_name.find(requested_id);
      if (by_name != scene_ids_by_name.end()) resolved_id = by_name->second;
    }
    const auto found = scenes_by_id.find(resolved_id);
    if (found == scenes_by_id.end()) {
      error = "C++ runtime: scene not found: " + requested_id;
      return false;
    }
    if (fire_events && resolved_id == scene_id) return false;
    if (fire_events) dispatch("scene_exit");
    if (!error.empty()) return false;

    objects.clear();
    by_id.clear();
    by_name.clear();
    contacts.clear();
    previous_contacts.clear();
    previous_contact_keys.clear();
    pointer.target = -1;
    scene_id = resolved_id;
    const auto root_objects = found->second.value("objects", Json::array());
    if (root_objects.is_array()) for (const auto& object : root_objects) add_object(object, -1, "");
    refresh_world();
    if (fire_events) {
      dispatch("load");
      if (error.empty()) dispatch("scene_enter");
    }
    return true;
  }

  bool activate_pending_scene() {
    if (pending_scene_id.empty()) return false;
    const auto requested = pending_scene_id;
    pending_scene_id.clear();
    return activate_scene(requested, true);
  }

  void resolve_tree(const Json& project, std::string& selected_scene) {
    game_project = project;
    const auto scenes = project.value("scenes", Json::array());
    const auto settings = project.value("gameSettings", Json::object());
    std::string startup = text(settings, "startupSceneId");
    scenes_by_id.clear();
    scene_ids_by_name.clear();
    if (scenes.is_array()) {
      for (const auto& candidate : scenes) {
        if (!candidate.is_object()) continue;
        const auto id = text(candidate, "id");
        if (id.empty()) continue;
        scenes_by_id[id] = candidate;
        const auto name = text(candidate, "name");
        if (!name.empty()) scene_ids_by_name[name] = id;
      }
      if (scenes_by_id.empty() && !scenes.empty()) {
        const auto& candidate = scenes[0];
        const auto id = text(candidate, "id", "scene-0");
        scenes_by_id[id] = candidate;
        startup = id;
      }
    }
    if (startup.empty() && scenes.is_array() && !scenes.empty()) {
      startup = text(scenes[0], "id");
    }
    if (startup.empty() && !scenes_by_id.empty()) startup = scenes_by_id.begin()->first;
    if (scenes_by_id.find(startup) == scenes_by_id.end()) {
      const auto by_name = scene_ids_by_name.find(startup);
      if (by_name != scene_ids_by_name.end()) startup = by_name->second;
      else if (!scenes_by_id.empty()) startup = scenes_by_id.begin()->first;
    }
    if (scenes_by_id.empty()) throw std::runtime_error("C++ runner: project has no scene");
    const auto quality = number(project.value("engineSettings", Json::object()), "graphicsQuality", 1);
    low_quality = quality == 0;
    if (!activate_scene(startup, false)) throw std::runtime_error(error.empty() ? "C++ runner: could not activate startup scene" : error);
    selected_scene = scene_id;
  }
};

Runtime::Runtime() : impl_(std::make_unique<Impl>()) {}
Runtime::~Runtime() = default;
Runtime::Runtime(Runtime&&) noexcept = default;
Runtime& Runtime::operator=(Runtime&&) noexcept = default;

bool Runtime::load(std::string_view package_json) {
  auto& impl = *impl_;
  impl = Impl{};
  try {
    const Json parsed = Json::parse(package_json.begin(), package_json.end());
    Json project = parsed.contains("project") ? parsed["project"] : parsed;
    if (number(parsed, "_c", 0) == 1) Impl::decompress_project_defaults(project);
    std::string selected_scene;
    impl.resolve_tree(project, selected_scene);
    impl.is_loaded = true;
    impl.dispatch("run");
    if (impl.error.empty()) impl.activate_pending_scene();
    impl.refresh_world();
    return impl.error.empty();
  } catch (const std::exception& ex) {
    impl.error = ex.what();
    impl.is_loaded = false;
    return false;
  }
}

void Runtime::key_event(std::string_view key, bool down) {
  auto& impl = *impl_;
  const std::string raw(key);
  const std::string value = Impl::normalize_key(raw);
  if (down) {
    if (!impl.keys_down.insert(value).second) return;
    impl.keys_pressed.insert(value);
    if (!impl.globals["_keysDown"].is_object()) impl.globals["_keysDown"] = Json::object();
    if (!impl.globals["_keysPressed"].is_object()) impl.globals["_keysPressed"] = Json::object();
    impl.globals["_keysDown"][value] = true;
    impl.globals["_keysPressed"][value] = true;
    impl.globals["_lastKeyName"] = value;
    impl.globals["_lastKeyRaw"] = raw;
    impl.globals["_lastKeyType"] = "down";
    impl.globals["key_" + value] = true;
    impl.dispatch("key");
    if (impl.error.empty()) impl.dispatch("key_down");
  } else {
    impl.keys_down.erase(value);
    impl.keys_released.insert(value);
    if (!impl.globals["_keysDown"].is_object()) impl.globals["_keysDown"] = Json::object();
    if (!impl.globals["_keysReleased"].is_object()) impl.globals["_keysReleased"] = Json::object();
    impl.globals["_keysDown"][value] = false;
    impl.globals["_keysReleased"][value] = true;
    impl.globals["_lastKeyName"] = value;
    impl.globals["_lastKeyRaw"] = raw;
    impl.globals["_lastKeyType"] = "up";
    impl.globals["key_" + value] = false;
    impl.dispatch("key");
    if (impl.error.empty()) impl.dispatch("key_up");
  }
}

void Runtime::pointer_event(std::string_view kind, double x, double y, int pointer_id) {
  auto& impl = *impl_;
  auto& pointer = impl.pointer;
  const std::string event(kind);
  const bool was_down = pointer.down;
  pointer.last_kind = event;
  pointer.x = x;
  pointer.y = y;
  pointer.id = pointer_id;
  pointer.moved = event == "move";

  if (event == "down") {
    pointer.pressed = !was_down;
    pointer.down = true;
    if (pointer.pressed) {
      pointer.target = impl.hit_test(x, y);
      impl.globals["pointer_x"] = x;
      impl.globals["pointer_y"] = y;
      impl.dispatch("screen_touch");
      impl.dispatch("screen_touch_down");
      impl.dispatch_touch(pointer.target, "down");
    }
  } else if (event == "move") {
    if (pointer.down) {
      impl.globals["pointer_x"] = x;
      impl.globals["pointer_y"] = y;
      impl.dispatch("screen_touch_move");
      impl.dispatch_touch(pointer.target >= 0 ? pointer.target : impl.hit_test(x, y), "move");
    }
  } else if (event == "up" || event == "cancel") {
    pointer.released = was_down;
    pointer.down = false;
    if (was_down) {
      impl.globals["pointer_x"] = x;
      impl.globals["pointer_y"] = y;
      impl.dispatch("screen_touch_up");
      impl.dispatch_touch(pointer.target >= 0 ? pointer.target : impl.hit_test(x, y), "up");
    }
    pointer.target = -1;
  }
}

bool Runtime::frame(double timestamp_ms) {
  auto& impl = *impl_;
  if (!impl.is_loaded || !impl.error.empty()) return false;
  const double target = impl.low_quality ? 1000.0 / 30.0 : 1000.0 / 120.0;
  if (impl.last_frame_ms > 0 && timestamp_ms - impl.last_frame_ms < target - 1.0) return false;
  const double raw_dt = impl.last_tick_ms > 0 ? (timestamp_ms - impl.last_tick_ms) / 1000.0 : target / 1000.0;
  const double dt = std::clamp(raw_dt, 1.0 / 240.0, 1.0 / 15.0);
  impl.last_tick_ms = timestamp_ms;
  impl.last_frame_ms = timestamp_ms;
  impl.current_time_ms = timestamp_ms;
  impl.delta_seconds = dt;
  impl.fixed_delta = impl.low_quality ? 1.0 / 30.0 : 1.0 / 60.0;

  if (impl.activate_pending_scene()) {
    if (!impl.error.empty()) return false;
    ++impl.frame_number;
    impl.clear_input_edges();
    impl.refresh_world();
    return true;
  }
  if (!impl.error.empty()) return false;

  impl.dispatch("tick");
  if (!impl.error.empty()) return false;
  if (impl.activate_pending_scene()) {
    if (!impl.error.empty()) return false;
    ++impl.frame_number;
    impl.clear_input_edges();
    impl.refresh_world();
    return true;
  }
  impl.integrate(dt);
  impl.resolve_collisions();
  if (!impl.error.empty()) return false;
  if (impl.activate_pending_scene()) {
    if (!impl.error.empty()) return false;
    ++impl.frame_number;
    impl.clear_input_edges();
    impl.refresh_world();
    return true;
  }
  ++impl.frame_number;
  impl.clear_input_edges();
  impl.refresh_world();
  return true;
}

std::string Runtime::snapshot() const {
  const auto& impl = *impl_;
  Json snapshot;
  snapshot["frame"] = impl.frame_number;
  snapshot["timeMs"] = impl.current_time_ms;
  snapshot["delta"] = impl.delta_seconds;
  snapshot["fixedDelta"] = impl.fixed_delta;
  snapshot["sceneId"] = impl.scene_id;
  snapshot["objects"] = Json::array();
  for (const auto& object : impl.objects) {
    snapshot["objects"].push_back({
      {"id", object.id}, {"name", object.name}, {"parent", object.parent},
      {"x", object.world_x}, {"y", object.world_y}, {"localX", object.x}, {"localY", object.y},
      {"rot", object.world_rot}, {"sX", object.world_sx}, {"sY", object.world_sy},
      {"z", object.z}, {"opacity", object.opacity}, {"visible", object.world_visible},
      {"color", object.color}, {"assetUrl", object.asset_url}, {"text", object.display_text},
      {"stretch", object.stretch}, {"tile", object.tile}, {"tint", object.tint},
      {"tileScale", object.tile_scale}, {"tileOffsetX", object.tile_offset_x}, {"tileOffsetY", object.tile_offset_y},
      {"vx", object.vx}, {"vy", object.vy}, {"vrot", object.vrot},
      {"grounded", object.grounded}, {"groundId", object.ground_id},
      {"type", object.type}
    });
  }
  snapshot["contacts"] = Json::array();
  for (const auto& contact : impl.contacts) {
    snapshot["contacts"].push_back({
      {"key", contact.key}, {"aId", impl.objects[contact.a].id}, {"bId", impl.objects[contact.b].id},
      {"normalX", contact.nx}, {"normalY", contact.ny}, {"overlap", contact.overlap}, {"sensor", contact.sensor}
    });
  }
  snapshot["globals"] = impl.globals;
  snapshot["eventLog"] = impl.event_log;
  return snapshot.dump();
}

std::string Runtime::last_error() const { return impl_->error; }
bool Runtime::loaded() const { return impl_->is_loaded; }

}  // namespace standalone_cpp
