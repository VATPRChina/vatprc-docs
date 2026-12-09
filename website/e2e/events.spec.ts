import { expect, test } from "playwright/test";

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

test("a coordinator publishes an event to a selected Discord channel", async ({ page, baseURL }) => {
  const id = "01J2N4V2BNSP3E5Q9MBA3AE8E3";
  const channelId = "123456789012345678";
  const discordLink = `https://discord.com/channels/123/${channelId}/456`;
  const event = {
    id,
    title: "Discord Event",
    start_at: "2031-10-20T10:00:00Z",
    end_at: "2031-10-20T13:00:00Z",
    description: "Event details",
    discord_link: null as string | null,
  };

  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== baseURL) return route.abort();
    switch (url.pathname) {
      case "/uniapi/api/session":
        return route.fulfill({ json: { user: { id, full_name: "Coordinator", roles: ["event-coordinator"] } } });
      case `/uniapi/api/events/${id}`:
        return route.fulfill({ json: event });
      case `/uniapi/api/events/${id}/controllers`:
        return route.fulfill({ json: [] });
      case "/uniapi/api/events/discord/channels":
        return route.fulfill({
          json: [
            { id: "234567890123456789", name: "general" },
            { id: channelId, name: "events" },
          ],
        });
      case `/uniapi/api/events/${id}/discord`:
        expect(route.request().method()).toBe("POST");
        expect(route.request().postDataJSON()).toEqual({ channel_id: channelId });
        event.discord_link = discordLink;
        return route.fulfill({ json: event });
      default:
        if (url.pathname.startsWith("/uniapi/")) return route.fulfill({ status: 404 });
        return route.continue();
    }
  });

  await page.goto(`/en/events/${id}`);
  await page.getByRole("button", { name: "Publish to Discord" }).click();
  const dialog = page.getByRole("dialog", { name: "Publish to Discord" });
  const publish = dialog.getByRole("button", { name: "Publish", exact: true });
  await expect(publish).toBeDisabled();
  await dialog.getByLabel("Discord channel").click();
  await page.getByRole("option", { name: "#events" }).click();
  await publish.click();
  await expect(page.getByRole("link", { name: "Discord post" })).toHaveAttribute("href", discordLink);
  await expect(page.getByRole("button", { name: "Publish to Discord" })).toHaveCount(0);
});
