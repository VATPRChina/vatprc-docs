import { expect, test } from "playwright/test";

const COORDINATOR_USER = {
  id: "01J2N4V2BNSP3E5Q9MBA3AE8C0",
  cid: "1000001",
  full_name: "Test Coordinator",
  roles: ["user", "event-coordinator", "volunteer"],
};

const PILOT_USER = {
  id: "01J2N4V2BNSP3E5Q9MBA3AE8P1",
  cid: "1000002",
  full_name: "Test Pilot",
  roles: ["user"],
};

const SAMPLE_EVENT = {
  id: "01J2N4V2BNSP3E5Q9MBA3AE8E1",
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
  title: "京沪快线联飞之夜",
  title_en: "Beijing-Shanghai Express Night",
  start_at: "2031-06-01T12:00:00Z",
  end_at: "2031-06-01T16:00:00Z",
  start_booking_at: "2020-01-01T00:00:00Z",
  end_booking_at: "2031-05-31T00:00:00Z",
  start_atc_booking_at: "2020-01-01T00:00:00Z",
  image_url: null,
  community_link: "https://community.vatprc.net",
  vatsim_link: "https://my.vatsim.net",
  description: "---\n第一行介绍\n第二行航路：**ZBAA - ZSPD**\n- [VATPRC](https://www.vatprc.net)",
};

test("navigates from an empty event calendar to event history", async ({ page, baseURL }) => {
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== baseURL) return route.abort();
    switch (url.pathname) {
      case "/uniapi/api/session":
        return route.fulfill({ json: { user: null } });
      case "/uniapi/api/events":
      case "/uniapi/api/events/past":
        return route.fulfill({ json: [] });
      default:
        if (url.pathname.startsWith("/uniapi/")) return route.fulfill({ status: 404 });
        return route.continue();
    }
  });

  await page.goto("/en/events");
  await expect(page.getByRole("heading", { name: "Nothing on the calendar yet" })).toBeVisible();
  await page.getByRole("link", { name: "Browse past events" }).click();
  await expect(page).toHaveURL(/\/events\/history\?range=recent$/);
  await expect(page.getByText("No past events found in the selected time range.")).toBeVisible();
});

for (const timezoneId of ["America/Los_Angeles", "Asia/Shanghai"]) {
  test(`queries exact UTC quarter boundaries on event history in ${timezoneId}`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, timezoneId });
    const capturedQueries: URLSearchParams[] = [];

    await context.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== baseURL) return route.abort();
      switch (url.pathname) {
        case "/uniapi/api/session":
          return route.fulfill({ json: { user: null } });
        case "/uniapi/api/events/past":
          capturedQueries.push(url.searchParams);
          return route.fulfill({ json: [] });
        default:
          if (url.pathname.startsWith("/uniapi/")) return route.fulfill({ status: 404 });
          return route.continue();
      }
    });

    const page = await context.newPage();
    await page.goto("/en/events/history?range=2026Q1");
    await expect(page.getByText("No past events found in the selected time range.")).toBeVisible();
    expect(capturedQueries[0]?.get("since")).toBe("2026-01-01T00:00:00Z");
    expect(capturedQueries[0]?.get("until")).toBe("2026-03-31T23:59:59Z");
    await context.close();
  });
}

test("validates paired booking times in CreateEvent and allows resubmission once fixed", async ({ page, baseURL }) => {
  const submittedPayloads: unknown[] = [];

  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== baseURL) return route.abort();
    if (url.pathname === "/uniapi/api/session") {
      return route.fulfill({ json: { user: COORDINATOR_USER } });
    }
    if (url.pathname === "/uniapi/api/events" && route.request().method() === "GET") {
      return route.fulfill({ json: [] });
    }
    if (url.pathname === "/uniapi/api/events" && route.request().method() === "POST") {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      submittedPayloads.push(body);
      return route.fulfill({ json: { ...SAMPLE_EVENT, ...body } });
    }
    if (url.pathname.startsWith("/uniapi/")) return route.fulfill({ status: 404 });
    return route.continue();
  });

  const pickNextMonthDay = async (label: string, day: string) => {
    const dialog = page.getByRole("dialog", { name: "Create Event" });
    await dialog.getByLabel(label).click();
    const popover = page.locator(".mantine-Popover-dropdown:visible").last();
    await popover.locator('button[data-direction="next"]').first().click();
    await popover
      .getByRole("button", { name: new RegExp(`^${day}\\b`) })
      .first()
      .click();
    await dialog.locator(".mantine-Modal-header").click({ position: { x: 5, y: 5 } });
  };

  await page.goto("/en/events");
  await page.getByRole("button", { name: "Create Event" }).click();
  const dialog = page.getByRole("dialog", { name: "Create Event" });

  await dialog.getByLabel("Title", { exact: true }).fill("Paired Booking Test");
  await pickNextMonthDay("End at", "20");
  await pickNextMonthDay("Start booking at", "10");

  await dialog.getByRole("button", { name: "Create" }).click();
  await expect(dialog.getByText("Start and End booking time must be both set or unset")).toHaveCount(2);
  expect(submittedPayloads).toHaveLength(0);

  await pickNextMonthDay("End booking at", "15");
  await dialog.getByRole("button", { name: "Create" }).click();
  await expect(dialog).toBeHidden();
  expect(submittedPayloads).toHaveLength(1);
});

test("renders Markdown description, localized edit label, CRLF CSV import, and ATC position creation controls", async ({
  page,
  baseURL,
}) => {
  const importedSlots: Record<string, unknown>[] = [];
  let positions: Array<Record<string, unknown>> = [
    {
      id: "01J2N4V2BNSP3E5Q9MBA3APOS1",
      event: SAMPLE_EVENT,
      callsign: "ZBAA_DEL",
      start_at: SAMPLE_EVENT.start_at,
      end_at: SAMPLE_EVENT.end_at,
      remarks: "",
      position_kind_id: "DEL",
      minimum_controller_state: "student",
      booking: null,
    },
  ];

  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== baseURL) return route.abort();
    if (url.pathname === "/uniapi/api/session") {
      return route.fulfill({ json: { user: COORDINATOR_USER } });
    }
    if (url.pathname === `/uniapi/api/events/${SAMPLE_EVENT.id}`) {
      return route.fulfill({ json: SAMPLE_EVENT });
    }
    if (url.pathname === `/uniapi/api/events/${SAMPLE_EVENT.id}/slots` && route.request().method() === "GET") {
      return route.fulfill({ json: [] });
    }
    if (url.pathname === `/uniapi/api/events/${SAMPLE_EVENT.id}/airspaces` && route.request().method() === "POST") {
      const body = route.request().postDataJSON() as { name: string; icao_codes: string[] };
      return route.fulfill({
        json: {
          id: "01J2N4V2BNSP3E5Q9MBA3AAIR1",
          event_id: SAMPLE_EVENT.id,
          name: body.name,
          icao_codes: body.icao_codes,
          description: "",
          created_at: "2026-12-01T00:00:00Z",
          updated_at: "2026-12-01T00:00:00Z",
        },
      });
    }
    if (url.pathname === `/uniapi/api/events/${SAMPLE_EVENT.id}/slots` && route.request().method() === "POST") {
      const body = route.request().postDataJSON() as { airspace_id: string } & Record<string, unknown>;
      importedSlots.push(body);
      return route.fulfill({
        json: {
          id: "01J2N4V2BNSP3E5Q9MBA3ASLT1",
          event_id: SAMPLE_EVENT.id,
          airspace: {
            id: body.airspace_id,
            event_id: SAMPLE_EVENT.id,
            name: "ZBAA - ZSPD",
            icao_codes: ["ZBAA", "ZSPD"],
            description: "",
            created_at: "2026-12-01T00:00:00Z",
            updated_at: "2026-12-01T00:00:00Z",
          },
          ...body,
          booking: null,
          created_at: "2026-12-01T00:00:00Z",
          updated_at: "2026-12-01T00:00:00Z",
        },
      });
    }
    if (url.pathname === `/uniapi/api/events/${SAMPLE_EVENT.id}/controllers` && route.request().method() === "GET") {
      return route.fulfill({ json: positions });
    }
    if (url.pathname === `/uniapi/api/events/${SAMPLE_EVENT.id}/controllers` && route.request().method() === "POST") {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      const created = { id: "01J2N4V2BNSP3E5Q9MBA3APOS2", event: SAMPLE_EVENT, ...body, booking: null };
      positions = [...positions, created];
      return route.fulfill({ json: created });
    }
    if (url.pathname.startsWith(`/uniapi/api/events/${SAMPLE_EVENT.id}/`)) {
      return route.fulfill({ json: [] });
    }
    if (url.pathname.startsWith("/uniapi/")) return route.fulfill({ status: 404 });
    return route.continue();
  });

  await page.goto(`/zh-cn/events/${SAMPLE_EVENT.id}`);

  // BUG-8D: Edit button aria-label interpolates event title
  await expect(page.getByRole("button", { name: `编辑活动 ${SAMPLE_EVENT.title}` })).toBeVisible();

  // BUG-10: Markdown bold, link, line break, and top "---" divider render properly
  const article = page.locator("article.vatprc-prose");
  await expect(article.locator("hr")).toBeVisible();
  await expect(article.locator("strong")).toHaveText("ZBAA - ZSPD");
  await expect(article.locator("br")).toHaveCount(1);
  await expect(article.getByRole("link", { name: "VATPRC" })).toHaveAttribute("href", "https://www.vatprc.net");

  // BUG-8B: CRLF CSV strips \r from trailing fields
  await page.goto(`/en/events/${SAMPLE_EVENT.id}`);
  await expect(page.getByRole("button", { name: `Edit Event ${SAMPLE_EVENT.title_en}` })).toBeVisible();
  await page.getByRole("button", { name: "Import Slots" }).click();
  const importDialog = page.getByRole("dialog", { name: "Import slots" });
  await importDialog.locator('input[type="file"]').setInputFiles({
    name: "slots.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("ZBAA,2031-06-01 12:30,ZSPD,2031-06-01 14:30,CCA888,B738\r\n", "utf8"),
  });
  await importDialog.getByRole("button", { name: "Create Slots" }).click();
  await expect(importDialog).toBeHidden();
  expect(importedSlots).toEqual([
    expect.objectContaining({
      callsign: "CCA888",
      aircraft_type_icao: "B738",
    }),
  ]);

  // BUG-8C: Create ATC Position button says "Create" (and "Save" when editing) and replaces all spaces
  await page.getByRole("tab", { name: "Controllers" }).click();
  await page.getByRole("button", { name: "Create ATC Position" }).click();
  const createAtcDialog = page.getByRole("dialog", { name: "Create ATC Position" });
  await expect(createAtcDialog.getByRole("button", { name: "Create" })).toBeVisible();
  await createAtcDialog.getByLabel("Callsign").fill("zbaa 01 twr");
  await expect(createAtcDialog.getByLabel("Callsign")).toHaveValue("ZBAA_01_TWR");
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Edit", exact: true }).first().click();
  const editAtcDialog = page.getByRole("dialog", { name: "Edit ATC Position ZBAA_DEL" });
  await expect(editAtcDialog.getByRole("button", { name: "Save" })).toBeVisible();
});

test("hides Slots tab for regular users when pilot booking is unsupported and shows accurate notice for coordinators", async ({
  browser,
  baseURL,
}) => {
  const noBookingEvent = {
    ...SAMPLE_EVENT,
    id: "01J2N4V2BNSP3E5Q9MBA3ANOBK",
    start_booking_at: null,
    end_booking_at: null,
  };

  // 1. Regular pilot user cannot switch to Slots tab
  const pilotContext = await browser.newContext({ baseURL });
  await pilotContext.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== baseURL) return route.abort();
    if (url.pathname === "/uniapi/api/session") return route.fulfill({ json: { user: PILOT_USER } });
    if (url.pathname === `/uniapi/api/events/${noBookingEvent.id}`) return route.fulfill({ json: noBookingEvent });
    if (url.pathname.startsWith(`/uniapi/api/events/${noBookingEvent.id}/`)) return route.fulfill({ json: [] });
    if (url.pathname.startsWith("/uniapi/")) return route.fulfill({ status: 404 });
    return route.continue();
  });
  const pilotPage = await pilotContext.newPage();
  await pilotPage.goto(`/en/events/${noBookingEvent.id}`);
  await expect(pilotPage.getByRole("tab", { name: "Controllers" })).toBeVisible();
  await expect(pilotPage.getByRole("tab", { name: "Slots" })).toHaveCount(0);
  await pilotContext.close();

  // 2. Event coordinator can still open Slots tab and sees accurate non-booking notice
  const coordContext = await browser.newContext({ baseURL });
  await coordContext.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== baseURL) return route.abort();
    if (url.pathname === "/uniapi/api/session") return route.fulfill({ json: { user: COORDINATOR_USER } });
    if (url.pathname === `/uniapi/api/events/${noBookingEvent.id}`) return route.fulfill({ json: noBookingEvent });
    if (url.pathname.startsWith(`/uniapi/api/events/${noBookingEvent.id}/`)) return route.fulfill({ json: [] });
    if (url.pathname.startsWith("/uniapi/")) return route.fulfill({ status: 404 });
    return route.continue();
  });
  const coordPage = await coordContext.newPage();
  await coordPage.goto(`/en/events/${noBookingEvent.id}`);
  await coordPage.getByRole("tab", { name: "Slots" }).click();
  const slotsPanel = coordPage.getByRole("tabpanel", { name: "Slots" });
  await expect(slotsPanel.getByText("This event does not have pilot booking.")).toBeVisible();
  await expect(slotsPanel.getByText("The booking has not started yet or has ended.")).toHaveCount(0);
  await coordContext.close();
});
