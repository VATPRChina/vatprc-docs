import { expect, test } from "vitest";
import { getClient } from "../../lib/backend.js";
import { controllerCid } from "../../lib/vatsim-server.js";

test("GET /api/users/me/atc/online-time returns quarter and lifetime totals by position", async () => {
  const controller = await getClient(["controller"], {
    cid: controllerCid,
  });

  const { data, error, response } = await controller.GET(
    "/api/users/me/atc/online-time",
  );

  expect(error).toBeFalsy();
  expect(response.status).toBe(200);

  const asOf = new Date(data.as_of);
  const quarter = Math.floor(asOf.getUTCMonth() / 3) + 1;
  const periodStart = new Date(
    Date.UTC(asOf.getUTCFullYear(), (quarter - 1) * 3, 1),
  );

  expect(data).toEqual({
    period: `${asOf.getUTCFullYear()}Q${quarter}`,
    period_start: expect.any(String),
    as_of: expect.any(String),
    total_seconds: 0,
    by_position: { S1: 0, S2: 0, S3: 0, "C1+": 0 },
    lifetime: {
      total_seconds: 3600,
      by_position: { S1: 0, S2: 3600, S3: 0, "C1+": 0 },
    },
  });
  expect(Number.isNaN(asOf.getTime())).toBe(false);
  expect(new Date(data.period_start).getTime()).toBe(periodStart.getTime());
});
