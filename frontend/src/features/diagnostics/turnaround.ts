/** 6 → "6 hrs", 24 → "1 day", 72 → "3 days" */
export const formatTurnaround = (hours: number) =>
  hours < 24
    ? `${hours} hr${hours === 1 ? '' : 's'}`
    : `${Math.round(hours / 24)} day${hours < 36 ? '' : 's'}`;
