// Geometry of the level ring around the mic, in CSS pixels, from the measured
// canvas and mic button sizes (so it works at every breakpoint).
export function ringGeometry(canvasCss: number, micCss: number) {
  const r0 = micCss / 2 + Math.max(3, micCss * 0.06); // starts just outside the button
  const room = Math.max(4, canvasCss / 2 - r0 - 2);
  return { r0, base: Math.min(4, room * 0.2), span: room * 0.8, width: Math.max(2, micCss * 0.035) };
}
