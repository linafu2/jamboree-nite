/**
 * Where a Jamboree board space sits on the board's 8 x 6 grid: the 24 spaces
 * run clockwise around the edge, starting from the top-left corner.
 *
 * @param index - The space's index, 0 to 23
 * @returns the CSS grid column and row for the space
 */
export function getSpaceGridPosition(index: number) {
  if (index < 8) return { gridColumn: index + 1, gridRow: 1 };
  if (index < 12) return { gridColumn: 8, gridRow: index - 6 };
  if (index < 20) return { gridColumn: 20 - index, gridRow: 6 };
  return { gridColumn: 1, gridRow: 25 - index };
}
