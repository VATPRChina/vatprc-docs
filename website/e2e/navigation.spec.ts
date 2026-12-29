import { expect, test } from "playwright/test";

for (const width of [390, 1280]) {
  test(`homepage navigation cards at width ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.route("**/uniapi/**", (route) => route.fulfill({ status: 404 }));
    await page.route("**/uniapi/api/session", (route) => route.fulfill({ json: { user: null } }));
    await page.route("**/uniapi/api/compat/online-status", (route) =>
      route.fulfill({ json: { pilots: [], controllers: [] } }),
    );
    await page.route("**/uniapi/api/events", (route) => route.fulfill({ json: [] }));
    await page.route("**/uniapi/api/atc/bookings/upcoming", (route) => route.fulfill({ json: [] }));
    const session = page.waitForResponse("**/uniapi/api/session");
    await page.goto("/en/");
    await session;
    if (width === 390) await page.getByRole("button", { name: "Open navigation" }).click();

    const sections = ["Division", "Pilot", "Controller", "Airspace"];
    await expect(page.getByRole("button", { name: /^(Division|Pilot|Controller|Airspace)$/ })).toHaveText(sections);
    const pilot = page.getByRole("button", { name: "Pilot", exact: true });
    if (width === 390) await pilot.click();
    else await pilot.hover();

    const charts = page.getByRole("link", { name: "Charts", exact: true });
    await expect(charts).toHaveAttribute("href", "https://chartfox.org/");
    await expect(charts).toHaveAttribute("target", "_blank");
    const start = page.getByRole("link", { name: "Start to Fly", exact: true });
    await expect(start.locator("svg")).toBeVisible();
    await start.click();
    await expect(page).toHaveURL(/\/en\/pilot\/start-to-fly$/);
    await expect(charts).toBeHidden();
  });
}
