/**
 * vertexColor — generates a distinct color for each polygon vertex index.
 *
 * Uses the golden-ratio hue distribution (137.5° per step) so even vertices
 * close to each other in index get visually distinct colors. Each vertex
 * gets a fixed hue with consistent S/L so the palette stays readable.
 *
 * Used by the polygon editor to color vertex drag handles on canvas and
 * the matching numeric input rows in the properties panel, so the user can
 * correlate which handle they're editing without having to read the index.
 */

/**
 * Returns an HSL color string for a given vertex index.
 * Same index always returns the same color (deterministic).
 */
export function vertexColor(index: number): string {
  // Golden ratio conjugate — gives maximum hue separation between
  // consecutive indices. Without this, evenly-spaced hues (e.g. 0, 60, 120)
  // would repeat quickly for polygons with many vertices.
  const GOLDEN_RATIO_CONJUGATE = 137.508;
  const hue = (index * GOLDEN_RATIO_CONJUGATE) % 360;
  // High saturation + medium lightness so colors are vivid on the dark canvas
  // background but not eye-burning. Lightness 55% keeps it readable on both
  // white vertex handles (border) and dark property panel rows.
  return `hsl(${hue.toFixed(0)}, 85%, 55%)`;
}

/**
 * Returns a darker variant for borders/labels on light backgrounds.
 */
export function vertexColorDark(index: number): string {
  const GOLDEN_RATIO_CONJUGATE = 137.508;
  const hue = (index * GOLDEN_RATIO_CONJUGATE) % 360;
  return `hsl(${hue.toFixed(0)}, 80%, 35%)`;
}
