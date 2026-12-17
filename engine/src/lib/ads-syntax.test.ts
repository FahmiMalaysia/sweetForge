/**
 * Test that has_ads + play_ad syntax parses correctly.
 *
 * Run: npx vitest run ads-syntax.test.ts
 */
import { describe, it, expect } from 'vitest';
import { parseScript } from './scriptEngine';

describe('ADS syntax parsing', () => {
  it('parses basic if with has_ads', () => {
    const script = `if has_ads:\n    play_ad`;
    expect(() => parseScript(script)).not.toThrow();
  });

  it('parses if/else with has_ads', () => {
    const script = `if has_ads:\n    play_ad\nelse:\n    hide = true`;
    expect(() => parseScript(script)).not.toThrow();
  });

  it('parses if/elif/else chain', () => {
    const script = `if has_ads:\n    play_ad\nelif g.level > 5:\n    print("high")\nelse:\n    hide = true`;
    expect(() => parseScript(script)).not.toThrow();
  });

  it('parses inside event handler', () => {
    const script = `on tick:\n    if has_ads:\n        play_ad`;
    expect(() => parseScript(script)).not.toThrow();
  });

  it('parses function call with parens', () => {
    const script = `result = has_ads()`;
    expect(() => parseScript(script)).not.toThrow();
  });

  it('parses play_ad() with parens', () => {
    const script = `play_ad()`;
    expect(() => parseScript(script)).not.toThrow();
  });

  it('parses play_ad(Banner)', () => {
    const script = `play_ad(Banner)`;
    expect(() => parseScript(script)).not.toThrow();
  });

  it('parses play_ad(interstitial)', () => {
    const script = `play_ad(interstitial)`;
    expect(() => parseScript(script)).not.toThrow();
  });

  it('parses a request without claiming the ad was watched', () => {
    const script = `on touch:\n    if has_ads:\n        play_ad("interstitial")`;
    expect(() => parseScript(script)).not.toThrow();
  });

  it('parses quoted AdMob ad-type strings', () => {
    expect(() => parseScript(`play_ad("banner")\nplay_ad("interstitial")`)).not.toThrow();
  });

  it('parses has_ads in boolean expression', () => {
    const script = `if has_ads and g.level > 3:\n    play_ad`;
    expect(() => parseScript(script)).not.toThrow();
  });

  it('parses bare play_ad as statement', () => {
    const script = `on touch:\n    play_ad`;
    expect(() => parseScript(script)).not.toThrow();
  });
});
