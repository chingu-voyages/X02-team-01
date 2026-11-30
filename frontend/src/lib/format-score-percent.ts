/** Format a score already expressed on the 0–100 scale for display only. */
export function formatScorePercent(scorePercent: number | null): string {
  return scorePercent === null ? "—" : `${Math.round(scorePercent)}%`;
}
