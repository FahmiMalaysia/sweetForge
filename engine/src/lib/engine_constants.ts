import { BlockType } from "./types";

export const BLOCK_DEFS: Record<
  string,
  {
    label: string;
    category: string;
    params: string[];
    outPins: string[];
    inPin: boolean;
  }
> = {
  event_run: {
    label: "If Run",
    category: "event",
    params: [],
    outPins: ["out"],
    inPin: false,
  },
  event_tick: {
    label: "Update (Every Frame)",
    category: "event",
    params: [],
    outPins: ["out"],
    inPin: false,
  },
  event_load: {
    label: "On Start / Clone",
    category: "event",
    params: [],
    outPins: ["out"],
    inPin: false,
  },
  event_screen_touch: {
    label: "Screen Touched",
    category: "event",
    params: ["touchType"],
    outPins: ["out"],
    inPin: false,
  },
  event_obj_touch: {
    label: "Object Touched",
    category: "event",
    params: ["touchType"],
    outPins: ["out"],
    inPin: false,
  },
  event_joystick: {
    label: "Joystick Moved",
    category: "event",
    params: [],
    outPins: ["out"],
    inPin: false,
  },

  action_set_var: {
    label: "Set Variable",
    category: "action",
    params: ["varName", "value"],
    outPins: ["out"],
    inPin: true,
  },
  action_set_text: {
    label: "Set Text!",
    category: "action",
    params: ["text"],
    outPins: ["out"],
    inPin: true,
  },
  action_get_prop: {
    label: "Get Property",
    category: "action",
    params: ["property", "targetVar"],
    outPins: ["out"],
    inPin: true,
  },
  action_set_sprite: {
    label: "Set Sprite Asset",
    category: "action",
    params: ["assetType", "assetValue"],
    outPins: ["out"],
    inPin: true,
  },
  action_set_opacity: {
    label: "Set Opacity",
    category: "action",
    params: ["opacity"],
    outPins: ["out"],
    inPin: true,
  },
  action_transform: {
    label: "Set Transform",
    category: "action",
    params: ["x", "y", "sX", "sY", "rot"],
    outPins: ["out"],
    inPin: true,
  },
  action_velocity: {
    label: "Set Velocity",
    category: "action",
    params: ["vx", "vy", "vrot"],
    outPins: ["out"],
    inPin: true,
  },
  action_destroy: {
    label: "Destroy Object",
    category: "action",
    params: [],
    outPins: ["out"],
    inPin: true,
  },
  action_play_sound: {
    label: "Play Sound",
    category: "action",
    params: ["soundAssetId", "volume"],
    outPins: ["out"],
    inPin: true,
  },
  action_create: {
    label: "Create Object",
    category: "action",
    params: ["objName", "x", "y", "vx", "vy"],
    outPins: ["out"],
    inPin: true,
  },
  action_camera_follow: {
    label: "Camera Follow",
    category: "action",
    params: ["targetObj", "smooth"],
    outPins: ["out"],
    inPin: true,
  },
  action_save_ram: {
    label: "Save (RAM)",
    category: "action",
    params: ["key", "value"],
    outPins: ["out"],
    inPin: true,
  },
  action_load_ram: {
    label: "Load (RAM)",
    category: "action",
    params: ["key", "targetVar"],
    outPins: ["out"],
    inPin: true,
  },
  action_save_storage: {
    label: "Save (Storage)",
    category: "action",
    params: ["key", "value"],
    outPins: ["out"],
    inPin: true,
  },
  action_load_storage: {
    label: "Load (Storage)",
    category: "action",
    params: ["key", "targetVar"],
    outPins: ["out"],
    inPin: true,
  },

  control_if_var: {
    label: "If Variable",
    category: "control",
    params: ["condition"],
    outPins: ["true", "false"],
    inPin: true,
  },
  control_if_col: {
    label: "If Collision",
    category: "control",
    params: ["targetName"],
    outPins: ["true", "false"],
    inPin: true,
  },
  control_wait: {
    label: "Wait (sec)",
    category: "control",
    params: ["time"],
    outPins: ["out"],
    inPin: true,
  },
  control_repeat: {
    label: "Repeat",
    category: "control",
    params: ["times"],
    outPins: ["loop", "out"],
    inPin: true,
  },
  control_load_scene: {
    label: "Load Scene",
    category: "control",
    params: ["sceneName"],
    outPins: [],
    inPin: true,
  },
};