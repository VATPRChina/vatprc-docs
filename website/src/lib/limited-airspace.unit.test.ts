import { parsePolygon } from "./limited-airspace";
import { expect, test } from "vitest";

test("validates coordinate pairs and closure", () => {
  expect(parsePolygon("21,115\n22,115\n22,116\n21,115")).toEqual([
    { lat: 21, lon: 115 },
    { lat: 22, lon: 115 },
    { lat: 22, lon: 116 },
    { lat: 21, lon: 115 },
  ]);
  for (const point of ["", ",", "91,0", "0,181", "0,0,0", "a,2", "0"]) {
    expect(parsePolygon(`21,115\n${point}\n22,116\n21,115`)).toBeUndefined();
  }
});
