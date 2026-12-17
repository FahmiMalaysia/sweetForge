import { describe, expect, it } from "vitest";
import { checkJoystickCode, EXPECTED_CODE } from "./checks";

describe("first joystick player code validation", () => {
  it("accepts the tutorial's sample code", () => {
    expect(checkJoystickCode(EXPECTED_CODE)).toBe(true);
  });

  it("accepts qualified globals, decimals and reversed multiplication", () => {
    const code = `on tick:
    if g.joy_on != 0:
        velocity(vx=g.joy_x * 300.5)
    else:
        velocity(vx=0.0)`;
    expect(checkJoystickCode(code)).toBe(true);
  });

  it("accepts numbered prefixes for additional Joystick widgets", () => {
    const code = `on tick:
    if g.joy2_on == True:
        velocity(vx=350*g.joy2_x)
    else:
        velocity(vx=0)`;
    expect(checkJoystickCode(code)).toBe(true);
  });

  it("rejects conditions that move only when the joystick is off", () => {
    for (const condition of ["joy_on == false", "joy_on == 0", "joy_on != true", "joy_on != on"]) {
      const code = `on tick:\n    if ${condition}:\n        velocity(vx=300*joy_x)\n    else:\n        velocity(vx=0)`;
      expect(checkJoystickCode(code), condition).toBe(false);
    }
  });

  it("does not pass when the whole sample is commented out", () => {
    const commented = EXPECTED_CODE.split("\n").map((line) => `# ${line}`).join("\n");
    expect(checkJoystickCode(commented)).toBe(false);
  });

  it("requires movement in the if branch and stop in the else branch", () => {
    const misplaced = `on tick:
    if joy_on:
        velocity(vx=0)
    else:
        velocity(vx=300*joy_x)`;
    expect(checkJoystickCode(misplaced)).toBe(false);
  });

  it("requires an on-tick event and a paired else", () => {
    expect(checkJoystickCode(`if joy_on:\n    velocity(vx=300*joy_x)\nvelocity(vx=0)`)).toBe(false);
    expect(checkJoystickCode(`on tick:\n    if joy_on:\n        velocity(vx=300*joy_x)`)).toBe(false);
  });
});
