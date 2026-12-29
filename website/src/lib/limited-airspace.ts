import type { components } from "./api";

export const parsePolygon = (value: string) => {
  const points: components["schemas"]["LimitedAirspacePoint"][] = [];
  for (const line of value.trim().split(/\r?\n/)) {
    const [lat, lon, ...extra] = line.split(",").map((part) => (part.trim() ? Number(part) : NaN));
    if (extra.length || !(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return;
    points.push({ lat, lon });
  }
  const first = points[0];
  const last = points[points.length - 1];
  if (points.length >= 4 && first.lat === last.lat && first.lon === last.lon) return points;
};
