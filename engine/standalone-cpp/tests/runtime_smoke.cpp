#include "standalone_cpp/runtime.hpp"

#include <cassert>
#include <cmath>
#include <iostream>
#include <string>

#include "third_party/json.hpp"

using nlohmann::json;
using standalone_cpp::Runtime;

static json find_object(const json& snapshot, const std::string& id) {
  for (const auto& object : snapshot.at("objects")) if (object.at("id") == id) return object;
  return json::object();
}

int main() {
  const std::string package = R"JSON({
    "format":"applet-engine-game-package",
    "project":{
      "id":"cpp-smoke","resolutionMode":"landscape",
      "gameSettings":{"startupSceneId":"scene-1"},
      "scenes":[{"id":"scene-1","name":"Main","objects":[
        {"id":"parent","name":"Parent","type":"node",
         "transform":{"x":10,"y":20,"sX":100,"sY":100,"rot":0,"visible":false},
         "components":[],"children":[
           {"id":"player","name":"Player","type":"node",
            "transform":{"x":5,"y":0,"sX":20,"sY":20,"rot":0,"visible":true},
            "components":[
              {"id":"rb","type":"rigidbody","bodyType":"dynamic","gravity":1,"mass":1,"sensorType":"solid"},
              {"id":"script","type":"script","useCode":true,
               "code":"on run:\n    velocity(vx=0)\non tick:\n    if key_down(\"ArrowRight\"):\n        velocity(vx=120)\n    else:\n        velocity(vx=0)"}
            ],"children":[]}
         ]},
        {"id":"floor","name":"Floor","type":"node",
         "transform":{"x":100,"y":120,"sX":300,"sY":20,"rot":0,"visible":true},
         "components":[
           {"id":"f-rb","type":"rigidbody","bodyType":"static","gravity":0,"mass":1,"sensorType":"solid"},
           {"id":"f-col","type":"collision","collisionType":"box","width":300,"height":20}
         ],"children":[]},
        {"id":"button","name":"Button","type":"node",
         "transform":{"x":300,"y":200,"sX":80,"sY":80,"rot":0,"visible":true,"z":5},
         "components":[
           {"id":"button-sprite","type":"sprite","assetUrl":"data:image/png;base64,smoke","color":"#ff00ff",
            "stretch":true,"tile":true,"tileScale":2.5,"tileOffsetX":3,"tileOffsetY":-4,"tint":true},
           {"id":"text","type":"text","text":"Tap me"},
           {"id":"button-script","type":"script","useCode":true,
            "code":"on touch:\n    g.clicks += 1\n    g.pointer_x = pointer_x()\n    if pointer_down():\n        g.pointer_seen = True\n    set_text(\"Clicked\")\non touch_up:\n    g.released = True\non obj_touch(\"down\"):\n    g.direct_event = True"}
         ],"children":[]}
      ]}]
    }
  })JSON";

  Runtime runtime;
  assert(runtime.load(package));
  auto snapshot = json::parse(runtime.snapshot());
  auto player = find_object(snapshot, "player");
  assert(player.at("visible") == false);  // parent visibility hides child
  assert(std::abs(player.at("x").get<double>() - 15.0) < 1e-9);  // hierarchy transform
  const auto button_initial = find_object(snapshot, "button");
  assert(button_initial.at("stretch") == true);
  assert(button_initial.at("tile") == true);
  assert(button_initial.at("tint") == true);
  assert(std::abs(button_initial.at("tileScale").get<double>() - 2.5) < 1e-9);
  assert(std::abs(button_initial.at("tileOffsetX").get<double>() - 3.0) < 1e-9);
  assert(std::abs(button_initial.at("tileOffsetY").get<double>() + 4.0) < 1e-9);

  runtime.key_event("ArrowRight", true);
  assert(runtime.frame(1000.0 / 120.0));
  snapshot = json::parse(runtime.snapshot());
  player = find_object(snapshot, "player");
  assert(std::abs(player.at("vx").get<double>() - 120.0) < 1e-9);  // C++ script + input
  assert(std::abs(player.at("x").get<double>() - 16.0) < 1e-7);   // C++ tick + movement

  runtime.key_event("ArrowRight", false);
  assert(runtime.frame(2.0 * 1000.0 / 120.0));
  snapshot = json::parse(runtime.snapshot());
  player = find_object(snapshot, "player");
  assert(std::abs(player.at("vx").get<double>()) < 1e-9);
  assert(snapshot.at("frame").get<int>() == 2);

  const std::string compressed_package = R"JSON({
    "format":"applet-engine-game-package","version":1,"_c":1,
    "project":{"scenes":[{"id":"compressed-scene","name":"Compressed","objects":[
      {"id":"default-object","name":"Default Object"},
      {"id":"hidden-parent","name":"Hidden Parent","transform":{"visible":false},
       "children":[{"id":"visible-child","name":"Visible Child","transform":{"visible":true}}]}
    ]}]}
  })JSON";
  Runtime compressed_runtime;
  assert(compressed_runtime.load(compressed_package));
  snapshot = json::parse(compressed_runtime.snapshot());
  const auto default_object = find_object(snapshot, "default-object");
  assert(default_object.at("sX") == 1);
  assert(default_object.at("sY") == 1);
  assert(default_object.at("opacity") == 1);
  assert(default_object.at("visible") == true);
  assert(find_object(snapshot, "hidden-parent").at("visible") == false);
  assert(find_object(snapshot, "visible-child").at("visible") == false);

  runtime.pointer_event("down", 300, 200, 7);
  snapshot = json::parse(runtime.snapshot());
  const auto button = find_object(snapshot, "button");
  assert(button.at("text") == "Clicked");
  assert(snapshot.at("globals").at("clicks") == 1);
  assert(snapshot.at("globals").at("pointer_x") == 300);
  assert(snapshot.at("globals").at("pointer_seen") == true);
  assert(snapshot.at("globals").at("direct_event") == true);
  runtime.pointer_event("up", 300, 200, 7);
  snapshot = json::parse(runtime.snapshot());
  assert(snapshot.at("globals").at("released") == true);

  const std::string scene_package = R"JSON({
    "format":"applet-engine-game-package","project":{
      "gameSettings":{"startupSceneId":"scene-a"},
      "scenes":[
        {"id":"scene-a","name":"Start","objects":[
          {"id":"switcher","name":"Switcher","transform":{"sX":10,"sY":10},
           "components":[{"id":"script","type":"script","useCode":true,
             "code":"on run:\n    load_scene(\"scene-b\")"}],"children":[]}
        ]},
        {"id":"scene-b","name":"Destination","objects":[
          {"id":"destination","name":"Destination","transform":{"sX":10,"sY":10},
           "components":[{"id":"script","type":"script","useCode":true,
             "code":"on load:\n    g.loaded = True\n    position(x=25)"}],"children":[]}
        ]}
      ]
    }
  })JSON";
  Runtime scene_runtime;
  assert(scene_runtime.load(scene_package));
  snapshot = json::parse(scene_runtime.snapshot());
  assert(snapshot.at("sceneId") == "scene-b");
  assert(find_object(snapshot, "destination").at("x") == 25);
  assert(snapshot.at("globals").at("loaded") == true);

  const std::string collision_package = R"JSON({
    "format":"applet-engine-game-package","project":{
      "gameSettings":{"startupSceneId":"collision-scene"},
      "scenes":[{"id":"collision-scene","name":"Collision","objects":[
        {"id":"player","name":"Player","transform":{"x":0,"y":0,"sX":10,"sY":10},
         "components":[
           {"id":"rb","type":"rigidbody","bodyType":"dynamic","gravity":1},
           {"id":"col","type":"collision","collisionType":"box","width":10,"height":10},
           {"id":"script","type":"script","useCode":true,
            "code":"on run:\n    g.enter = 0\n    g.stay = 0\n    g.exit = 0\non tick:\n    if key_down(\"ArrowRight\"):\n        position(x=100)\non collision_enter:\n    g.enter += 1\non collision_stay:\n    g.stay += 1\non collision_exit:\n    g.exit += 1"}
         ],"children":[]},
        {"id":"floor","name":"Floor","transform":{"x":0,"y":10,"sX":10,"sY":10},
         "components":[
           {"id":"floor-rb","type":"rigidbody","bodyType":"static","gravity":0},
           {"id":"floor-col","type":"collision","collisionType":"box","width":10,"height":10}
         ],"children":[]}
      ]}]}
  })JSON";
  Runtime collision_runtime;
  assert(collision_runtime.load(collision_package));
  assert(collision_runtime.frame(1000.0 / 120.0));
  snapshot = json::parse(collision_runtime.snapshot());
  assert(snapshot.at("globals").at("enter") == 1);
  assert(snapshot.at("globals").at("stay") == 1);
  assert(collision_runtime.frame(2.0 * 1000.0 / 120.0));
  snapshot = json::parse(collision_runtime.snapshot());
  assert(snapshot.at("globals").at("enter") == 1);
  collision_runtime.key_event("ArrowRight", true);
  assert(collision_runtime.frame(3.0 * 1000.0 / 120.0));
  snapshot = json::parse(collision_runtime.snapshot());
  assert(snapshot.at("globals").at("exit") == 1);

  std::cout << "C++ runner native smoke passed: keyboard/pointer input, event scripts, ticks, velocity/physics, hierarchy, collision phases, and scene switching\n";
  return 0;
}
