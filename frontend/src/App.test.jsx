import { describe, expect, it } from "vitest";
import { sampleToChartPoints } from "./signal.js";

describe("sampleToChartPoints", () => {
  it("keeps amplitude and filtered values aligned for charting", () => {
    expect(sampleToChartPoints({ amplitude: [0.2, 0.4], filtered: [0.1, 0.3] })).toEqual([
      { index: 0, value: 0.2, filtered: 0.1 },
      { index: 1, value: 0.4, filtered: 0.3 },
    ]);
  });

  it("rejects malformed or non-finite signal samples", () => {
    expect(() => sampleToChartPoints({ amplitude: [1], filtered: [] })).toThrow("matching numeric arrays");
    expect(() => sampleToChartPoints({ amplitude: [NaN], filtered: [0.5] })).toThrow("matching numeric arrays");
  });
});
