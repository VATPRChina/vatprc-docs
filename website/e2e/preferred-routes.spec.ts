import { expect, test } from "playwright/test";

test("pilots search preferred routes by airport pair", async ({ page }) => {
  await page.route("**/uniapi/**", (route) => route.fulfill({ status: 404 }));
  await page.route("**/uniapi/api/session", (route) =>
    route.fulfill({ json: { user: { id: "pilot", full_name: "Test Pilot", roles: [] } } }),
  );
  await page.route("**/uniapi/api/events", (route) => route.fulfill({ json: [] }));
  await page.route("**/uniapi/api/navdata/preferred-routes?*", (route) => {
    const params = new URL(route.request().url()).searchParams;
    expect(params.get("departure")).toBe("ZBAA");
    if (params.get("arrival") === "ZGGG") return route.fulfill({ json: [] });
    if (params.get("arrival") === "ZSSS") return route.fulfill({ status: 429, json: { status: 429 } });
    expect(params.get("arrival")).toBe("ZSPD");
    return route.fulfill({
      json: [
        {
          departure: "ZBAA",
          arrival: "ZSPD",
          raw_route: "ELKUR W40 YQG",
          cruising_level_restriction: "standard-odd",
          minimal_altitude: 7165,
          allowed_altitudes: [],
          remarks: "SOP",
        },
      ],
    });
  });
  await page.goto("/en/events");
  await expect(page.getByRole("button", { name: "Test Pilot" })).toBeVisible();
  await page.getByRole("button", { name: "Pilot", exact: true }).hover();
  await page.getByText("Preferred Routes", { exact: true }).click();
  await expect(page.getByText(/You can search two/)).toBeVisible();
  await page.getByLabel("Departure ICAO").fill("zbaa");
  const arrival = page.getByLabel("Arrival ICAO");
  const search = page.getByRole("button", { name: "Search", exact: true });
  await arrival.fill("zspd");
  await search.click();
  await expect(page.getByText("ELKUR W40 YQG")).toBeVisible();
  await arrival.fill("ZGGG");
  await search.click();
  await expect(page.getByText("No preferred routes found.")).toBeVisible();
  await arrival.fill("ZSSS");
  await search.click();
  await expect(page.getByText(/You have reached the two-pair limit/)).toBeVisible();
});
