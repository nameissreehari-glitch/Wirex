export function sampleToChartPoints(sample) {
  if (
    !Array.isArray(sample?.amplitude) ||
    !Array.isArray(sample?.filtered) ||
    sample.amplitude.length === 0 ||
    sample.amplitude.length !== sample.filtered.length ||
    !sample.amplitude.every(Number.isFinite) ||
    !sample.filtered.every(Number.isFinite)
  ) {
    throw new Error("expected matching numeric arrays");
  }
  return sample.amplitude.map((value, index) => ({ index, value, filtered: sample.filtered[index] }));
}
