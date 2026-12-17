/**
 * Teamwork module — unit tests for pure helpers.
 *
 * Avoids spinning up Yjs/WebRTC by only testing the pure functions
 * in types.ts and permissions.ts.
 */

import { describe, expect, it } from "vitest";

import {
  generateGuestName,
  generateRoomCode,
  pickLeastUsedColor,
  PEER_COLORS,
  qualityFromLatency,
  buildRelayWebSocketUrl,
  buildPublicInviteLink,
  type PeerRole,
} from "./types";
import { can, capabilitiesFor, describeRole, validateRoleTransition } from "./permissions";

describe("teamwork types", () => {
  describe("generateRoomCode", () => {
    it("produces 6-char code in XXX-XXX format", () => {
      const code = generateRoomCode();
      expect(code).toMatch(/^[A-Z2-9]{3}-[A-Z2-9]{3}$/);
    });

    it("avoids ambiguous characters 0/O/1/I", () => {
      for (let i = 0; i < 100; i++) {
        const code = generateRoomCode();
        expect(code).not.toMatch(/[01OI]/);
      }
    });

    it("generates different codes on subsequent calls", () => {
      const codes = new Set<string>();
      for (let i = 0; i < 50; i++) codes.add(generateRoomCode());
      // Extremely unlikely to collide 50 times in a row.
      expect(codes.size).toBeGreaterThan(40);
    });
  });

  describe("buildRelayWebSocketUrl", () => {
    it("converts http(s) config to the matching WebSocket protocol", () => {
      expect(buildRelayWebSocketUrl("applet-engine:X4F-9K2", "https://relay.example/"))
        .toBe("wss://relay.example/room/applet-engine%3AX4F-9K2");
      expect(buildRelayWebSocketUrl("room", "http://relay.example"))
        .toBe("ws://relay.example/room/room");
    });

    it("rejects a relay URL with an unsupported protocol", () => {
      expect(() => buildRelayWebSocketUrl("room", "ftp://relay.example")).toThrow("must be a ws://");
    });
  });

  describe("buildPublicInviteLink", () => {
    it("targets the mounted root route and encodes the room code", () => {
      const url = new URL(buildPublicInviteLink(" x4f-9k2 "));
      expect(url.pathname).toBe("/");
      expect(url.searchParams.get("room")).toBe("X4F-9K2");
    });
  });

  describe("generateGuestName", () => {
    it("matches Guest-<Word>-<NN> pattern", () => {
      const name = generateGuestName();
      expect(name).toMatch(/^Guest-[A-Z][a-z]+-\d{2}$/);
    });
  });

  describe("pickLeastUsedColor", () => {
    it("returns first palette color when nothing used", () => {
      expect(pickLeastUsedColor([])).toBe(PEER_COLORS[0]);
    });

    it("skips colors that are used and returns the least-used one", () => {
      // Mark every color as used once, then mark the first as used twice.
      // The least-used color should be any color used once (not the first).
      const usedOnce = [...PEER_COLORS];
      const usedTwice = [...usedOnce, PEER_COLORS[0]];
      const picked = pickLeastUsedColor(usedTwice);
      expect(picked).not.toBe(PEER_COLORS[0]);
      expect(PEER_COLORS).toContain(picked);
    });

    it("returns a palette color even when all are equally used", () => {
      const all = [...PEER_COLORS];
      const picked = pickLeastUsedColor(all);
      expect(PEER_COLORS).toContain(picked);
    });
  });

  describe("qualityFromLatency", () => {
    it("returns 'offline' for 0 latency (unknown)", () => {
      expect(qualityFromLatency(0)).toBe("offline");
    });

    it("returns 'good' for latency < 200ms", () => {
      expect(qualityFromLatency(50)).toBe("good");
      expect(qualityFromLatency(199)).toBe("good");
    });

    it("returns 'fair' for latency 200-499ms", () => {
      expect(qualityFromLatency(200)).toBe("fair");
      expect(qualityFromLatency(499)).toBe("fair");
    });

    it("returns 'poor' for latency >= 500ms", () => {
      expect(qualityFromLatency(500)).toBe("poor");
      expect(qualityFromLatency(2000)).toBe("poor");
    });
  });
});

describe("teamwork permissions", () => {
  describe("can", () => {
    it("grants all capabilities to host", () => {
      expect(can("host", "edit.scenes")).toBe(true);
      expect(can("host", "manage.permissions")).toBe(true);
    });

    it("grants edit + run to editor but not management", () => {
      expect(can("editor", "edit.scenes")).toBe(true);
      expect(can("editor", "edit.scripts")).toBe(true);
      expect(can("editor", "run.preview")).toBe(true);
      expect(can("editor", "manage.permissions")).toBe(false);
    });

    it("only grants run.preview to viewer", () => {
      expect(can("viewer", "run.preview")).toBe(true);
      expect(can("viewer", "edit.scenes")).toBe(false);
      expect(can("viewer", "edit.objects")).toBe(false);
      expect(can("viewer", "manage.permissions")).toBe(false);
    });
  });

  describe("capabilitiesFor", () => {
    it("returns full list for host", () => {
      const caps = capabilitiesFor("host");
      expect(caps).toContain("edit.scenes");
      expect(caps).toContain("manage.permissions");
      expect(caps.length).toBeGreaterThan(5);
    });

    it("returns limited list for viewer", () => {
      expect(capabilitiesFor("viewer")).toEqual(["run.preview"]);
    });
  });

  describe("describeRole", () => {
    it("returns non-empty description for each role", () => {
      for (const role of ["host", "editor", "viewer"] as PeerRole[]) {
        const desc = describeRole(role);
        expect(desc.length).toBeGreaterThan(10);
        expect(desc.toLowerCase()).toContain(role);
      }
    });
  });

  describe("validateRoleTransition", () => {
    it("allows host to manage any peer", () => {
      expect(validateRoleTransition("host", "editor", "viewer")).toBeNull();
      expect(validateRoleTransition("host", "viewer", "editor")).toBeNull();
    });

    it("blocks editor from managing permissions", () => {
      const result = validateRoleTransition("editor", "editor", "viewer");
      expect(result).not.toBeNull();
      expect(result).toContain("permission");
    });

    it("blocks non-host from demoting a host", () => {
      const result = validateRoleTransition("editor", "host", "editor");
      // Editor first fails the manage.permissions check.
      expect(result).not.toBeNull();
    });

    it("allows host transfer to editor but not to viewer", () => {
      expect(validateRoleTransition("host", "host", "editor")).toBeNull();
      expect(validateRoleTransition("host", "host", "viewer")).toContain("last host");
    });

    it("allows promoting to host (manager demotes previous host)", () => {
      expect(validateRoleTransition("host", "editor", "host")).toBeNull();
    });
  });
});
