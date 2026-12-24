import { getQuarterOptions, getRangeQuery, parseQuarterRange, RECENT_RANGE } from "./event-history";
import { describe, expect, test } from "vitest";

describe("event-history UTC quarter calculations", () => {
  test("parses quarter ranges strictly in UTC without local timezone drift", () => {
    expect(getRangeQuery("2026Q1")).toEqual({
      since: "2026-01-01T00:00:00Z",
      until: "2026-03-31T23:59:59Z",
    });
    expect(getRangeQuery("2026Q2")).toEqual({
      since: "2026-04-01T00:00:00Z",
      until: "2026-06-30T23:59:59Z",
    });
    expect(getRangeQuery("2026Q3")).toEqual({
      since: "2026-07-01T00:00:00Z",
      until: "2026-09-30T23:59:59Z",
    });
    expect(getRangeQuery("2026Q4")).toEqual({
      since: "2026-10-01T00:00:00Z",
      until: "2026-12-31T23:59:59Z",
    });
    expect(parseQuarterRange("2026Q5")).toBeNull();
  });

  test("computes recent and fallback ranges in UTC", () => {
    const now = new Date("2026-04-01T01:30:00Z");
    const expected = {
      since: "2026-01-01T01:30:00Z",
      until: "2026-04-01T01:30:00Z",
    };
    expect(getRangeQuery(RECENT_RANGE, now)).toEqual(expected);
    expect(getRangeQuery("invalid", now)).toEqual(expected);
  });

  test("generates 12 UTC quarter options across UTC quarter boundaries", () => {
    // 2026-04-01T01:00:00Z is already Q2 in UTC even though UTC-7/UTC-8 is still March 31
    const q2StartUtc = new Date("2026-04-01T01:00:00Z");
    const q2Options = getQuarterOptions(q2StartUtc).map((o) => o.value);
    expect(q2Options).toHaveLength(12);
    expect(q2Options.slice(0, 4)).toEqual(["2026Q2", "2026Q1", "2025Q4", "2025Q3"]);

    // 2026-03-31T20:00:00Z is still Q1 in UTC even though UTC+8 is already April 1
    const q1EndUtc = new Date("2026-03-31T20:00:00Z");
    const q1Options = getQuarterOptions(q1EndUtc).map((o) => o.value);
    expect(q1Options.slice(0, 4)).toEqual(["2026Q1", "2025Q4", "2025Q3", "2025Q2"]);
  });
});
