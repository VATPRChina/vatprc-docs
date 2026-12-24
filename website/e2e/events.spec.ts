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

test("validates external URLs, defaults end_at to +1h, resets form after creation, and sorts history by start_at", async ({
  page,
  baseURL,
}) => {
  const createdEvents: Array<Record<string, unknown>> = [];

  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== baseURL) return route.abort();
    if (url.pathname === "/uniapi/api/session") {
      return route.fulfill({ json: { user: COORDINATOR_USER } });
    }
    if (url.pathname === "/uniapi/api/events" && route.request().method() === "GET") {
      return route.fulfill({ json: createdEvents });
    }
    if (url.pathname === "/uniapi/api/events" && route.request().method() === "POST") {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      const saved = { ...SAMPLE_EVENT, ...body, id: `01J2N4V2BNSP3E5Q9MBA3A000${createdEvents.length + 1}` };
      createdEvents.push(saved);
      return route.fulfill({ json: saved });
    }
    if (url.pathname === "/uniapi/api/events/past" && route.request().method() === "GET") {
      return route.fulfill({
        json: [
          {
            ...SAMPLE_EVENT,
            id: "01J2N4V2BNSP3E5Q9MBA3AHIS1",
            title: "Earlier Start Longer Event",
            title_en: "Earlier Start Longer Event",
            start_at: "2025-05-01T10:00:00Z",
            end_at: "2025-05-01T18:00:00Z",
          },
          {
            ...SAMPLE_EVENT,
            id: "01J2N4V2BNSP3E5Q9MBA3AHIS2",
            title: "Later Start Shorter Event",
            title_en: "Later Start Shorter Event",
            start_at: "2025-05-01T12:00:00Z",
            end_at: "2025-05-01T14:00:00Z",
          },
        ],
      });
    }
    if (url.pathname.startsWith("/uniapi/")) return route.fulfill({ status: 404 });
    return route.continue();
  });

  await page.goto("/en/events");
  await page.getByRole("button", { name: "Create Event" }).click();
  const dialog = page.getByRole("dialog", { name: "Create Event" });

  // BUG-3: Invalid URLs are rejected
  await dialog.getByLabel("Title", { exact: true }).fill("Default End Time Event");
  await dialog.getByLabel("Forum").fill("community.vatprc.net/t/123");
  await dialog.getByRole("button", { name: "Create" }).click();
  await expect(dialog.getByText("Must be a valid HTTP or HTTPS URL")).toBeVisible();
  expect(createdEvents).toHaveLength(0);

  // BUG-6A: Fixing Forum URL submits immediately without touching dates because end_at defaults to start_at + 1h
  await dialog.getByLabel("Forum").fill("https://community.vatprc.net/t/123");
  await dialog.getByRole("button", { name: "Create" }).click();
  await expect(dialog).toBeHidden();
  expect(createdEvents).toHaveLength(1);
  const startMs = new Date(String(createdEvents[0].start_at)).getTime();
  const endMs = new Date(String(createdEvents[0].end_at)).getTime();
  expect(endMs - startMs).toBe(60 * 60 * 1000);

  // BUG-6B & BUG-6D: Reopening after creation resets fields, while closing via Escape preserves draft
  await page.getByRole("button", { name: "Create Event" }).click();
  await expect(dialog.getByLabel("Title", { exact: true })).toHaveValue("");
  await dialog.getByLabel("Title", { exact: true }).fill("Unsaved Draft Title");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: "Create Event" }).click();
  await expect(dialog.getByLabel("Title", { exact: true })).toHaveValue("Unsaved Draft Title");
  await page.keyboard.press("Escape");

  // BUG-6C (history sort): Past events are ordered descending by start_at
  await page.goto("/en/events/history");
  const headings = page.locator("h2");
  await expect(headings.nth(0)).toContainText("Later Start Shorter Event");
  await expect(headings.nth(1)).toContainText("Earlier Start Longer Event");
});

test("handles CSV headers, validation errors, modal reset, batch airspace reuse, export error notice, assign disable, and past ATC lock", async ({
  page,
  baseURL,
}) => {
  let airspacePostCount = 0;
  let slots: Array<Record<string, unknown>> = [
    {
      id: "01J2N4V2BNSP3E5Q9MBA3ASLT0",
      event_id: SAMPLE_EVENT.id,
      airspace_id: "01J2N4V2BNSP3E5Q9MBA3AAIR0",
      airspace: {
        id: "01J2N4V2BNSP3E5Q9MBA3AAIR0",
        event_id: SAMPLE_EVENT.id,
        name: "ZBAA - ZSPD",
        icao_codes: ["ZBAA", "ZSPD"],
        description: "",
        created_at: "2026-12-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
      },
      enter_at: "2020-06-01T12:15:00Z",
      leave_at: "2020-06-01T14:15:00Z",
      callsign: "CCA100",
      aircraft_type_icao: "A320",
      booking: {
        id: "01J2N4V2BNSP3E5Q9MBA3ABKG0",
        user_id: PILOT_USER.id,
        user: PILOT_USER,
        created_at: "2020-05-20T00:00:00Z",
        updated_at: "2020-05-20T00:00:00Z",
      },
      created_at: "2020-05-01T00:00:00Z",
      updated_at: "2020-05-01T00:00:00Z",
    },
  ];

  const pastEvent = {
    ...SAMPLE_EVENT,
    start_at: "2020-06-01T12:00:00Z",
    end_at: "2020-06-01T16:00:00Z",
    start_booking_at: "2020-05-01T00:00:00Z",
    end_booking_at: "2020-05-31T00:00:00Z",
    start_atc_booking_at: "2020-05-01T00:00:00Z",
  };

  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== baseURL) return route.abort();
    if (url.pathname === "/uniapi/api/session") {
      return route.fulfill({
        json: {
          user: {
            ...COORDINATOR_USER,
            roles: ["user", "event-coordinator", "controller", "volunteer"],
          },
        },
      });
    }
    if (url.pathname === "/uniapi/api/users") {
      return route.fulfill({ json: [COORDINATOR_USER, PILOT_USER] });
    }
    if (url.pathname === `/uniapi/api/users/${COORDINATOR_USER.id}/atc/status`) {
      return route.fulfill({
        json: {
          user_id: COORDINATOR_USER.id,
          is_visiting: false,
          is_absent: false,
          rating: "C1",
          permissions: [{ position_kind_id: "DEL", state: "certified", solo_expires_at: null }],
        },
      });
    }
    if (url.pathname === `/uniapi/api/events/${SAMPLE_EVENT.id}`) {
      return route.fulfill({ json: pastEvent });
    }
    if (url.pathname === `/uniapi/api/events/${SAMPLE_EVENT.id}/slots` && route.request().method() === "GET") {
      return route.fulfill({ json: slots });
    }
    if (url.pathname === `/uniapi/api/events/${SAMPLE_EVENT.id}/airspaces` && route.request().method() === "POST") {
      airspacePostCount += 1;
      const body = route.request().postDataJSON() as { name: string; icao_codes: string[] };
      return route.fulfill({
        json: {
          id: `01J2N4V2BNSP3E5Q9MBA3AAIR${airspacePostCount}`,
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
      const created = {
        id: `01J2N4V2BNSP3E5Q9MBA3ASLT${slots.length + 1}`,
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
      };
      slots = [...slots, created];
      return route.fulfill({ json: created });
    }
    if (url.pathname === `/uniapi/api/events/${SAMPLE_EVENT.id}/slots/bookings.csv`) {
      return route.fulfill({
        status: 403,
        contentType: "application/problem+json",
        json: { title: "Export Denied", detail: "Coordinator permission check failed", status: 403 },
      });
    }
    if (url.pathname === `/uniapi/api/events/${SAMPLE_EVENT.id}/controllers` && route.request().method() === "GET") {
      return route.fulfill({
        json: [
          {
            id: "01J2N4V2BNSP3E5Q9MBA3APOS1",
            event: pastEvent,
            callsign: "ZBAA_DEL",
            start_at: pastEvent.start_at,
            end_at: pastEvent.end_at,
            remarks: "",
            position_kind_id: "DEL",
            minimum_controller_state: "student",
            booking: null,
          },
        ],
      });
    }
    if (url.pathname.startsWith("/uniapi/")) return route.fulfill({ status: 404 });
    return route.continue();
  });

  await page.goto(`/en/events/${SAMPLE_EVENT.id}`);

  // BUG-4A & BUG-4B: On past event, controller self-service Book/Release buttons are disabled, and empty callsign is rejected
  await page.getByRole("tab", { name: "Controllers" }).click();
  const controllersPanel = page.getByRole("tabpanel", { name: "Controllers" });
  await expect(controllersPanel.getByRole("button", { name: "Book", exact: true })).toBeDisabled();
  await expect(controllersPanel.getByRole("button", { name: "Release", exact: true })).toBeDisabled();

  await controllersPanel.getByRole("button", { name: "Create ATC Position" }).click();
  const atcDialog = page.getByRole("dialog", { name: "Create ATC Position" });
  await atcDialog.getByRole("button", { name: "Create" }).click();
  await expect(atcDialog.getByText("Callsign is required")).toBeVisible();
  await page.keyboard.press("Escape");

  // Switch to Slots tab
  await page.getByRole("tab", { name: "Slots" }).click();

  // BUG-2 & BUG-4C: Assign modal displays booked user and disables Assign while booked
  await page.getByRole("tabpanel", { name: "Slots" }).getByRole("button", { name: "Assign", exact: true }).click();
  const assignDialog = page.getByRole("dialog", { name: "Assign Slot CCA100" });
  await expect(assignDialog.getByLabel("CID")).toHaveValue("Test Pilot (1000002)");
  await expect(assignDialog.getByRole("button", { name: "Assign", exact: true })).toBeDisabled();
  await expect(assignDialog.getByRole("button", { name: "Unassign", exact: true })).toBeEnabled();
  await page.keyboard.press("Escape");

  // BUG-8A: Invalid CSV shows error alert without crashing, and closing modal clears residual state
  await page.getByRole("button", { name: "Import Slots" }).click();
  const importDialog = page.getByRole("dialog", { name: "Import slots" });
  await expect(importDialog.getByText(/header row is optional/)).toBeVisible();
  await importDialog.locator('input[type="file"]').setInputFiles({
    name: "bad.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("ZBAA,not-a-date,ZSPD,,,\n", "utf8"),
  });
  await expect(importDialog.getByText("Invalid dep_time on line 1: expected yyyy-MM-dd HH:mm in UTC.")).toBeVisible();
  await expect(importDialog.getByRole("button", { name: "Create Slots" })).toBeDisabled();

  // Close and reopen: error and slots are cleared
  await page.keyboard.press("Escape");
  await expect(importDialog).toBeHidden();
  await page.getByRole("button", { name: "Import Slots" }).click();
  await expect(importDialog.getByText("Failed to import slots.")).toHaveCount(0);

  // Upload CSV with header row on existing route ZBAA - ZSPD: skips header and reuses existing airspace (0 POST /airspaces)
  await importDialog.locator('input[type="file"]').setInputFiles({
    name: "batch2.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "dep,dep_time,arr,arr_time,callsign,aircraft_type_icao\r\nZBAA,2020-06-01 13:00,ZSPD,,CES200,B738\r\n",
      "utf8",
    ),
  });
  await expect(importDialog.getByRole("cell", { name: "CES200" })).toBeVisible();
  await importDialog.getByRole("button", { name: "Create Slots" }).click();
  await expect(importDialog).toBeHidden();
  expect(airspacePostCount).toBe(0);

  // BUG-8A export error notification
  await page.getByRole("button", { name: "Export slots" }).click();
  await expect(page.getByText("Export Denied")).toBeVisible();
});

test("allows retrying failed event edits without unlocking fields, invalidates list caches, and restricts ATC assignment to controllers", async ({
  page,
  baseURL,
}) => {
  let currentEvent = { ...SAMPLE_EVENT };
  let updateAttempts = 0;
  let upcomingFetches = 0;
  let pastFetches = 0;

  let slotBooking: Record<string, unknown> | null = null;
  let positionBooking: Record<string, unknown> | null = null;

  const controllerOnlyUser = {
    id: "01J2N4V2BNSP3E5Q9MBA3ACTR1",
    cid: "1000003",
    full_name: "Certified Controller",
    roles: ["user", "controller"],
  };

  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== baseURL) return route.abort();
    if (url.pathname === "/uniapi/api/session") {
      return route.fulfill({ json: { user: COORDINATOR_USER } });
    }
    if (url.pathname === "/uniapi/api/users") {
      return route.fulfill({ json: [COORDINATOR_USER, PILOT_USER, controllerOnlyUser] });
    }
    if (url.pathname === "/uniapi/api/atc/controllers") {
      return route.fulfill({
        json: [
          {
            user_id: controllerOnlyUser.id,
            user: controllerOnlyUser,
            is_visiting: false,
            is_absent: false,
            rating: "C1",
            permissions: [{ position_kind_id: "DEL", state: "certified", solo_expires_at: null }],
          },
        ],
      });
    }
    if (url.pathname === "/uniapi/api/events" && route.request().method() === "GET") {
      upcomingFetches += 1;
      return route.fulfill({ json: [currentEvent] });
    }
    if (url.pathname === "/uniapi/api/events/past" && route.request().method() === "GET") {
      pastFetches += 1;
      return route.fulfill({ json: [currentEvent] });
    }
    if (url.pathname === `/uniapi/api/events/${SAMPLE_EVENT.id}` && route.request().method() === "GET") {
      return route.fulfill({ json: currentEvent });
    }
    if (url.pathname === `/uniapi/api/events/${SAMPLE_EVENT.id}` && route.request().method() === "PUT") {
      updateAttempts += 1;
      if (updateAttempts === 1) {
        return route.fulfill({
          status: 400,
          contentType: "application/problem+json",
          json: { title: "Temporary Save Error", detail: "Please retry saving", status: 400 },
        });
      }
      const body = route.request().postDataJSON() as Record<string, unknown>;
      currentEvent = { ...currentEvent, ...body };
      return route.fulfill({ json: currentEvent });
    }
    if (url.pathname === `/uniapi/api/events/${SAMPLE_EVENT.id}/slots` && route.request().method() === "GET") {
      return route.fulfill({
        json: [
          {
            id: "01J2N4V2BNSP3E5Q9MBA3ASLT9",
            event_id: SAMPLE_EVENT.id,
            airspace_id: "01J2N4V2BNSP3E5Q9MBA3AAIR9",
            airspace: {
              id: "01J2N4V2BNSP3E5Q9MBA3AAIR9",
              event_id: SAMPLE_EVENT.id,
              name: "ZBAA - ZSPD",
              icao_codes: ["ZBAA", "ZSPD"],
              description: "",
              created_at: "2026-12-01T00:00:00Z",
              updated_at: "2026-12-01T00:00:00Z",
            },
            enter_at: "2031-06-01T12:15:00Z",
            leave_at: "2031-06-01T14:15:00Z",
            callsign: "CCA901",
            aircraft_type_icao: "B738",
            booking: slotBooking,
            created_at: "2026-12-01T00:00:00Z",
            updated_at: "2026-12-01T00:00:00Z",
          },
        ],
      });
    }
    if (
      url.pathname === `/uniapi/api/events/${SAMPLE_EVENT.id}/slots/01J2N4V2BNSP3E5Q9MBA3ASLT9/booking` &&
      route.request().method() === "PUT"
    ) {
      const body = route.request().postDataJSON() as { user_id: string };
      slotBooking = {
        id: "01J2N4V2BNSP3E5Q9MBA3ABKG9",
        user_id: body.user_id,
        user: PILOT_USER,
        created_at: "2026-12-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
      };
      return route.fulfill({ json: slotBooking });
    }
    if (
      url.pathname === `/uniapi/api/events/${SAMPLE_EVENT.id}/slots/01J2N4V2BNSP3E5Q9MBA3ASLT9/booking` &&
      route.request().method() === "DELETE"
    ) {
      const prev = slotBooking;
      slotBooking = null;
      return route.fulfill({ json: prev });
    }
    if (url.pathname === `/uniapi/api/events/${SAMPLE_EVENT.id}/controllers` && route.request().method() === "GET") {
      return route.fulfill({
        json: [
          {
            id: "01J2N4V2BNSP3E5Q9MBA3APOS9",
            event: currentEvent,
            callsign: "ZBAA_DEL",
            start_at: currentEvent.start_at,
            end_at: currentEvent.end_at,
            remarks: "",
            position_kind_id: "DEL",
            minimum_controller_state: "student",
            booking: positionBooking,
          },
        ],
      });
    }
    if (
      url.pathname === `/uniapi/api/events/${SAMPLE_EVENT.id}/controllers/01J2N4V2BNSP3E5Q9MBA3APOS9/booking` &&
      route.request().method() === "PUT"
    ) {
      const body = route.request().postDataJSON() as { user_id: string };
      positionBooking = {
        user_id: body.user_id,
        user: controllerOnlyUser,
        booked_at: "2026-12-01T00:00:00Z",
      };
      return route.fulfill({ json: positionBooking });
    }
    if (url.pathname.startsWith("/uniapi/")) return route.fulfill({ status: 404 });
    return route.continue();
  });

  // Warm both upcoming and history list caches via client-side navigation
  await page.goto("/en/events");
  await expect(page.getByRole("heading", { name: "Beijing-Shanghai Express Night" })).toBeVisible();
  await page.getByRole("link", { name: "View past events" }).click();
  await expect(page.getByRole("heading", { name: "Beijing-Shanghai Express Night" })).toBeVisible();
  const upcomingBeforeEdit = upcomingFetches;
  const pastBeforeEdit = pastFetches;

  await page.getByRole("heading", { name: "Beijing-Shanghai Express Night" }).click();
  await page.getByRole("button", { name: "Edit Event Beijing-Shanghai Express Night" }).click();
  const editDialog = page.getByRole("dialog", { name: "Edit Event Beijing-Shanghai Express Night" });
  await editDialog.getByLabel("Title (English)").fill("Updated Express Night");

  // Item 2: Failed PUT keeps Save button enabled for direct retry without touching inputs
  const saveButton = editDialog.getByRole("button", { name: "Save" });
  await saveButton.click();
  await expect(editDialog.getByText("Please retry saving")).toBeVisible();
  await expect(saveButton).toBeEnabled();
  await saveButton.click();
  await expect(editDialog).toBeHidden();
  expect(updateAttempts).toBe(2);

  // Item 4 (Slot): Unbooked slot disables Assign when CID is empty, enables after selection, and clears after Unassign
  const slotsPanel = page.getByRole("tabpanel", { name: "Slots" });
  await slotsPanel.getByRole("button", { name: "Assign", exact: true }).click();
  const slotAssignDialog = page.getByRole("dialog", { name: "Assign Slot CCA901" });
  await expect(slotAssignDialog.getByRole("button", { name: "Assign", exact: true })).toBeDisabled();
  await slotAssignDialog.getByLabel("CID").click();
  await page.getByRole("option", { name: "Test Pilot (1000002)" }).click();
  await expect(slotAssignDialog.getByRole("button", { name: "Assign", exact: true })).toBeEnabled();
  await slotAssignDialog.getByRole("button", { name: "Assign", exact: true }).click();
  await expect(slotAssignDialog).toBeHidden();

  await slotsPanel.getByRole("button", { name: "Assign", exact: true }).click();
  await slotAssignDialog.getByRole("button", { name: "Unassign", exact: true }).click();
  await expect(slotAssignDialog).toBeHidden();
  await slotsPanel.getByRole("button", { name: "Assign", exact: true }).click();
  await expect(slotAssignDialog.getByLabel("CID")).toHaveValue("");
  await expect(slotAssignDialog.getByRole("button", { name: "Assign", exact: true })).toBeDisabled();
  await page.keyboard.press("Escape");

  // Item 4 (ATC Position): Uses ControllerInput (/api/atc/controllers) — lists Certified Controller, excludes Test Pilot
  await page.getByRole("tab", { name: "Controllers" }).click();
  const controllersPanel = page.getByRole("tabpanel", { name: "Controllers" });
  await controllersPanel.getByRole("button", { name: "Assign", exact: true }).click();
  const atcAssignDialog = page.getByRole("dialog", { name: "Assign ATC Position ZBAA_DEL" });
  await expect(atcAssignDialog.getByRole("button", { name: "Assign", exact: true })).toBeDisabled();
  await atcAssignDialog.getByLabel("CID").click();
  await expect(page.getByRole("option", { name: "Test Pilot (1000002)" })).toHaveCount(0);
  await page.getByRole("option", { name: "Certified Controller (1000003)" }).click();
  await expect(atcAssignDialog.getByRole("button", { name: "Assign", exact: true })).toBeEnabled();
  await atcAssignDialog.getByRole("button", { name: "Assign", exact: true }).click();
  await expect(atcAssignDialog).toBeHidden();

  // Item 1: Navigating back to upcoming and history lists refetches invalidated caches and shows updated title
  await page.getByRole("link", { name: "Back" }).click();
  await expect(page.getByRole("heading", { name: "Updated Express Night" })).toBeVisible();
  expect(upcomingFetches).toBeGreaterThan(upcomingBeforeEdit);
  await page.getByRole("link", { name: "View past events" }).click();
  await expect(page.getByRole("heading", { name: "Updated Express Night" })).toBeVisible();
  expect(pastFetches).toBeGreaterThan(pastBeforeEdit);
});
