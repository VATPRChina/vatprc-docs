import { expect, test } from "playwright/test";

test("a controller cannot open the vatSys upload form", async ({ page, baseURL }) => {
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== baseURL) return route.abort();
    if (url.pathname === "/uniapi/api/session") {
      return route.fulfill({ json: { user: { full_name: "Controller", roles: ["controller"] } } });
    }
    return route.continue();
  });

  const session = page.waitForResponse("**/uniapi/api/session");
  await page.goto("/en/controller/sector-upload");
  await session;
  await expect(page.getByText("Software engineer access required.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Upload Release" })).toHaveCount(0);
});

test("a software engineer can upload a beta ZIP and retry a failed release", async ({ page, baseURL }) => {
  const archive = Buffer.from("release file fixture");
  let attempts = 0;
  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== baseURL) return route.abort();
    if (url.pathname === "/uniapi/api/session") {
      return route.fulfill({ json: { user: { full_name: "Engineer", roles: ["software-engineer"] } } });
    }
    if (url.pathname === "/uniapi/api/sectors/releases/vatsys") {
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
      return route.fulfill({ json: { version: "2612.1-beta", size: archive.length, sha256: "fixture" } });
    }
    return route.continue();
  });

  await page.goto("/en/controller/sector-upload");
  await page.getByLabel("Release version").fill("2612.1-beta");
  await page.getByLabel("Beta test key").fill("Beta-Example");
  await page.getByLabel("Minimum sector version (optional)").fill("2612.0");
  await page
    .locator("input[type=file]")
    .setInputFiles({ name: "release.zip", mimeType: "application/zip", buffer: archive });
  const submit = page.getByRole("button", { name: "Upload Release" });
  await submit.click();
  await expect(page.getByRole("alert")).toContainText("The archive could not be read.");
  await submit.click();
  await expect(page.getByRole("status").filter({ hasText: "Release 2612.1-beta was published." })).toBeVisible();
  await expect(submit).toBeDisabled();
});
