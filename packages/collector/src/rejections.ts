const EXPLANATIONS: Record<string, string> = {
  too_much_per_response: "held more tokens than their responses could",
  too_much_per_hour: "held more usage than one person could reach in an hour",
  account_full: "did not fit, because your account stores as much as it can. Delete an old device on the website to make room",
};

/** Explains why the server did not store some of the totals. It may know reasons that this version does not. */
export function describeRejections(reasons: string[]): string[] {
  return [...Map.groupBy(reasons, (reason) => reason)].map(([reason, { length }]) => {
    if (reason === "hour_in_future" || reason === "hour_too_old") {
      return `${length} hourly totals had an impossible date. Check this machine's clock.`;
    }
    const explanation = EXPLANATIONS[reason];
    if (explanation) return `${length} hourly totals ${explanation}.`;
    return `The server did not accept ${length} hourly totals: ${reason.replaceAll("_", " ")}.`;
  });
}
