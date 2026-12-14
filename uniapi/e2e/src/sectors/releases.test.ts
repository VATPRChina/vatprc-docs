import { createHash } from "node:crypto";
import { expect, inject, test as baseTest } from "vitest";
import type { components } from "../../lib/api/schema.js";
import { getBaseUrl, getClient } from "../../lib/backend.js";
import { sectorZip } from "../../lib/r2-server.js";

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

const upload = (
  metadata: components["schemas"]["SectorReleaseSaveRequest"],
  archive: Buffer | null = sectorZip,
  client = "vatsys",
) => ({
  params: { path: { client } },
  body: { ...metadata, archive: "release.zip" },
  bodySerializer: () => {
    const form = new FormData();
    for (const [name, value] of Object.entries(metadata)) {
      if (value != null) form.set(name, value);
    }
    if (archive) {
      form.set("archive", new Blob([Uint8Array.from(archive)], { type: "application/zip" }), "release.zip");
    }
    return form;
  },
});

test("registers, hides, signs, rotates and deletes a beta release", async ({ engineer, controller }) => {
  const client = "vatsys";
  const version = "2612.1-beta";
  const params = { path: { client } };
  const item = { path: { client, version } };
  const stable = { version: "2612.1" };
  const beta = {
    version,
    test_key: "BETA-EXAMPLE",
  };

  // The API can reject this request before Node finishes writing a multipart body.
  const forbidden = await controller.POST(collection, {
    ...upload(stable),
    headers: { "Content-Type": "multipart/form-data; boundary=release" },
    bodySerializer: () => undefined,
  });
  expect(forbidden.response.status).toBe(403);
  const member = await getClient([]);
  expect((await member.GET(collection, { params })).response.status).toBe(403);
  const anonymous = await getClient();
  expect((await anonymous.GET(collection, { params })).response.status).toBe(401);
  expect((await fetch(`${getBaseUrl()}/api/sectors/releases/vatsys`, { method: "POST" })).status).toBe(401);
  const unsupportedClient = { path: { client: "euroscope" } };
  expect((await controller.GET(collection, { params: unsupportedClient })).response.status).toBe(400);
  expect((await engineer.POST(collection, upload(stable, sectorZip, "euroscope"))).response.status).toBe(400);
  const created = await engineer.POST(collection, upload(stable));
  expect(created.response.status).toBe(200);
  expect(created.data).toEqual({ ...stable, ...integrity });

  try {
    expect((await engineer.POST(collection, upload(beta))).response.status).toBe(200);
    expect((await engineer.POST(collection, upload(beta))).response.status).toBe(409);
    expect((await engineer.POST(collection, upload({ version: "../outside" }))).response.status).toBe(400);

    const stableOnly = await controller.GET(collection, { params });
    expect(stableOnly.data?.releases).toEqual([{ ...stable, ...integrity }]);
    expect(stableOnly.response.headers.get("cache-control")).toBe("no-store");
    expect((await controller.GET(download, { params: item })).response.status).toBe(404);

    for (const archive of [null, Buffer.alloc(0), Buffer.from("invalid ZIP")]) {
      const failed = await engineer.POST(collection, upload({ version: "2612.2" }, archive));
      expect(failed.response.status).toBe(400);
    }

    const sameKey = { version: "2612.4-beta", test_key: beta.test_key };
    const otherKey = { version: "2612.5-beta", test_key: "OTHER-EXAMPLE" };
    for (const release of [sameKey, otherKey]) {
      expect((await engineer.POST(collection, upload(release))).response.status).toBe(200);
    }
    const headers = { "X-VATPRC-Test-Keys": `${otherKey.test_key},${beta.test_key},TYPO` };
    const visible = await controller.GET(collection, { params, headers });
    expect(visible.data).toEqual({
      releases: [stable.version, version, sameKey.version, otherKey.version]
        .map((version) => ({ version, ...integrity })),
    });

    expect((await engineer.GET(collection, { params })).data).toEqual(visible.data);
    expect((await engineer.GET(download, { params: item })).response.status).toBe(403);

    const authorized = await controller.GET(download, { params: item, headers });
    expect(authorized.response.status).toBe(200);
    expect(authorized.response.headers.get("cache-control")).toBe("no-store");
    const url = new URL(authorized.data!.url);
    expect(url.origin).toBe(inject("r2BaseUrl"));
    expect(url.pathname).toBe(`/sectors/navdata/${client}/${version}.zip`);
    expect(url.searchParams.get("X-Amz-Credential")).toMatch(/^test-access-key\/\d{8}\/auto\/s3\/aws4_request$/);
    expect(url.searchParams.get("X-Amz-Expires")).toBe("300");
    expect(url.searchParams.get("X-Amz-SignedHeaders")).toBe("host");
    expect(url.searchParams.get("X-Amz-Signature")).toMatch(/^[a-f0-9]{64}$/);
    expect(Buffer.from(await (await fetch(url)).arrayBuffer())).toEqual(sectorZip);

    const filenameRequest = await controller.GET(download, {
      params: { path: { client, version: `${version}.zip` } },
      headers,
    });
    expect(filenameRequest.response.status).toBe(400);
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
    for (const version of [stable.version, "2612.4-beta", "2612.5-beta"]) {
      await engineer.DELETE(resource, { params: { path: { client, version } } });
    }
  }
});

test("a failed upload can be retried and concurrent uploads cannot overwrite the winner", async ({ engineer, controller }) => {
  const release = { version: "2612.6", minimum_version: "2612.1" };
  const params = { path: { client: "vatsys", version: release.version } };
  const alternateZip = Buffer.concat([sectorZip, Buffer.from("X")]);
  alternateZip.writeUInt16LE(1, sectorZip.length - 2); // ZIP comment length.
  const otherZip = Buffer.from(alternateZip);
  otherZip[otherZip.length - 1] = "Y".charCodeAt(0);

  try {
    expect((await engineer.POST(collection, upload(release))).response.status).toBe(503);
    expect((await controller.GET(download, { params })).response.status).toBe(404);
    const attempts = await Promise.all(
      [alternateZip, otherZip].map((zip) => engineer.POST(collection, upload(release, zip))),
    );
    expect(attempts.map((attempt) => attempt.response.status).sort()).toEqual([200, 409]);
    const winner = attempts[0].response.ok ? alternateZip : otherZip;
    const created = attempts.find((attempt) => attempt.response.ok);
    expect(created?.data).toEqual({
      ...release,
      size: winner.length,
      sha256: createHash("sha256").update(winner).digest("hex"),
    });
    const signed = await controller.GET(download, { params });
    expect(Buffer.from(await (await fetch(signed.data!.url)).arrayBuffer())).toEqual(winner);
  } finally {
    await engineer.DELETE(resource, { params });
  }
});
