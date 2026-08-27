/**
 * @fileoverview Pure domain net score calculation logic.
 * KPSS Standard Formula: Net = Correct - (Wrong / 4)
 */

export function calculateNet(correct: number, wrong: number): number {
  return correct - wrong / 4.0;
}
