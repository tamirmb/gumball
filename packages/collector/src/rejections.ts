/** Explains why the server did not store some of the totals. It may know reasons that this version does not. */
export function describeRejections(reasons: string[]): string[] {
  return [...Map.groupBy(reasons, (reason) => reason)].map(([reason, { length }]) => {
    if (reason === "hour_in_future" || reason === "hour_too_old") {
      return `${length} hourly totals had an impossible date. Check this machine's clock.`;
    }
    return `The server did not accept ${length} hourly totals: ${reason.replaceAll("_", " ")}.`;
  });
}
