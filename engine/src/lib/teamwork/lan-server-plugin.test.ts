import { describe, expect, it } from "vitest";

import {
  buildLanShareToken,
  buildLanWebSocketUrl,
  isValidLanIPv4,
  isAdvertisableLanIPv4,
  isValidLanPort,
  parseLanShareToken,
  resolveLanHostIp,
} from "./lan-server-plugin";

describe("LAN collaboration tokens", () => {
  it("round-trips a share token with its explicit port and room", () => {
    const token = buildLanShareToken({
      hostIp: "192.168.43.1",
      port: 8123,
      roomId: "X4F-9K2",
    });
    expect(parseLanShareToken(token)).toEqual({
      hostIp: "192.168.43.1",
      port: 8123,
      roomId: "X4F-9K2",
    });
  });

  it("parses the actual raw WebSocket invite URL, including encoded room names", () => {
    const wsUrl = buildLanWebSocketUrl("192.168.1.20", "applet-engine:X4F-9K2", 7778);
    expect(parseLanShareToken(wsUrl)).toEqual({
      hostIp: "192.168.1.20",
      port: 7778,
      roomId: "applet-engine:X4F-9K2",
    });
  });

  it("rejects invalid IPs and ports when constructing LAN invites", () => {
    expect(() => buildLanWebSocketUrl("192.168.1.20", "room", 1.5)).toThrow("LAN port");
    expect(buildLanWebSocketUrl("127.0.0.1", "room")).toBe("ws://127.0.0.1:7777/room");
    expect(() => buildLanShareToken({ hostIp: "192.168.1.20", roomId: "room", port: 65536 })).toThrow("LAN port");
  });

  it("rejects malformed tokens and invalid ports", () => {
    expect(parseLanShareToken("lan://join?host=192.168.1.2&port=0&room=ABC-DEF")).toBeNull();
    expect(parseLanShareToken("lan://join?host=192.168.1.2&port=65536&room=ABC-DEF")).toBeNull();
    expect(parseLanShareToken("lan://join?host=192.168.1.2&room=ABC-DEF")).toEqual({
      hostIp: "192.168.1.2",
      port: 7777,
      roomId: "ABC-DEF",
    });
    expect(parseLanShareToken("lan://join?host=192.168.1.2&port=7777junk&room=ABC-DEF")).toBeNull();
    expect(parseLanShareToken("lan://join?host=192.168.1.2&port=7.777e3&room=ABC-DEF")).toBeNull();
    expect(parseLanShareToken("lan://join?host=192.168.1.2&port=&room=ABC-DEF")).toBeNull();
    expect(parseLanShareToken("lan://join?host=192.168.1.2&port=7777&port=7778&room=ABC-DEF")).toBeNull();
    expect(parseLanShareToken("lan://join?host=127.0.0.1&port=7777&room=ABC-DEF")).toBeNull();
    expect(parseLanShareToken("wss://192.168.1.2:7777/ABC-DEF")).toBeNull();
    expect(parseLanShareToken("not-a-lan-token")).toBeNull();
    expect(isValidLanPort(7777)).toBe(true);
    expect(isValidLanPort(0)).toBe(false);
    expect(isValidLanPort(1.5)).toBe(false);
    expect(isValidLanPort("7777")).toBe(false);
  });

  it("validates dotted-decimal IPv4 addresses", () => {
    expect(isValidLanIPv4("192.168.43.1")).toBe(true);
    expect(isValidLanIPv4("255.0.0.1")).toBe(true);
    expect(isValidLanIPv4("192.168.1")).toBe(false);
    expect(isValidLanIPv4("192.168.1.999")).toBe(false);
    expect(isValidLanIPv4("192.168.001.1")).toBe(false);
    expect(isValidLanIPv4("192.168.1.\\\\d")).toBe(false);
    expect(isAdvertisableLanIPv4("127.0.0.1")).toBe(false);
    expect(isAdvertisableLanIPv4("192.168.1.20")).toBe(true);
  });

  it("uses the selected host interface instead of the plugin's default IP", () => {
    const status = {
      lanIp: "192.168.1.20",
      hostIps: ["192.168.1.20", { ip: "192.168.43.1" }],
    };
    expect(resolveLanHostIp(status, "192.168.43.1")).toBe("192.168.43.1");
    expect(resolveLanHostIp(status)).toBe("192.168.1.20");
    expect(resolveLanHostIp({ lanIp: "127.0.0.1", hostIps: [] })).toBeNull();
    expect(resolveLanHostIp({ lanIp: "0.0.0.0", hostIps: ["255.255.255.255"] })).toBeNull();
  });
});
