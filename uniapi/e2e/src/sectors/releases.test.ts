import { randomUUID } from "node:crypto";
import { expect, test as baseTest } from "vitest";
import { getClient } from "../../lib/backend.js";

const test = baseTest
  .extend("engineer", async ({}) => getClient(["software-engineer"]))
  .extend("controller", async ({}) => {
    const operator = await getClient(["controller-training-director-assistant"]);
    const controller = await getClient([]);
    const session = await controller.GET("/api/session");
    expect(session.response.status).toBe(200);

    const status = await operator.PUT("/api/users/{id}/atc/status", {
      params: { path: { id: session.data!.user.id } },
      body: {
        is_absent: false,
        is_visiting: false,
        rating: "C1",
        permissions: [
          { position_kind_id: "APP", state: "certified", solo_expires_at: null },
        ],
      },
    });
    expect(status.response.status).toBe(200);
    return controller;
  });

const collection = "/api/sectors/releases/{client}";
const resource = "/api/sectors/releases/{client}/{version}";
const download = "/api/sectors/releases/{client}/{version}/download";
const sha256 = "ab".repeat(32);

test("registers, hides, signs, rotates and deletes a beta release", async ({ engineer, controller }) => {
  const client = `test-${randomUUID().slice(0, 8)}`;
  const version = "2612.1-test.3";
  const params = { path: { client } };
  const item = { path: { client, version } };
  const stable = { version: "2612.1", size: 123, sha256 };
  const beta = {
    ...stable,
    version,
    identifier: "vatSys_Sector_Beta_2612_261129",
    test_key: "BETA-EXAMPLE",
  };

  expect((await controller.POST(collection, { params, body: stable })).response.status).toBe(403);
  expect((await engineer.GET(collection, { params })).response.status).toBe(403);
  const anonymous = await getClient();
  expect((await anonymous.GET(collection, { params })).response.status).toBe(401);
  expect((await engineer.POST(collection, { params, body: stable })).response.status).toBe(200);

  try {
    expect((await engineer.POST(collection, { params, body: beta })).response.status).toBe(200);
    expect((await engineer.POST(collection, { params, body: beta })).response.status).toBe(409);
    expect((await engineer.POST(collection, {
      params,
      body: { ...beta, version: "2612.1-test.4" },
    })).response.status).toBe(409);
    expect((await engineer.POST(collection, {
      params,
      body: { ...stable, version: "2612.2", identifier: "../outside" },
    })).response.status).toBe(400);

    const stableOnly = await controller.GET(collection, { params });
    expect(stableOnly.data?.releases).toEqual([stable]);
    expect(stableOnly.response.headers.get("cache-control")).toBe("no-store");
    expect((await controller.GET(download, { params: item })).response.status).toBe(404);

    const visible = await controller.GET(collection, {
      params,
      headers: { "X-VATPRC-Test-Keys": "BETA-EXAMPLE,TYPO" },
    });
    expect(visible.data).toEqual({
      releases: [stable, { ...stable, version }],
      invalid_test_keys: ["TYPO"],
    });

    const authorized = await controller.GET(download, {
      params: item,
      headers: { "X-VATPRC-Test-Keys": beta.test_key },
    });
    expect(authorized.response.status).toBe(200);
    expect(authorized.response.headers.get("cache-control")).toBe("no-store");
    const url = new URL(authorized.data!.url);
    expect(url.origin).toBe("https://r2.example.test");
    expect(url.pathname).toBe(`/sectors/navdata/${client}/${beta.identifier}.zip`);
    expect(url.searchParams.get("X-Amz-Credential")).toMatch(/^test-access-key\/\d{8}\/auto\/s3\/aws4_request$/);
    expect(url.searchParams.get("X-Amz-Expires")).toBe("300");
    expect(url.searchParams.get("X-Amz-SignedHeaders")).toBe("host");
    expect(url.searchParams.get("X-Amz-Signature")).toMatch(/^[a-f0-9]{64}$/);

    const replacement = { ...beta, test_key: "ROTATED-EXAMPLE", minimum_launcher_version: "1.2" };
    expect((await controller.PUT(resource, { params: item, body: replacement })).response.status).toBe(403);
    const updated = await engineer.PUT(resource, { params: item, body: replacement });
    expect(updated.data).toEqual({ ...stable, version, minimum_launcher_version: "1.2" });
    expect((await controller.GET(download, {
      params: item,
      headers: { "X-VATPRC-Test-Keys": beta.test_key },
    })).response.status).toBe(404);
    expect((await controller.DELETE(resource, { params: item })).response.status).toBe(403);
    expect((await engineer.DELETE(resource, { params: item })).response.status).toBe(204);
    expect((await controller.GET(download, {
      params: item,
      headers: { "X-VATPRC-Test-Keys": replacement.test_key },
    })).response.status).toBe(404);
  } finally {
    await engineer.DELETE(resource, { params: item });
    await engineer.DELETE(resource, { params: { path: { client, version: stable.version } } });
  }
});
