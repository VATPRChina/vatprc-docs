import { expect, test as baseTest } from "vitest";
import { getClient } from "../../../lib/backend.js";

const test = baseTest
  .extend("coordinator", async ({}) => getClient(["event-coordinator"]))
  .extend("user", async ({}) => getClient([]))
  .extend("event", async ({ coordinator }) => {
    const result = await coordinator.POST("/api/events", {
      body: {
        title: "Discord test event",
        start_at: "2031-10-20T10:00:00Z",
        end_at: "2031-10-20T13:00:00Z",
        description: "An event without a Discord post.",
      },
    });
    expect(result.data?.discord_link).toBeNull();
    return result.data!;
  });

test("only event coordinators can list Discord channels and publish", async ({
  user,
  event,
}) => {
  const channels = await user.GET("/api/events/discord/channels");
  expect(channels.response.status).toBe(403);

  const publish = await user.POST("/api/events/{id}/discord", {
    params: { path: { id: event.id } },
    body: { channel_id: "123456789012345678" },
  });
  expect(publish.response.status).toBe(403);
});

test("lists no channels when Discord is disabled", async ({ coordinator }) => {
  const channels = await coordinator.GET("/api/events/discord/channels");
  expect(channels.response.status).toBe(200);
  expect(channels.data).toEqual([]);
});
