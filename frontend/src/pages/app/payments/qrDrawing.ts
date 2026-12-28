/** Modules on each side, as in a small QR Code. */
export const SIZE = 25;
/** Side of the squares in three of the corners. */
const FINDER = 7;

/**
 * Whether the module belongs to one of the three squares of the corners, or
 * to the clear line around them, and then whether it is dark; null for the
 * other modules.
 */
function finderModule(column: number, row: number): boolean | null {
  const far = SIZE - FINDER;
  for (const [left, top] of [
    [0, 0],
    [far, 0],
    [0, far],
  ]) {
    const [x, y] = [column - left, row - top];
    if (x >= -1 && x <= FINDER && y >= -1 && y <= FINDER) {
      const fromEdge = Math.min(x, y, FINDER - 1 - x, FINDER - 1 - y);
      return fromEdge === 0 || fromEdge >= 2;
    }
  }
  return null;
}

/** The dark modules, always the same ones for the same text. */
export function darkModules(text: string): string {
  // FNV-1a over the text, and then xorshift: enough to look different for
  // each code, which is all this drawing has to do.
  let state = 0x811c9dc5;
  for (const character of text) {
    state = Math.imul(state ^ character.codePointAt(0)!, 0x01000193);
  }
  state ||= 1;

  let path = "";
  for (let row = 0; row < SIZE; row += 1) {
    for (let column = 0; column < SIZE; column += 1) {
      state ^= state << 13;
      state ^= state >>> 17;
      state ^= state << 5;
      if (finderModule(column, row) ?? (state & 1) === 1) {
        path += `M${column} ${row}h1v1h-1z`;
      }
    }
  }
  return path;
}
