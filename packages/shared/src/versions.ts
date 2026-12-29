/** Compares versions such as "0.10.2" by number. Anything after a dash is ignored. */
export function compareVersions(left: string, right: string): number {
  const numbers = (version: string) => version.split("-")[0]!.split(".").map(Number);
  const [leftNumbers, rightNumbers] = [numbers(left), numbers(right)];
  for (let index = 0; index < 3; index += 1) {
    const difference = (leftNumbers[index] || 0) - (rightNumbers[index] || 0);
    if (difference !== 0) return difference;
  }
  return 0;
}
