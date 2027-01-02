/** SRD Leadership table. */

const COHORT = [0, 0, 1, 2, 3, 3, 4, 5, 5, 6, 7, 7, 8, 9, 10, 10, 11, 12, 12, 13, 14, 15, 15, 16, 17, 17];
const FOLLOWERS = {
  10: [5], 11: [6], 12: [8], 13: [10, 1], 14: [15, 1], 15: [20, 2, 1], 16: [25, 2, 1], 17: [30, 3, 1, 1], 18: [35, 3, 1, 1],
  19: [40, 4, 2, 1, 1], 20: [50, 5, 3, 2, 1], 21: [60, 6, 3, 2, 1, 1], 22: [75, 7, 4, 2, 2, 1], 23: [90, 9, 5, 3, 2, 1],
  24: [110, 11, 6, 3, 2, 1], 25: [135, 13, 7, 4, 2, 2],
};
export function leadershipTable(score) {
  const s = Math.max(0, Math.min(25, Math.trunc(Number(score) || 0)));
  const row = FOLLOWERS[s] || [];
  return { cohortLevel: COHORT[s], followers: [0, 1, 2, 3, 4, 5].map((i) => row[i] || 0) };
}
