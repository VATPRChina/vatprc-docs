import { expect, test as baseTest } from "vitest";
import { getClient } from "../../../../../lib/backend.js";
import type { components } from "../../../../../lib/api/schema.js";

const path = "/api/airspace/areas/limited/applications";
const review = "/api/airspace/areas/limited/applications/{id}/review";
type Request = components["schemas"]["LimitedAirspaceRequest"];
const center = { lat: 21, lon: 115 };
const body: Request = {
  start: "2099-10-31T10:00:00Z",
  end: "2099-10-31T12:59:00Z",
  kind: "restricted",
  lower_ft: 0,
  upper_ft: 10000,
  label: "Test area",
  boundary: { kind: "circle", center, radius_nm: 10.8 },
};

const test = baseTest
  .extend("applicant", async ({}) => getClient(["airspace-applicant"]))
  .extend("operations", async ({}) => getClient(["operation-director"]))
  .extend("division", async ({}) => getClient(["division-director"]));

test("applicants only see their own requests and inherited directors can review", async ({
  applicant,
  operations,
  division,
}) => {
  const assistant = await getClient(["operation-director-assistant"]);
  expect((await assistant.GET(path)).response.status).toBe(403);
  expect((await assistant.POST(path, { body })).response.status).toBe(403);
  expect((await operations.POST(path, { body })).response.status).toBe(403);
  const label = crypto.randomUUID();
  expect(
    (await applicant.POST(path, { body: { ...body, label } })).response.status,
  ).toBe(204);
  const application = (await division.GET(path)).data!.find(
    (a) => a.request.label === label,
  )!;
  expect(application).toMatchObject({
    applicant: {
      id: expect.any(String),
      cid: expect.any(String),
      full_name: "",
      roles: expect.arrayContaining(["airspace-applicant"]),
      direct_roles: expect.arrayContaining(["airspace-applicant"]),
      created_at: expect.any(String),
      updated_at: expect.any(String),
    },
    approved: null,
    request: { kind: "restricted", boundary: body.boundary },
  });
  const other = await getClient(["airspace-applicant"]);
  expect((await other.GET(path)).data).toEqual([]);
  expect((await applicant.GET(path)).data).toEqual([application]);
  const params = { path: { id: application.id } };
  const decision = { params, body: { approved: true } };
  expect((await applicant.PUT(review, decision)).response.status).toBe(403);
  expect((await assistant.PUT(review, decision)).response.status).toBe(403);
  const missing = await operations.PUT(review, {
    params: { path: { id: "00000000000000000000000000" } },
    body: decision.body,
  });
  expect(missing.response.status).toBe(404);
  expect((await division.PUT(review, decision)).response.status).toBe(204);
  expect(
    (await operations.PUT(review, { params, body: { approved: false } }))
      .response.status,
  ).toBe(409);
  expect((await applicant.GET(path)).data).toContainEqual({
    ...application,
    approved: true,
  });
});

test("invalid requests fail and a closed triangle can be rejected", async ({
  operations,
  applicant,
}) => {
  const points = [center, { lat: 22, lon: 115 }, { lat: 22, lon: 116 }];
  const invalidRequests: Partial<Request>[] = [
    { end: body.start },
    { upper_ft: 0 },
    { label: " " },
    {
      boundary: { kind: "circle", center: { lat: 91, lon: 115 }, radius_nm: 1 },
    },
    { boundary: { kind: "circle", center, radius_nm: 0 } },
    {
      boundary: { kind: "polygon", points: [...points, { lat: 23, lon: 115 }] },
    },
    { boundary: { kind: "polygon", points: [center, points[1], center] } },
  ];
  for (const invalid of invalidRequests) {
    expect(
      (await applicant.POST(path, { body: { ...body, ...invalid } })).response
        .status,
    ).toBe(400);
  }
  const boundary: Request["boundary"] = {
    kind: "polygon",
    points: [...points, center],
  };
  const label = crypto.randomUUID();
  expect(
    (await applicant.POST(path, { body: { ...body, label, boundary } }))
      .response.status,
  ).toBe(204);
  const application = (await operations.GET(path)).data!.find(
    (a) => a.request.label === label,
  )!;
  expect(application.request.boundary).toEqual(boundary);
  expect(
    (
      await operations.PUT(review, {
        params: { path: { id: application.id } },
        body: { approved: false },
      })
    ).response.status,
  ).toBe(204);
  expect((await applicant.GET(path)).data).toContainEqual({
    ...application,
    approved: false,
  });
});
