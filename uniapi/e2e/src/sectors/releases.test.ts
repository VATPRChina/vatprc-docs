import { createHash, randomUUID } from "node:crypto";
import { expect, inject, test as baseTest } from "vitest";
import { getClient } from "../../lib/backend.js";
import { legacyStem, sectorZip } from "../../lib/r2-server.js";

declare module "vitest" {
  export interface ProvidedContext {
    r2BaseUrl: string;
  }
}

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
const integrity = {
  size: sectorZip.length,
  sha256: createHash("sha256").update(sectorZip).digest("hex"),
};

test("registers, hides, signs, rotates and deletes a beta release", async ({ engineer, controller }) => {
  const client = `test-${randomUUID().slice(0, 8)}`;
  const version = "2612.1-test.3";
  const params = { path: { client } };
  const item = { path: { client, version } };
  const stable = { version: "2612.1" };
  const beta = {
    version,
    identifier: `${legacyStem}.zip`,
    test_key: "BETA-EXAMPLE",
  };

  expect((await controller.POST(collection, { params, body: stable })).response.status).toBe(403);
  expect((await engineer.GET(collection, { params })).response.status).toBe(403);
  const anonymous = await getClient();
  expect((await anonymous.GET(collection, { params })).response.status).toBe(401);
  const created = await engineer.POST(collection, { params, body: stable });
  expect(created.response.status).toBe(200);
  expect(created.data).toEqual({ ...stable, ...integrity });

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
    expect(stableOnly.data?.releases).toEqual([{ ...stable, ...integrity }]);
    expect(stableOnly.response.headers.get("cache-control")).toBe("no-store");
    expect((await controller.GET(download, { params: item })).response.status).toBe(404);

    for (const [identifier, status] of [["missing", 404], ["empty", 400]] as const) {
      const failed = await engineer.POST(collection, {
        params,
        body: { version: "2612.2", identifier },
      });
      expect(failed.response.status).toBe(status);
    }

    const sameKey = { version: "2612.1-test.4", test_key: beta.test_key };
    const otherKey = { version: "2612.1-test.5", test_key: "OTHER-EXAMPLE" };
    for (const release of [sameKey, otherKey]) {
      expect((await engineer.POST(collection, { params, body: release })).response.status).toBe(200);
    }
    const headers = { "X-VATPRC-Test-Keys": `${otherKey.test_key},${beta.test_key},TYPO` };
    const visible = await controller.GET(collection, { params, headers });
    expect(visible.data).toEqual({
      releases: [stable.version, version, sameKey.version, otherKey.version]
        .map((version) => ({ version, ...integrity })),
      invalid_test_keys: ["TYPO"],
    });

    const authorized = await controller.GET(download, { params: item, headers });
    expect(authorized.response.status).toBe(200);
    expect(authorized.response.headers.get("cache-control")).toBe("no-store");
    const url = new URL(authorized.data!.url);
    expect(url.origin).toBe(inject("r2BaseUrl"));
    expect(url.pathname).toBe(`/sectors/navdata/${client}/${beta.identifier}`);
    expect(url.searchParams.get("X-Amz-Credential")).toMatch(/^test-access-key\/\d{8}\/auto\/s3\/aws4_request$/);
    expect(url.searchParams.get("X-Amz-Expires")).toBe("300");
    expect(url.searchParams.get("X-Amz-SignedHeaders")).toBe("host");
    expect(url.searchParams.get("X-Amz-Signature")).toMatch(/^[a-f0-9]{64}$/);

    for (const reference of [legacyStem, beta.identifier]) {
      const params = { path: { client, version: reference } };
      const viaAlias = await controller.GET(download, { params, headers });
      expect(viaAlias.response.status).toBe(200);
      expect(new URL(viaAlias.data!.url).pathname).toBe(url.pathname);
      expect((await controller.GET(download, { params })).response.status).toBe(404);
    }
    const otherDownload = await controller.GET(download, {
      params: { path: { client, version: otherKey.version } },
      headers,
    });
    expect(otherDownload.response.status).toBe(200);

    const replacement = { ...beta, test_key: "ROTATED-EXAMPLE", minimum_launcher_version: "1.2" };
    expect((await controller.PUT(resource, { params: item, body: replacement })).response.status).toBe(403);
    const updated = await engineer.PUT(resource, { params: item, body: replacement });
    expect(updated.data).toEqual({ version, ...integrity, minimum_launcher_version: "1.2" });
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
    for (const version of [stable.version, "2612.1-test.4", "2612.1-test.5"]) {
      await engineer.DELETE(resource, { params: { path: { client, version } } });
    }
  }
});
