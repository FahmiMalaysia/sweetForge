"use client";
 
import React, { useState } from "react";
import { X, ChevronDown, ChevronRight } from "lucide-react";

/**
 * TipsPopup — scripting reference for Python Custom.
 *
 * Design principles:
 * - Compact, dense info — no fluff, no AI-slop intros
 * - Each Chapter: short pitch + practical examples + "Try" section
 * - Code is the primary content; prose is secondary
 * - No emojis (kept separate from visual noise)
 * - Monospace code blocks, sans-serif prose
 */

type Section = {
  heading: string;
  body?: string;
  code?: string;
};

type Bab = {
  id: string;
  title: string;
  pitch: string;
  sections: Section[];
};

const BAB_LIST: Bab[] = [
  {
    id: "bab1",
    title: "Chapter 1 — on Run: The Beginning",
    pitch:
      "on Run is called exactly once, when the user clicks Run. Put initialization here — set starting variables, play music, " +
      "spawn the first object. If a variable is not set in on Run, it will be undefined when read inside on tick.",
    sections: [
      {
        heading: "Basic structure",
        code:
          "on run:\n" +
          "    g.score = 0\n" +
          "    g.hp = 100\n" +
          "    g.player_x = 0\n" +
          "    g.player_y = 0\n" +
          "    play_sound(\"bgm\", 0.5)\n" +
          "    set_text(\"Welcome!\")"
      },
      {
        heading: "Try",
        body:
          "Create an object with a Text component, add the script above, click Run. The text should change to 'Welcome!' immediately.",
        code:
          "on run:\n" +
          "    set_text(\"Hello World!\")\n" +
          "    print(\"Game started!\")"
      }
    ]
  },
  {
    id: "bab2",
    title: "Chapter 2 — Variables: g., l., or auto-scope",
    pitch:
      "g.NAME = value — one shared storage for every script on every object (survives scene switches). " +
      "l.NAME = value — this object's own copy (other objects never clash). " +
      "Bare names like 'jump = True' auto-scope: locals if the name exists, else globals.",
    sections: [
      {
        heading: "g. / l. prefixes (primary)",
        body:
          "Use the prefixes as your default. 'g.number = 0' declares + initializes a shared global — read it back with " +
          "'g.number' from ANY script, no declaration needed. 'l.cooldown = 0' makes a variable that belongs to this " +
          "object only. Lists and dicts work the same way.",
        code:
          "g.score = 0\n" +
          "g.player_name = \"Bob\"\n" +
          "g.items = [1, 2, 3]\n" +
          "g.config = {\"speed\": 5}\n" +
          "l.cooldown = 0\n" +
          "l.index = 0\n" +
          "\n" +
          "on tick:\n" +
          "    g.score += 1\n" +
          "    print_debug(\"score\", g.score)"
      },
      {
        heading: "Sharing across scripts — no declaration needed",
        body:
          "A global is ONE shared storage. Script 1 initializes 'g.number = 0'; Script 2 reads 'g.number' directly — the " +
          "value loads automatically and is never reset. 'l.nombor = g.number' copies the current global value into an " +
          "independent local on this object.",
        code:
          "# ===== Script 1 (player) =====\n" +
          "g.number = 0\n" +
          "\n" +
          "on collision_enter(\"ground\"):\n" +
          "    g.number += 1\n" +
          "\n" +
          "# ===== Script 2 (label) =====\n" +
          "# g.number is shared — read it directly:\n" +
          "\n" +
          "on tick:\n" +
          "    l.nombor = g.number\n" +
          "    set_text(f\"Count: {l.nombor}\")\n" +
          "    print_debug(\"number:\", g.number)"
      },
      {
        heading: "Global vs Local — when to use which",
        body:
          "Global: data that needs cross-object / cross-script access (score, hp, game state) and must survive scene " +
          "switches. Local: counters, state machines, cooldowns, indexes, or temporary variables within one object. " +
          "Bare names are useful in for loops: for i in range(10): print(i)."
      },
      {
        heading: "Auto-scope (bare names)",
        body:
          "When you write 'jump = True' without a prefix, the system auto-scopes: writes go to locals if the name already " +
          "exists as a local, otherwise it becomes a global; reads check locals first, then globals. 'g.score = 1' is a " +
          "global; 'l.hp = 100' is a per-object variable (Object A and Object B keep separate l.hp). Use 'or' for a " +
          "default when a variable may not exist yet. NOTE: the dot-less 'global NAME' / 'local NAME' keywords have " +
          "been REMOVED — they are now a parse error.",
        code:
          "on run:\n" +
          "    jump = True          # auto → global (new name)\n" +
          "    g.highscore = 0      # explicit global\n" +
          "    l.hp = 100           # explicit per-object local\n" +
          "\n" +
          "on tick:\n" +
          "    timer = g.timer or 0  # default value if undefined\n" +
          "    timer += delta\n" +
          "    g.timer = timer"
      },
      {
        heading: "Try",
        body:
          "Create 2 objects — 'player' and 'ui_text'. Initialize a global on player, then read it directly on ui_text.",
        code:
          "# === On 'player' ===\n" +
          "g.score = 0\n" +
          "g.timer = 0\n" +
          "\n" +
          "on tick:\n" +
          "    g.timer += delta\n" +
          "    if g.timer >= 1:\n" +
          "        g.timer = 0\n" +
          "        g.score += 10\n" +
          "\n" +
          "# === On 'ui_text' ===\n" +
          "# g.score is shared — no declaration needed:\n" +
          "\n" +
          "on tick:\n" +
          "    set_text(f\"Score: {g.score}\")"
      }
    ]
  },
  {
    id: "bab3",
    title: "Chapter 3 — Velocity: Moving Objects",
    pitch:
      "velocity() sets the velocity on ITSELF (the object holding this script). Unit: pixels/sec. " +
      "vx = horizontal (right +, left -), vy = vertical (down +, up -), vrot = rotation degrees/sec. " +
      "IMPORTANT: The object MUST have a rigidbody component with bodyType=dynamic, otherwise physics ignores velocity.",
    sections: [
      {
        heading: "Who moves? — velocity only affects self",
        body:
          "velocity(vx=100, vy=0) only moves ITSELF — the object holding this script. " +
          "To move OTHER objects, use velocity_obj() or velocity_obj_by_id(). " +
          "Important: the target must have a dynamic rigidbody + collision, otherwise it won't move.",
        code:
          "# Move yourself\n" +
          "on run:\n" +
          "    velocity(vx=200, vy=0)  # self moves right\n" +
          "\n" +
          "# Move another object by name\n" +
          "on screen_touch(\"down\"):\n" +
          "    velocity_obj(\"enemy\", vx=-100, vy=0)  # enemy moves left\n" +
          "\n" +
          "# Move another object by ID (copy from the Properties panel)\n" +
          "on screen_touch(\"down\"):\n" +
          "    velocity_obj_by_id(\"o3\", vx=-100, vy=0)"
      },
      {
        heading: "Reading velocity",
        body:
          "get_velocity() returns a dict {vx, vy, vrot}. You can pass another object's name, or leave it empty for self.",
        code:
          "on tick:\n" +
          "    v = get_velocity()  # self\n" +
          "    print(v.vx, v.vy)\n" +
          "\n" +
          "    enemy_v = get_velocity(\"enemy\")\n" +
          "    if enemy_v.vx > 0:\n" +
          "        set_text(\"Enemy moving right!\")"
      },
      {
        heading: "Jump (upward impulse)",
        body:
          "To jump, set vy to a negative value (upward). Gravity pulls it back down. " +
          "Make sure there is a floor with a static rigidbody + collision.\n\n" +
          "Typical jump values (with gravity=1, default):\n" +
          "  vy=-400 → small jump (peak ~53px, 0.27s)\n" +
          "  vy=-600 → medium jump (peak ~120px, 0.4s)\n" +
          "  vy=-800 → high jump (peak ~213px, 0.53s)\n" +
          "  vy=-1700 → very high jump (peak ~963px, 1.13s)\n\n" +
          "Important: vy=-1700 with gravity=1 takes 1.13 seconds to reach the peak. " +
          "When the finger is released (up), do NOT immediately set vy=0 — that throws away momentum. " +
          "Instead, let gravity pull it back (don't handle 'up' for jump).",
        code:
          "# Basic jump — don't handle 'up'\n" +
          "on obj_touch(\"down\", \"Jump\"):\n" +
          "    velocity_obj(\"player\", vy=-600)  # impulse\n" +
          "    # DON'T handle 'up' — let gravity pull it down\n" +
          "\n" +
          "# Variable jump height (optional)\n" +
          "# Cut velocity if the user releases early\n" +
          "on obj_touch(\"up\", \"Jump\"):\n" +
          "    v = get_velocity(\"player\")\n" +
          "    if v.vy < -200:  # still going up\n" +
          "        velocity_obj(\"player\", vy=-200)  # cut to small upward"
      },
      {
        heading: "Bullet — steady movement",
        body:
          "For bullets, set velocity once. The object keeps moving forever (until collision or destroy).",
        code:
          "on run:\n" +
          "    velocity(vx=300, vy=0)  # bullet moves right\n" +
          "\n" +
          "on obj_touch(\"down\", \"enemy\"):\n" +
          "    destroy()  # destroy bullet\n" +
          "    destroy_obj(\"enemy\")  # destroy enemy"
      },
      {
        heading: "Try",
        body:
          "Create a 'ball' object with a dynamic rigidbody + box collision. Add the script. " +
          "Tap the screen → the ball jumps!",
        code:
          "on run:\n" +
          "    velocity(vx=100, vy=0)  # move right\n" +
          "\n" +
          "on screen_touch(\"down\"):\n" +
          "    velocity(vy=-500)  # jump!\n" +
          "    play_sound(\"jump\", 0.8)"
      }
    ]
  },
  {
    id: "bab4",
    title: "Chapter 4 — Text and Typewriter",
    pitch:
      "set_text() changes the text on itself. set_text_obj() changes another object's text by name. " +
      "typewriter() creates a letter-by-letter effect, finishing in N seconds. " +
      "The object must have a Text component.",
    sections: [
      {
        heading: "Basic text setting",
        body: "Make sure there is a Text component. Then call set_text().",
        code:
          "on tick:\n" +
          "    set_text(f\"HP: {g.hp}\")"
      },
      {
        heading: "Set text on another object",
        body:
          "Say you have a 'player' and a 'score_label'. The player's score updates, the label shows the score. " +
          "Use set_text_obj(name, text) or set_text_obj_by_id(id, text).",
        code:
          "# === On 'player' ===\n" +
          "on run:\n" +
          "    g.score = 0\n" +
          "\n" +
          "on obj_touch(\"down\", \"coin\"):\n" +
          "    g.score += 1\n" +
          "    set_text_obj(\"score_label\", f\"Coins: {g.score}\")\n" +
          "    destroy_obj(\"coin\")"
      },
      {
        heading: "Typewriter effect",
        body:
          "typewriter(text, duration) — text appears char-by-char over 'duration' seconds. " +
          "Works on other objects too: typewriter_obj(name, text, duration).",
        code:
          "on run:\n" +
          "    typewriter(\"Welcome to the dungeon...\", 3.0)\n" +
          "    wait(4)\n" +
          "    typewriter(\"Find the treasure!\", 2.0)"
      },
      {
        heading: "Try",
        body:
          "Create a 'dialog_box' with a Text component. Run → text appears letter by letter.",
        code:
          "on run:\n" +
          "    g.intro_step = 0\n" +
          "    typewriter(\"Once upon a time...\", 2.0)\n" +
          "\n" +
          "on screen_touch(\"down\"):\n" +
          "    g.intro_step += 1\n" +
          "    if g.intro_step == 1:\n" +
          "        typewriter(\"A hero appeared!\", 2.0)\n" +
          "    elif g.intro_step == 2:\n" +
          "        typewriter(\"And the journey began...\", 2.5)\n" +
          "    elif g.intro_step == 3:\n" +
          "        set_text(\"\")\n" +
          "        load_scene(\"level1\")"
      }
    ]
  },
  {
    id: "bab5",
    title: "Chapter 5 — Create: Spawning Objects",
    pitch:
      "create() clones an existing object. The template must exist in the scene (it can be off-screen). " +
      "You can set the initial position and velocity.",
    sections: [
      {
        heading: "How to use",
        body:
          "create(templateName, x=, y=, vx=, vy=). " +
          "The clone gets a new ID, the name stays the same. Great for bullets, enemy waves, particles.",
        code:
          "on screen_touch(\"down\"):\n" +
          "    create(\"bullet\", x=g.player_x, y=g.player_y, vx=400, vy=0)\n" +
          "    play_sound(\"shoot\")"
      },
      {
        heading: "Spawner with timer",
        body:
          "Spawn an enemy every 2 seconds from a screen edge. Make sure there is one 'enemy' object off-screen as the template.",
        code:
          "on run:\n" +
          "    g.spawn_timer = 0\n" +
          "\n" +
          "on tick:\n" +
          "    g.spawn_timer += delta\n" +
          "    if g.spawn_timer >= 2:\n" +
          "        g.spawn_timer = 0\n" +
          "        side = random_int(0, 3)\n" +
          "        if side == 0:\n" +
          "            create(\"enemy\", x=-600, y=random_int(-300, 300), vx=100, vy=0)\n" +
          "        elif side == 1:\n" +
          "            create(\"enemy\", x=600, y=random_int(-300, 300), vx=-100, vy=0)\n" +
          "        elif side == 2:\n" +
          "            create(\"enemy\", x=random_int(-600, 600), y=-300, vx=0, vy=100)\n" +
          "        else:\n" +
          "            create(\"enemy\", x=random_int(-600, 600), y=300, vx=0, vy=-100)"
      },
      {
        heading: "Try",
        body:
          "Create a 'player' (center) and a 'bullet' (template off-screen to the left). On the player, add the script. " +
          "Tap → a bullet shoots out from the player.",
        code:
          "on run:\n" +
          "    g.player_x = 0\n" +
          "    g.player_y = 0\n" +
          "\n" +
          "on screen_touch(\"down\"):\n" +
          "    create(\"bullet\", x=g.player_x + 30, y=g.player_y, vx=500, vy=0)\n" +
          "    play_sound(\"shoot\", 0.5)"
      }
    ]
  },
  {
    id: "bab6",
    title: "Chapter 6 — Touch: Hold, Tap, Drag",
    pitch:
      "Touch events come in 3 types: 'down' (finger touches), 'move' (finger drags), 'up' (finger lifts). " +
      "For 'hold-to-move': set a variable on 'down', update the target on 'move', stop on 'up'.",
    sections: [
      {
        heading: "Three touchType kinds",
        body:
          "- 'down' = finger newly touches the screen (fires ONCE)\n" +
          "- 'move' = finger is dragging (fires many times)\n" +
          "- 'up' = finger lifts (fires ONCE)\n" +
          "- 'tap' = short tap (fires ONCE)\n" +
          "For 'hold-to-move': use all three!"
      },
      {
        heading: "Hold-to-Move Pattern",
        body:
          "Classic virtual analog pattern. Finger down → start moving. Finger drag → update target. " +
          "Finger up → stop. Use delta for frame-rate independent movement.",
        code:
          "on run:\n" +
          "    g.player_x = 0\n" +
          "    g.player_y = 0\n" +
          "    g.moving = false\n" +
          "    g.target_x = 0\n" +
          "    g.target_y = 0\n" +
          "    g.speed = 300  # pixels/sec\n" +
          "\n" +
          "on screen_touch(\"down\"):\n" +
          "    g.moving = true\n" +
          "    g.target_x = last_touch_x\n" +
          "    g.target_y = last_touch_y\n" +
          "\n" +
          "on screen_touch(\"move\"):\n" +
          "    if g.moving:\n" +
          "        g.target_x = last_touch_x\n" +
          "        g.target_y = last_touch_y\n" +
          "\n" +
          "on screen_touch(\"up\"):\n" +
          "    g.moving = false  # STOP\n" +
          "\n" +
          "on tick:\n" +
          "    if g.moving:\n" +
          "        dx = g.target_x - g.player_x\n" +
          "        dy = g.target_y - g.player_y\n" +
          "        d = dist(g.player_x, g.player_y, g.target_x, g.target_y)\n" +
          "        if d > 3:  # dead zone\n" +
          "            step = g.speed * delta\n" +
          "            new_x = g.player_x + (dx / d) * step\n" +
          "            new_y = g.player_y + (dy / d) * step\n" +
          "            transform(x=new_x, y=new_y)\n" +
          "            g.player_x = new_x\n" +
          "            g.player_y = new_y"
      },
      {
        heading: "Try",
        body:
          "Create a 'player' cube object. Add the script above. Run, hold a finger anywhere → the player moves toward the finger. " +
          "Release the finger → the player stops."
      }
    ]
  },
  {
    id: "bab7",
    title: "Chapter 7 — Collision",
    pitch:
      "Collision = when two objects overlap. Add a 'collision' component + 'rigidbody' to enable physics. " +
      "Use collide_with() to check inside a script, or on obj_touch() to trigger an event.",
    sections: [
      {
        heading: "Setup",
        body:
          "1. Add a 'collision' component (box/circle/polygon)\n" +
          "2. Add a 'rigidbody' component — dynamic to move, static for floors/walls\n" +
          "3. Auto-sync: when you scale an object, the collision box updates automatically"
      },
      {
        heading: "collide_with() — check inside a script",
        body:
          "Use inside an if statement. You can specify a target name or leave it empty (any).",
        code:
          "on tick:\n" +
          "    if collide_with(\"enemy\"):\n" +
          "        g.hp -= 10\n" +
          "        set_text(f\"HP: {g.hp}\")\n" +
          "        if g.hp <= 0:\n" +
          "            destroy()\n" +
          "            load_scene(\"game_over\")"
      },
      {
        heading: "on obj_touch — trigger when touched",
        body:
          "More efficient than collide_with() because it only fires when the event happens. " +
          "Can trigger on SELF (obj_touch(\"down\")) or a NAMED object (obj_touch(\"down\", \"enemy\")).",
        code:
          "# === On 'coin' ===\n" +
          "on obj_touch(\"down\"):\n" +
          "    g.score += 1\n" +
          "    play_sound(\"coin\")\n" +
          "    destroy()\n" +
          "\n" +
          "# === On 'enemy_spawner' (script-only object) ===\n" +
          "on obj_touch(\"down\", \"enemy\"):\n" +
          "    destroy_obj(\"enemy\")\n" +
          "    print(\"Enemy killed!\")"
      },
      {
        heading: "Try",
        body:
          "Create a 'player' (dynamic rigidbody + collision) and a 'coin' (static + collision + sprite). " +
          "On the coin, add the script above. Run → move the player to the coin → the coin disappears + score goes up!"
      }
    ]
  },
  {
    id: "bab8",
    title: "Chapter 8 — Camera: Follow, Manual, Shake",
    pitch:
      "The camera can auto-follow an object, OR be controlled manually with camera_set(). " +
      "You can also do camera shake for explosion/hurt effects. " +
      "Default camera position: (0, 0) = center of the scene.",
    sections: [
      {
        heading: "Auto-follow (most common)",
        body:
          "camera_follow(name, smooth=0). smooth = 0 (instant) to 10 (very smooth). " +
          "The camera centers on the target object. When the object moves, the camera follows.",
        code:
          "on run:\n" +
          "    camera_follow(\"player\", smooth=3)\n" +
          "    g.player_x = 0\n" +
          "    g.player_y = 0"
      },
      {
        heading: "Camera offset — player not centered",
        body:
          "offset_x, offset_y: the camera centers on (player.x + offset_x, player.y + offset_y). " +
          "Default (0, 0) = player at screen center (old hardcoded behaviour). " +
          "offset_y=200 → player renders 200px BELOW the screen center. " +
          "offset_x=-300 → player 300px to the LEFT of center. " +
          "Great for platformers — player at the bottom, sky at the top.",
        code:
          "# Platformer: player at the bottom of the screen, sky at the top\n" +
          "on run:\n" +
          "    camera_follow(\"player\", smooth=5, offset_y=200)\n" +
          "\n" +
          "# Top-down RPG: player on the left, looking right\n" +
          "on run:\n" +
          "    camera_follow(\"player\", smooth=3, offset_x=-300)\n" +
          "\n" +
          "# Boss fight: zoom out — player centered but further away\n" +
          "on obj_touch(\"down\", \"boss_door\"):\n" +
          "    camera_set_offset(offset_y=0, offset_x=0)  # reset to center\n" +
          "    camera_follow(\"player\", smooth=2, offset_y=300)"
      },
      {
        heading: "Deadzone — camera doesn't jitter",
        body:
          "deadzone: the radius within which the player can move WITHOUT the camera following. " +
          "Default 0 (always follow — can jitter). " +
          "100 = the camera doesn't move while the player is within 100px of the camera target. " +
          "Great for platformers/top-down — the camera doesn't jitter when the player moves slightly.",
        code:
          "# Platformer with deadzone\n" +
          "on run:\n" +
          "    camera_follow(\"player\",\n" +
          "        smooth=5,\n" +
          "        offset_y=200,\n" +
          "        deadzone=80  # camera doesn't move while player < 80px from target\n" +
          "    )"
      },
      {
        heading: "Manual camera — set position",
        body:
          "camera_set(x=, y=) — set the camera to a specific position. AUTO-DISABLES follow. " +
          "Great for cutscenes, fixed camera angles, scrolling levels.",
        code:
          "# Move the camera to the boss room\n" +
          "on obj_touch(\"down\", \"boss_door\"):\n" +
          "    camera_set(x=2000, y=0)\n" +
          "    set_text(\"Boss room!\")\n" +
          "\n" +
          "# Reset the camera to origin\n" +
          "on screen_touch(\"down\"):\n" +
          "    camera_set(x=0, y=0)"
      },
      {
        heading: "Camera move (delta, doesn't disable follow)",
        body:
          "camera_move(dx=, dy=) — move the camera by a delta. Does not disable follow. " +
          "Great for small adjustments or camera nudges.",
        code:
          "on tick:\n" +
          "    # Camera shake when the player gets hit\n" +
          "    if g.hurt:\n" +
          "        camera_move(dx=random_int(-5, 5), dy=random_int(-5, 5))\n" +
          "        g.hurt = false"
      },
      {
        heading: "Camera shake (built-in effect)",
        body:
          "camera_shake(intensity, duration) — random offset for N seconds. " +
          "Easier than manual camera_move. Auto-disables after the duration.",
        code:
          "on obj_touch(\"down\", \"enemy\"):\n" +
          "    g.hp -= 10\n" +
          "    camera_shake(15, 0.3)  # intensity=15px, 0.3s\n" +
          "    play_sound(\"hurt\")"
      },
      {
        heading: "Reading the camera position",
        body:
          "camera_get() returns a dict {x, y, targetId, smooth}. " +
          "You can check whether the camera is still following or is manual.",
        code:
          "on tick:\n" +
          "    cam = camera_get()\n" +
          "    if cam.targetId == null:\n" +
          "        set_text(\"Camera: manual mode\")\n" +
          "    else:\n" +
          "        set_text(f\"Camera at {cam.x}, {cam.y}\")"
      },
      {
        heading: "Camera follow + hold-to-move",
        body:
          "Combine Chapter 6 (hold-to-move) with camera follow. The level becomes infinite.",
        code:
          "on run:\n" +
          "    camera_follow(\"player\", smooth=5)\n" +
          "    g.player_x = 0\n" +
          "    g.player_y = 0\n" +
          "    g.moving = false\n" +
          "    g.target_x = 0\n" +
          "    g.target_y = 0\n" +
          "    g.speed = 200"
      }
    ]
  },
  {
    id: "bab8b",
    title: "Chapter 8b — UI Layer: Screen-Stuck Objects",
    pitch:
      "UI Layer = an object that does NOT follow the camera. It sticks to the screen even when the camera moves. " +
      "Great for: HP bars, score displays, minimaps, joysticks, dialog boxes, pause menus. " +
      "Toggle it in the Properties panel → 'UI Layer' button (orange).",
    sections: [
      {
        heading: "How to enable UI Layer",
        body:
          "1. Select the object\n" +
          "2. Open the Properties panel\n" +
          "3. Scroll down (below Z-order)\n" +
          "4. Click the 'UI Layer' button → ON (orange)\n" +
          "Now the object renders in screen-space and ignores camera movement."
      },
      {
        heading: "Combine with Anchor",
        body:
          "UI Layer + Anchor = perfect responsive UI.\n" +
          "- UI Layer ON + anchor='tl' = HP bar at top-left, ignores the camera\n" +
          "- UI Layer ON + anchor='br' = minimap at bottom-right\n" +
          "- UI Layer ON + anchor='mc' = dialog box at screen center",
        code:
          "# Example: an HP bar that always sits at the screen's top-left\n" +
          "# Setup in the editor:\n" +
          "#   1. Create an 'hp_bar' object with a Text component\n" +
          "#   2. Set position (0, 0) — it will be offset by the anchor\n" +
          "#   3. Set anchor = 'tl' (top-left)\n" +
          "#   4. Toggle UI Layer = ON\n" +
          "\n" +
          "# Script updating the HP bar every frame:\n" +
          "on tick:\n" +
          "    set_text_obj(\"hp_bar\", f\"HP: {g.hp}\")"
      },
      {
        heading: "Floating frame (rigidbody + UI)",
        body:
          "An object with a rigidbody + UI Layer ON = a 'floating frame'. " +
          "Physics still runs (gravity, collision), but it renders in screen-space. " +
          "Rarely used, but possible for physics-based UI (e.g. a bouncing coin counter).",
        code:
          "# A coin counter that bounces on screen\n" +
          "# Setup:\n" +
          "#   - Object 'coin_counter' with a rigidbody + UI Layer ON\n" +
          "#   - Position: top-right of the screen\n" +
          "\n" +
          "on obj_touch(\"down\", \"coin\"):\n" +
          "    g.coins += 1\n" +
          "    set_text_obj(\"coin_counter\", f\"Coins: {g.coins}\")\n" +
          "    # Bounce effect — upward impulse\n" +
          "    velocity_obj(\"coin_counter\", vy=-200)\n" +
          "    destroy_obj(\"coin\")"
      },
      {
        heading: "Z-order for UI",
        body:
          "UI objects get z=500 by default if not set. " +
          "So they automatically render on top of game objects (z=0). " +
          "You can override: popup z=1000, dialog z=900, hp_bar z=500."
      }
    ]
  },
  {
    id: "bab9",
    title: "Chapter 9 — Save and Load Data",
    pitch:
      "save_storage() = persist to the browser's localStorage (survives restart). " +
      "save_ram() = in-memory only (lost on refresh). " +
      "Great for highscores, settings, cross-scene data.",
    sections: [
      {
        heading: "Persistent (survives restart)",
        body:
          "save_storage(key, value) stores to localStorage. load_storage(key, varName) reads it back into a variable.",
        code:
          "on run:\n" +
          "    load_storage(\"highscore\", \"g.best\")\n" +
          "    if g.best == null:\n" +
          "        g.best = 0  # first time\n" +
          "    g.score = 0\n" +
          "\n" +
          "on tick:\n" +
          "    if g.score > g.best:\n" +
          "        g.best = g.score\n" +
          "        save_storage(\"highscore\", g.best)\n" +
          "    set_text(f\"Best: {g.best} | Score: {g.score}\")"
      },
      {
        heading: "RAM (temporary, cross-scene)",
        body:
          "save_ram(key, value) stores in memory only. Great for transferring data between scenes.",
        code:
          "on load_scene:\n" +
          "    save_ram(\"player_hp\", g.hp)\n" +
          "    save_ram(\"player_score\", g.score)\n" +
          "    load_scene(\"level2\")\n" +
          "\n" +
          "# === In level2 ===\n" +
          "on run:\n" +
          "    load_ram(\"player_hp\", \"g.hp\")\n" +
          "    load_ram(\"player_score\", \"g.score\")\n" +
          "    set_text(f\"HP: {g.hp}, Score: {g.score}\")"
      }
    ]
  },
  {
    id: "bab10",
    title: "Chapter 10 — User Functions (def)",
    pitch:
      "Write your own functions to reuse code. Place them at the top level (outside on xxx: blocks). " +
      "They can be called from any event.",
    sections: [
      {
        heading: "How to write",
        body:
          "def name(params): ... return value. Can have default params. " +
          "Function definitions must be at the top level.",
        code:
          "def clamp(value, min_val, max_val):\n" +
          "    if value < min_val:\n" +
          "        return min_val\n" +
          "    if value > max_val:\n" +
          "        return max_val\n" +
          "    return value\n" +
          "\n" +
          "def distance_to(obj_name):\n" +
          "    tx = get_prop(\"x\", obj_name)\n" +
          "    ty = get_prop(\"y\", obj_name)\n" +
          "    return dist(g.player_x, g.player_y, tx, ty)\n" +
          "\n" +
          "on tick:\n" +
          "    d = distance_to(\"enemy\")\n" +
          "    if d < 100:\n" +
          "        set_text(\"Enemy nearby!\")"
      },
      {
        heading: "Try",
        body:
          "Write a function greet(name) that returns f\"Hello, {name}!\". " +
          "Call it in on run: print(greet(\"World\")). You should see 'Hello, World!' in the debug console.",
        code:
          "def greet(name):\n" +
          "    return f\"Hello, {name}!\"\n" +
          "\n" +
          "on run:\n" +
          "    msg = greet(\"World\")\n" +
          "    print(msg)\n" +
          "    set_text(msg)"
      }
    ]
  },
  {
    id: "bab11",
    title: "Chapter 11 — String Primitives: Building Blocks",
    pitch:
      "String primitives are small functions that manipulate text. " +
      "They are like LEGO blocks — use them to build any text effect you want. " +
      "The built-in typewriter() is easy, but primitives give you FULL CONTROL. " +
      "Beginners use typewriter(), advanced users use primitives.",
    sections: [
      {
        heading: "The story: what are primitives?",
        body:
          "Imagine you want a typewriter that pauses briefly in the middle, then continues. " +
          "The built-in typewriter() can't do that. But with primitives you can:\n\n" +
          "1. string_slice(text, 0, 5) → take the first 5 letters\n" +
          "2. Show that, wait 0.5s\n" +
          "3. string_slice(text, 0, 10) → take 10 letters\n" +
          "4. Show that, continue...\n\n" +
          "You fully control — when to stop, when to continue, when to rest."
      },
      {
        heading: "List of primitives",
        body:
          "string_char(str, idx) — char at index (idx -1 = last char)\n" +
          "string_length(str) — string length\n" +
          "string_slice(str, start, end) — substring from start to end\n" +
          "string_find(str, sub) — find a substring, returns index (-1 if not found)\n" +
          "string_replace(str, old, new) — replace all occurrences\n" +
          "string_upper(str) — uppercase\n" +
          "string_lower(str) — lowercase\n" +
          "string_concat(a, b, c, ...) — join several strings\n" +
          "string_split(str, sep) — split into a list\n" +
          "string_repeat(str, n) — repeat the string n times\n" +
          "string_trim(str) — strip leading/trailing whitespace\n" +
          "string_starts(str, prefix) — true if it starts with prefix\n" +
          "string_ends(str, suffix) — true if it ends with suffix\n" +
          "string_contains(str, sub) — true if it contains the substring"
      },
      {
        heading: "current_time — builtin var for timing",
        body:
          "current_time = milliseconds since the game started (performance.now()).\n" +
          "current_time_sec = in seconds.\n\n" +
          "Use it for: timing custom effects, cooldowns, pause/resume logic.",
        code:
          "on tick:\n" +
          "    # Example: log the time every 1 second\n" +
          "    if current_time > g.next_log:\n" +
          "        print(f\"Time: {current_time_sec}s\")\n" +
          "        g.next_log = current_time + 1000"
      },
      {
        heading: "Try — Custom typewriter with primitives",
        body:
          "Create an object with a Text component. Add this script. Run. " +
          "The text appears letter by letter, STOPS 0.5s after 'Hello', then continues.",
        code:
          "g.full_text = \"Hello... World!\"\n" +
          "g.idx = 0\n" +
          "g.paused = false\n" +
          "g.pause_until = 0\n" +
          "g.next_reveal = 0\n" +
          "\n" +
          "on tick:\n" +
          "    if g.idx >= string_length(g.full_text):\n" +
          "        return  # done\n" +
          "\n" +
          "    # Check pause\n" +
          "    if g.paused:\n" +
          "        if current_time >= g.pause_until:\n" +
          "            g.paused = false\n" +
          "        else:\n" +
          "            return  # still pausing\n" +
          "\n" +
          "    # Reveal next char every 100ms\n" +
          "    if current_time >= g.next_reveal:\n" +
          "        g.idx += 1\n" +
          "        set_text(string_slice(g.full_text, 0, g.idx))\n" +
          "        g.next_reveal = current_time + 100\n" +
          "\n" +
          "        # Custom pause: after 'Hello' (idx 5), pause 500ms\n" +
          "        if g.idx == 5:\n" +
          "            g.paused = true\n" +
          "            g.pause_until = current_time + 500"
      }
    ]
  },
  {
    id: "bab12",
    title: "Chapter 12 — style_text: One Call, All Styling",
    pitch:
      "style_text() = a convenience function to set color, size, align, font, shadow, outline " +
      "in a single call. Easier than 4-5 separate set_text_color/size/align/font calls. " +
      "Params you don't pass keep their old value (no reset).",
    sections: [
      {
        heading: "The story: why style_text?",
        body:
          "Before, styling text meant calling 4 functions:\n" +
          "  set_text_color(\"#ff0000\")\n" +
          "  set_text_size(24)\n" +
          "  set_text_align(\"left\")\n" +
          "  set_text_font(\"Arial\")\n\n" +
          "Now, one call:\n" +
          "  style_text(color=\"#ff0000\", size=24, align=\"left\", font=\"Arial\")\n\n" +
          "Cleaner, more readable. And if you don't specify a param, it stays — " +
          "no reset to default."
      },
      {
        heading: "Parameters",
        body:
          "color: hex color string (\"#ff0000\")\n" +
          "size: font size in px (24)\n" +
          "align: \"left\" | \"center\" | \"right\"\n" +
          "font: font family name (\"Arial\", \"Courier\", \"Georgia\")\n" +
          "shadow: true/false — text shadow on/off\n" +
          "outline: outline width in px (0 = off)\n" +
          "outline_color: outline color (\"#000000\")"
      },
      {
        heading: "Try — Dynamic HP bar color",
        body:
          "Create an 'hp_bar' object with a Text component. Add the controller script. " +
          "The HP bar changes color based on the HP value.",
        code:
          "# Controller script (on a script-only object)\n" +
          "on run:\n" +
          "    g.hp = 100\n" +
          "\n" +
          "on tick:\n" +
          "    set_text_obj(\"hp_bar\", f\"HP: {g.hp}\")\n" +
          "\n" +
          "    # Color changes with HP\n" +
          "    if g.hp < 30:\n" +
          "        style_text_obj(\"hp_bar\", color=\"#ff0000\", size=32)\n" +
          "    elif g.hp < 60:\n" +
          "        style_text_obj(\"hp_bar\", color=\"#ffaa00\", size=28)\n" +
          "    else:\n" +
          "        style_text_obj(\"hp_bar\", color=\"#00ff00\", size=24)\n" +
          "\n" +
          "on obj_touch(\"down\", \"enemy\"):\n" +
          "    g.hp -= 10\n" +
          "    camera_shake(10, 0.2)"
      },
      {
        heading: "style_text vs separate functions",
        body:
          "style_text = convenience, but the separate functions are still available. " +
          "Use whichever you prefer. style_text is better for initial setup, " +
          "separate functions for updating a single property (more efficient).",
        code:
          "# Initial setup — use style_text (1 call)\n" +
          "on run:\n" +
          "    style_text_obj(\"title\",\n" +
          "        color=\"#ffffff\",\n" +
          "        size=48,\n" +
          "        align=\"center\",\n" +
          "        font=\"Georgia\",\n" +
          "        shadow=true\n" +
          "    )\n" +
          "\n" +
          "# Update a single property — use a separate function\n" +
          "on tick:\n" +
          "    # Only change the color, size/align/font stay\n" +
          "    if g.danger:\n" +
          "        set_text_color_obj(\"title\", \"#ff0000\")"
      }
    ]
  },
  {
    id: "bab13",
    title: "Chapter 13 — Pause/Resume Typewriter",
    pitch:
      "The built-in typewriter() now supports pause/resume/stop. " +
      "Great for skippable dialogs or interactive cutscenes. " +
      "For full custom control, use the string primitives (Chapter 11).",
    sections: [
      {
        heading: "The story: when to pause a typewriter?",
        body:
          "Imagine an NPC dialog: the text starts typing out, but the player presses skip. " +
          "You want: stop typing, show the full text immediately.\n\n" +
          "Or: a cutscene with a dramatic pause — type out half, stop 2s, continue.\n\n" +
          "The built-in typewriter has 3 controls:\n" +
          "- pause_typewriter() — stop revealing, cursor stays\n" +
          "- resume_typewriter() — continue from where it stopped\n" +
          "- stop_typewriter() — stop + show the full text"
      },
      {
        heading: "Pause/Resume — Self or Named",
        body:
          "pause_typewriter() — pause on yourself\n" +
          "pause_typewriter(\"dialog\") — pause another object by name\n" +
          "resume_typewriter() — resume yourself\n" +
          "resume_typewriter(\"dialog\") — resume another object",
        code:
          "# Dialog with a dramatic pause\n" +
          "on run:\n" +
          "    typewriter(\"The dragon awakes...\", 3.0, cursor=\"|\", blink=0.5)\n" +
          "    g.dialog_started = true\n" +
          "\n" +
          "# Pause after 1 second\n" +
          "on tick:\n" +
          "    if g.dialog_started and current_time > 1000 and not g.paused:\n" +
          "        pause_typewriter()\n" +
          "        g.paused = true\n" +
          "        g.resume_at = current_time + 2000  # 2s pause\n" +
          "\n" +
          "    if g.paused and current_time >= g.resume_at:\n" +
          "        resume_typewriter()\n" +
          "        g.paused = false"
      },
      {
        heading: "Skip dialog — stop_typewriter",
        body:
          "Player presses 'Skip' → show the full text immediately.",
        code:
          "on obj_touch(\"down\", \"skip_button\"):\n" +
          "    stop_typewriter(\"dialog\")\n" +
          "    set_text_obj(\"dialog\", \"[SKIPPED]\")\n" +
          "    play_sound(\"click\")"
      },
      {
        heading: "Try — Interactive cutscene",
        body:
          "Create 2 objects: 'dialog' (Text) and 'skip_btn' (sprite). " +
          "Add this script to a controller (script-only object). " +
          "Run → the dialog types out. Tap skip_btn → full text immediately.",
        code:
          "on run:\n" +
          "    g.scene = 1\n" +
          "    typewriter_obj(\"dialog\", \"Welcome, hero...\", 3.0, cursor=\"_\", blink=0.3)\n" +
          "\n" +
          "on obj_touch(\"down\", \"skip_btn\"):\n" +
          "    if g.scene == 1:\n" +
          "        stop_typewriter(\"dialog\")\n" +
          "        set_text_obj(\"dialog\", \"Welcome, hero! The journey begins...\")\n" +
          "        g.scene = 2\n" +
          "        wait(1)\n" +
          "        typewriter_obj(\"dialog\", \"Find the sacred sword...\", 2.5, cursor=\"_\", blink=0.3)\n" +
          "    elif g.scene == 2:\n" +
          "        stop_typewriter(\"dialog\")\n" +
          "        set_text_obj(\"dialog\", \"GO!\")\n" +
          "        load_scene(\"level1\")"
      }
    ]
  },
  {
    id: "bab_dot",
    title: "Chapter — Dynamic Dot Notation (Roblox/Lua style)",
    pitch:
      "Access any object/component using a dot path. " +
      "No need to memorize set_property() — write it like Roblox/Lua. " +
      "Path format: parent.child.component.property" +
      "\n\nReserved words at the end of a path (auto-detected): sprite, rigidbody, collision, text, animation, transform, components, children, velocity",
    sections: [
      {
        heading: "Access objects & components",
        body:
          "Write the root object's name, then traverse to children/components using dots. " +
          "The system auto-resolves each segment.",
        code:
          "# Access transform\n" +
          "node.enemy.transform.x = 100\n" +
          "node.enemy.transform.y = 200\n" +
          "\n" +
          "# Access the rigidbody component\n" +
          "node.enemy.rigidbody.gravity = 5\n" +
          "node.enemy.rigidbody.bodyType = \"static\"\n" +
          "\n" +
          "# Access the collision component\n" +
          "node.enemy.collision.width = 50\n" +
          "node.enemy.collision.height = 80\n" +
          "node.enemy.collision.collisionType = \"circle\"\n" +
          "\n" +
          "# Access the sprite component\n" +
          "node.enemy.sprite.stretch = true\n" +
          "node.enemy.sprite.color = \"#ff0000\""
      },
      {
        heading: "Reference variables (like Roblox)",
        body:
          "Store a reference to an object/component, then change properties. " +
          "Faster when you want to change many properties on the same object.",
        code:
          "# p = reference to the collision component\n" +
          "p = node.enemy.collision\n" +
          "p.width = 50\n" +
          "p.height = 80\n" +
          "p.collisionType = \"circle\"\n" +
          "\n" +
          "# Or use set() for multiple properties\n" +
          "set(p, \"box\", width=50, height=80, offsetX=0)\n" +
          "\n" +
          "# Read a property using get()\n" +
          "w = get(p, \"width\")\n" +
          "x = get(node.enemy.transform, \"x\")"
      },
      {
        heading: "set() and get() — helper functions",
        body:
          "set() can set multiple properties at once. " +
          "The second argument (optional) = a type string (for collision type, rigidbody bodyType). " +
          "get() reads a single property.",
        code:
          "# set() — multiple properties\n" +
          "set(node.enemy.transform, x=100, y=200, rot=45)\n" +
          "set(node.enemy.rigidbody, gravity=2, bodyType=\"dynamic\")\n" +
          "set(node.enemy.collision, \"box\", width=50, height=80)\n" +
          "\n" +
          "# get() — read a property\n" +
          "x = get(node.enemy.transform, \"x\")\n" +
          "gravity = get(node.enemy.rigidbody, \"gravity\")"
      },
      {
        heading: "Velocity access (auto-resolve)",
        body:
          "Access velocity using .velocity — the system auto-resolves it from the velocities array. " +
          "No need to pass an object ID.",
        code:
          "# Set velocity directly\n" +
          "node.enemy.velocity.vx = 100\n" +
          "node.enemy.velocity.vy = -200\n" +
          "\n" +
          "# Read velocity\n" +
          "vx = node.enemy.velocity.vx\n" +
          "vy = node.enemy.velocity.vy\n" +
          "\n" +
          "# Or use the legacy velocity() functions (still supported)\n" +
          "velocity(vx=100, vy=-200)  # on yourself\n" +
          "velocity_obj(\"enemy\", vx=100, vy=-200)  # on another object by name"
      },
      {
        heading: "Children traversal (any depth)",
        body:
          "You can traverse as many levels as you want. Example: node → enemy → weapon → sprite",
        code:
          "# 4 levels deep\n" +
          "node.enemy.weapon.sprite.stretch = true\n" +
          "node.enemy.weapon.transform.x = 50\n" +
          "\n" +
          "# Print to verify\n" +
          "print(node.enemy.weapon.transform.x)  # 50"
      },
      {
        heading: "Reserved words",
        body:
          "These words are recognized at the end of a path (type auto-detected):",
        code:
          "sprite      → Sprite component\n" +
          "rigidbody   → Rigidbody component\n" +
          "collision   → Collision component\n" +
          "text        → Text component\n" +
          "animation   → Animation component\n" +
          "transform   → Transform object (x, y, sX, sY, rot, opacity)\n" +
          "components  → Array of all components\n" +
          "children    → Array of all children\n" +
          "velocity    → Velocity object (vx, vy, vrot)"
      }
    ]
  }
];

interface Props {
  visible: boolean;
  onClose: () => void;
}

export const TipsPopup: React.FC<Props> = ({ visible, onClose }) => {
  const [expandedBab, setExpandedBab] = useState<string | null>(BAB_LIST[0].id);

  if (!visible) return null;

  return (
    <div
      className="fixed inset-0 z-[100] bg-black/80 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-[#1a1a1a] border border-[#2a2a2a] rounded shadow-2xl w-full max-w-2xl max-h-[88vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-between items-center px-3 py-2 border-b border-[#2a2a2a] bg-[#1a1a1a]">
          <div className="text-[#d4d4d4] font-mono text-[11px] uppercase tracking-wider">
            Scripting Reference
          </div>
          <button
            onClick={onClose}
            className="text-[#888] hover:text-white p-1 rounded hover:bg-[#2a2a2a] transition-colors"
            aria-label="Close"
          >
            <X size={14} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {BAB_LIST.map((bab) => {
            const expanded = expandedBab === bab.id;
            return (
              <div
                key={bab.id}
                className="bg-[#1e1e1e] border border-[#2a2a2a] rounded overflow-hidden"
              >
                <button
                  onClick={() => setExpandedBab(expanded ? null : bab.id)}
                  className="w-full text-left px-3 py-2 flex items-center gap-2 hover:bg-[#252525] transition-colors"
                >
                  {expanded ? (
                    <ChevronDown size={12} className="text-[#888] shrink-0" />
                  ) : (
                    <ChevronRight size={12} className="text-[#888] shrink-0" />
                  )}
                  <span className="text-[#d4d4d4] font-mono text-[11px]">{bab.title}</span>
                </button>
                {expanded && (
                  <div className="px-3 pb-3 pt-1 space-y-3">
                    <p className="text-[11px] text-[#a0a0a0] leading-relaxed">
                      {bab.pitch}
                    </p>
                    {bab.sections.map((section, idx) => (
                      <div key={idx} className="border-l border-[#4a90e2]/40 pl-3">
                        <h4 className="text-[#4a90e2] font-mono text-[10px] uppercase tracking-wider mb-1.5">
                          {section.heading}
                        </h4>
                        {section.body && (
                          <p className="text-[11px] text-[#b0b0b0] leading-relaxed whitespace-pre-wrap mb-2">
                            {section.body}
                          </p>
                        )}
                        {section.code && (
                          <pre className="bg-[#0d0d0d] border border-[#2a2a2a] rounded p-2 text-[10px] font-mono text-[#d4d4d4] overflow-x-auto whitespace-pre leading-relaxed">
                            {section.code}
                          </pre>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <div className="px-3 py-2 border-t border-[#2a2a2a] bg-[#1a1a1a] flex justify-end">
          <button
            onClick={onClose}
            className="px-3 py-1 bg-[#2a2a2a] hover:bg-[#333] text-[#d4d4d4] rounded text-[11px] font-mono transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
