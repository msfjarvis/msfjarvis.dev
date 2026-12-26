import { sitePalette } from "./site-palette.ts";
import assert from "node:assert/strict";
import test from "node:test";

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const num = Number.parseInt(clean, 16);

  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const [rs, gs, bs] = [r, g, b].map((channel) => {
    const s = channel / 255;

    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });

  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}

function contrastRatio(first: string, second: string): number {
  const l1 = relativeLuminance(hexToRgb(first));
  const l2 = relativeLuminance(hexToRgb(second));
  const [lighter, darker] = l1 > l2 ? [l1, l2] : [l2, l1];

  return (lighter + 0.05) / (darker + 0.05);
}

const WCAG_AA_NORMAL_TEXT = 4.5;

void test("light and dark palette text tokens meet WCAG AA contrast on primary and subtle surfaces", () => {
  for (const [mode, palette] of Object.entries(sitePalette)) {
    for (const fg of ["text", "text-2", "text-3", "accent"] as const) {
      for (const bg of ["bg", "bg-subtle"] as const) {
        const ratio = contrastRatio(palette[fg], palette[bg]);

        assert.ok(
          ratio >= WCAG_AA_NORMAL_TEXT,
          `${mode} ${fg} (${palette[fg]}) on ${bg} (${palette[bg]}) has contrast ${ratio.toFixed(2)}:1, expected >= ${WCAG_AA_NORMAL_TEXT}:1`,
        );
      }
    }

    const accentOnSubtle = contrastRatio(palette.accent, palette["accent-subtle"]);

    assert.ok(
      accentOnSubtle >= WCAG_AA_NORMAL_TEXT,
      `${mode} accent (${palette.accent}) on accent-subtle (${palette["accent-subtle"]}) has contrast ${accentOnSubtle.toFixed(2)}:1, expected >= ${WCAG_AA_NORMAL_TEXT}:1`,
    );

    const bgOnAccent = contrastRatio(palette.bg, palette.accent);

    assert.ok(
      bgOnAccent >= WCAG_AA_NORMAL_TEXT,
      `${mode} bg (${palette.bg}) on accent (${palette.accent}) has contrast ${bgOnAccent.toFixed(2)}:1, expected >= ${WCAG_AA_NORMAL_TEXT}:1`,
    );
  }
});
