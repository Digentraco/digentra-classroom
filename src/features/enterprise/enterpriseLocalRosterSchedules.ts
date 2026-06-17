import type { RosterSyncFrequency } from "./types";

export function nextLocalRosterSyncRunAt(frequency: RosterSyncFrequency) {
  if (frequency === "manual") {
    return undefined;
  }

  const next = new Date();

  if (frequency === "hourly") {
    next.setHours(next.getHours() + 1);
  } else if (frequency === "daily") {
    next.setDate(next.getDate() + 1);
  } else {
    next.setDate(next.getDate() + 7);
  }

  return next.toISOString();
}
