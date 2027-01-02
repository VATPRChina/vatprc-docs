import { expect, test as base } from "vitest";
import { getClient } from "../../lib/backend.js";

type Client = Awaited<ReturnType<typeof getClient>>;
const test = base.extend<{ pilot: Client }>({
  pilot: async ({}, use) => use(await getClient([])),
});

const search = (client: Client, departure: string, arrival: string) =>
  client.GET("/api/navdata/preferred-routes", {
    params: { query: { departure, arrival } },
  });

test("requires authentication", async () => {
  expect(
    (await search(await getClient(), "ZBAA", "ZSPD")).response.status,
  ).toBe(401);
});

test("counts both directions as one pair and allows repeats at the limit", async ({
  pilot,
}) => {
  expect((await search(pilot, "BAD", "ZSPD")).response.status).toBe(400);
  expect((await search(pilot, " zbaa ", "zspd")).data).toMatchObject([
    {
      departure: "ZBAA",
      arrival: "ZSPD",
      raw_route: expect.stringContaining("ELKUR"),
      remarks: "SOP",
    },
  ]);
  expect((await search(pilot, "ZBAA", "ZGGG")).data).toEqual([]);
  expect((await search(pilot, "ZSPD", "ZBAA")).data).toMatchObject([
    {
      departure: "ZSPD",
      arrival: "ZBAA",
      raw_route: expect.stringContaining("POMOK"),
    },
  ]);
  expect((await search(pilot, "ZBAA", "ZSSS")).response.status).toBe(429);
  expect((await search(pilot, "ZBAA", "ZSPD")).response.status).toBe(200);
  expect((await search(await getClient([]), "ZBAA", "ZSSS")).data).toEqual([]);
});

test("concurrent searches in both directions use one slot", async ({
  pilot,
}) => {
  const results = await Promise.all([
    search(pilot, "ZBAA", "ZSPD"),
    search(pilot, "ZSPD", "ZBAA"),
  ]);
  expect(results.map(({ response }) => response.status)).toEqual([200, 200]);
  expect((await search(pilot, "ZBAA", "ZGGG")).response.status).toBe(200);
});

test("volunteers have unlimited searches", async () => {
  const volunteer = await getClient(["volunteer"]);
  for (const arrival of ["ZSPD", "ZGGG", "ZSSS"]) {
    expect((await search(volunteer, "ZBAA", arrival)).response.status).toBe(
      200,
    );
  }
});
