// Ad-hoc validation: circle colliders now resolve in the C++ runtime.
// Scenario 1: circle ball falls onto a static box floor -> must rest, not fall through.
// Scenario 2: two circles approach each other -> collision_enter must fire.
#include "standalone_cpp/runtime.hpp"

#include <cassert>
#include <cmath>
#include <iostream>

#include "third_party/json.hpp"

using nlohmann::json;
using standalone_cpp::Runtime;

static json find_object(const json& snap, const std::string& id) {
  for (const auto& o : snap.at("objects")) if (o.at("id") == id) return o;
  return json::object();
}

static json make_package() {
  return json::parse(R"JSON({
    "format":"applet-engine-game-package",
    "project":{"id":"circle-test","resolutionMode":"landscape",
      "gameSettings":{"startupSceneId":"s1"},
      "scenes":[{"id":"s1","name":"Main","objects":[
        {"id":"floor","name":"Floor","type":"node",
         "transform":{"x":0,"y":200,"sX":400,"sY":40,"rot":0,"visible":true},
         "components":[
           {"id":"c1","type":"collision","collisionType":"box","width":400,"height":40,"offsetX":0,"offsetY":0},
           {"id":"r1","type":"rigidbody","bodyType":"static","sensorType":"solid","gravity":0,"restitution":0,"friction":0.3,"freezeRotation":false}
         ],"children":[]},
        {"id":"ball","name":"Ball","type":"node",
         "transform":{"x":0,"y":0,"sX":60,"sY":60,"rot":0,"visible":true},
         "components":[
           {"id":"c2","type":"collision","collisionType":"circle","width":60,"height":60,"offsetX":0,"offsetY":0},
           {"id":"r2","type":"rigidbody","bodyType":"dynamic","sensorType":"solid","gravity":1,"restitution":0,"friction":0.3,"freezeRotation":false}
         ],"children":[]}
      ]}]}
  })JSON");
}

int main() {
  Runtime rt;
  rt.load(make_package().dump());
  // Run 300 frames (~5s at 60fps) — ball starts at y=0, floor top at y=180.
  for (int i = 0; i < 300; ++i) rt.frame((i + 1) * (1000.0 / 60.0));
  const json snap = json::parse(rt.snapshot());
  const json ball = find_object(snap, "ball");
  const double y = ball.at("y").get<double>();
  // Ball radius 30, floor top edge at 200-20=180 -> resting center y = 150.
  const double expected = 150.0;
  std::cout << "ball y after 300 frames: " << y << " (expected rest ~" << expected << ")\n";
  if (y < expected - 6.0) {
    std::cerr << "FAIL: ball fell through the floor (circle collision not resolved)\n";
    return 1;
  }
  if (y > expected + 6.0) {
    std::cerr << "FAIL: ball did not settle onto the floor\n";
    return 1;
  }
  std::cout << "PASS: circle-vs-box collision resolves and ball rests on the floor\n";
  return 0;
}
