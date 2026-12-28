import { describe, expect, it } from "vitest";
import frame from "../app.css?raw";
import tokens from "../tokens.css?raw";

type Color = readonly number[];

const hex = (value: string): Color => [1, 3, 5].map((at) => parseInt(value.slice(at, at + 2), 16));
const mix = (top: Color, below: Color, share: number): Color => top.map((value, i) => value * share + below[i] * (1 - share));

function luminance(color: Color): number {
  const [r, g, b] = color.map((value) => (value / 255 <= 0.03928 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: Color, b: Color): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

/** The last theme block that sets a token, so that the shared :root part counts for the first theme only. */
function token(theme: string, name: string): Color {
  const block = tokens.slice(tokens.indexOf(`[data-theme="${theme}"]`)).split("}")[0];
  return hex(block.match(new RegExp(`${name}: (#[0-9A-F]{6})`))![1]);
}

describe("the glass of the phone's menu", () => {
  const [light, dark] = [...frame.matchAll(/--glass: (\d+)%/g)].map((match) => Number(match[1]) / 100);
  const tint = Number(frame.match(/var\(--series-forest\) (\d+)%/)![1]) / 100;

  it.each([
    ["notebook", light, "#000000"], ["chalk", light, "#000000"],
    ["notebook_dark", dark, "#FFFFFF"], ["chalk_dark", dark, "#FFFFFF"],
  ])("keeps labels readable in %s, whatever scrolls behind it", (theme, glass, worst) => {
    const bar = mix(token(theme, "--panel"), hex(worst), glass);
    const highlight = mix(token(theme, "--series-forest"), bar, tint);
    expect(contrast(token(theme, "--ink"), bar)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token(theme, "--ink"), highlight)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token(theme, "--menu-accent"), highlight)).toBeGreaterThanOrEqual(4.5);
  });
});
