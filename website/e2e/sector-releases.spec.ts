import { expect, test, type Page } from "playwright/test";

const path = "/en/controller/sector-releases";
const collection = "**/uniapi/api/sectors/releases/vatsys";
const stable = { version: "2612.1", size: 1048576, sha256: "fixture" };
const beta = { ...stable, version: "2612.1-beta" };

const mockSession = async (page: Page, roles: string[]) => {
  await page.route("**/uniapi/**", (route) => route.fulfill({ status: 404 }));
  await page.route("**/uniapi/api/session", (route) =>
    route.fulfill({ json: { user: { id: "fixture", full_name: "Test User", roles } } }),
  );
};

test("members without either role see the API permission error on direct visits", async ({ page }) => {
  await mockSession(page, []);
  await page.route(collection, (route) =>
    route.fulfill({ status: 403, json: { detail: "Sector permission required" } }),
  );
  await page.goto(path);
  await expect(page.getByText("Sector permission required")).toBeVisible();
  await expect(page.getByRole("button", { name: "Upload Release" })).toHaveCount(0);
  await expect(page.getByLabel("Beta test key")).toHaveCount(0);
  await page.getByRole("button", { name: "Controllers", exact: true }).hover();
  await expect(page.getByText("Sector Files", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "vatSys Releases", level: 3 })).toHaveCount(0);
});

test("software engineers can list all releases without keys and publish from their account menu", async ({ page }) => {
  await mockSession(page, ["software-engineer"]);
  await page.route(collection, (route) => {
    expect(route.request().headers()["x-vatprc-test-keys"]).toBeUndefined();
    return route.fulfill({ json: { releases: [stable, beta] } });
  });
  await page.route("**/uniapi/api/events", (route) => route.fulfill({ json: [] }));
  await page.goto("/en/events");
  await expect(page.getByRole("button", { name: "Test User" })).toBeVisible();
  await page.getByRole("button", { name: "Controllers", exact: true }).hover();
  await page.getByText("vatSys Releases", { exact: true }).click();
  await expect(page.getByRole("rowheader", { name: stable.version, exact: true })).toBeVisible();
  await expect(page.getByRole("rowheader", { name: beta.version })).toBeVisible();
  await expect(page.getByLabel("Beta test key")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Download/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Test User" }).click();
  await page.getByText("Upload vatSys Release").click();
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("controllers list and download releases with their beta key", async ({ page }) => {
  await mockSession(page, ["controller"]);
  await page.route(collection, (route) => {
    const keyed = route.request().headers()["x-vatprc-test-keys"] === "Beta-Example";
    return route.fulfill({ json: { releases: keyed ? [stable, beta] : [stable] } });
  });
  await page.route(collection + "/" + beta.version + "/download", (route) => {
    expect(route.request().headers()["x-vatprc-test-keys"]).toBe("Beta-Example");
    return route.fulfill({ json: { url: "https://storage.example.org/sector.zip?signature=test" } });
  });
  await page.route("https://storage.example.org/**", (route) =>
    route.fulfill({
      contentType: "application/zip",
      headers: { "Content-Disposition": "attachment" },
      body: "fixture",
    }),
  );
  await page.route("**/uniapi/api/events", (route) => route.fulfill({ json: [] }));
  await page.goto("/en/events");
  await expect(page.getByRole("button", { name: "Test User" })).toBeVisible();
  await page.getByRole("button", { name: "Controllers", exact: true }).hover();
  await page.getByText("vatSys Releases", { exact: true }).click();
  await expect(page.getByRole("button", { name: "Download 2612.1", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Upload Release" })).toHaveCount(0);
  const download = page.getByRole("button", { name: "Download 2612.1-beta" });
  await expect(download).toHaveCount(0);
  await page.getByLabel("Beta test key").fill("Beta-Example");
  await page.getByRole("button", { name: "Apply" }).click();
  const started = page.waitForEvent("download");
  await download.click();
  expect((await started).suggestedFilename()).toBe("sector.zip");
  await page.getByRole("button", { name: "Clear", exact: true }).click();
  await expect(download).toHaveCount(0);
});

test("controllers can retry a failed list request", async ({ page }) => {
  await mockSession(page, ["controller"]);
  await page.route(collection, (route) => route.fulfill({ json: { releases: [] } }));
  await page.route(
    collection,
    (route) => route.fulfill({ status: 403, json: { detail: "Sector permission required" } }),
    { times: 1 },
  );
  await page.goto(path);
  await expect(page.getByText("Failed to load releases")).toBeVisible();
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByText("No releases available.")).toBeVisible();
});

test("an engineer can retry a beta upload and see the published release", async ({ page }) => {
  await mockSession(page, ["controller", "software-engineer"]);
  const archive = Buffer.from("release file fixture");
  let attempts = 0;
  await page.route(collection, async (route) => {
    const request = route.request();
    if (request.method() === "GET") {
      const visible = attempts === 2 && request.headers()["x-vatprc-test-keys"] === "Beta-Example";
      return route.fulfill({ json: { releases: visible ? [beta] : [] } });
    }
    expect(request.method()).toBe("POST");
    const body = await new Request(request.url(), {
      method: "POST",
      headers: request.headers(),
      body: new Uint8Array(request.postDataBuffer()!),
    }).formData();
    expect(body.get("version")).toBe("2612.1-beta");
    expect(body.get("test_key")).toBe("Beta-Example");
    expect(body.get("minimum_version")).toBe("2612.0");
    expect(body.get("minimum_launcher_version")).toBeNull();
    const uploaded = body.get("archive") as File;
    expect(uploaded.name).toBe("release.zip");
    expect(Buffer.from(await uploaded.arrayBuffer())).toEqual(archive);
    attempts++;
    if (attempts === 1) {
      return route.fulfill({ status: 400, json: { detail: "The archive could not be read." } });
    }
    return route.fulfill({ json: beta });
  });
  await page.goto(path);
  await page.getByRole("button", { name: "Upload Release" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Beta test key")).toHaveCount(0);
  await dialog.getByLabel("Release version").fill("2612.1-beta");
  await dialog.getByLabel("Beta test key").fill("Beta-Example");
  await dialog.getByLabel("Minimum sector version (optional)").fill("2612.0");
  await page
    .locator("input[type=file]")
    .setInputFiles({ name: "release.zip", mimeType: "application/zip", buffer: archive });
  const submit = dialog.getByRole("button", { name: "Upload Release" });
  await submit.click();
  await expect(dialog.getByRole("alert")).toContainText("The archive could not be read.");
  await submit.click();
  await expect(page.getByText("Release 2612.1-beta was published.")).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Download 2612.1-beta" })).toBeVisible();
});
