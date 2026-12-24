import { expect, test as baseTest } from "vitest";
import { getClient } from "../../lib/backend.js";
import { components } from "../../lib/api/schema.js";

const test = baseTest
  .extend("coordinator", async ({}) => {
    return await getClient(["event-coordinator"]);
  })
  .extend("user", async ({}) => {
    return await getClient([]);
  });

test("GET /api/events lists current events", async ({ coordinator }) => {
  const suffix = Date.now().toString();
  const event: components["schemas"]["EventSaveRequest"] = {
    title: `E2E Listed Event ${suffix}`,
    title_en: `E2E Listed Event EN ${suffix}`,
    description: "",
    start_at: "2031-02-20T10:00:00Z",
    end_at: "2031-02-20T12:00:00Z",
  };

  const createdEvent = await coordinator.POST("/api/events", {
    body: event,
  });

  const { data, error, response } = await coordinator.GET("/api/events");

  expect(error).toBeFalsy();
  expect(response.status).toBe(200);
  expect(data).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        id: createdEvent.data.id,
        ...event,
      }),
    ]),
  );
});

test("GET /api/events excludes past events", async ({ coordinator }) => {
  const suffix = Date.now().toString();
  const event: components["schemas"]["EventSaveRequest"] = {
    title: `E2E Past Event ${suffix}`,
    title_en: `E2E Past Event EN ${suffix}`,
    description: "",
    start_at: "2020-02-20T10:00:00Z",
    end_at: "2020-02-20T12:00:00Z",
  };

  const createdPastEvent = await coordinator.POST("/api/events", {
    body: event,
  });

  const { data, error, response } = await coordinator.GET("/api/events");

  expect(error).toBeFalsy();
  expect(response.status).toBe(200);
  expect(data).not.toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        id: createdPastEvent.data.id,
      }),
    ]),
  );
});

test("GET /api/events/past lists past events", async ({ coordinator }) => {
  const suffix = Date.now().toString();
  const event: components["schemas"]["EventSaveRequest"] = {
    title: `E2E Past Event ${suffix}`,
    title_en: `E2E Past Event EN ${suffix}`,
    description: "",
    start_at: "2020-02-20T10:00:00Z",
    end_at: "2020-02-20T12:00:00Z",
  };

  const createdPastEvent = await coordinator.POST("/api/events", {
    body: event,
  });
  const createdEventBeforeCutoff = await coordinator.POST("/api/events", {
    body: {
      ...event,
      title: `E2E Past Event Before Cutoff ${suffix}`,
      title_en: `E2E Past Event Before Cutoff EN ${suffix}`,
      start_at: "2019-12-20T10:00:00Z",
      end_at: "2019-12-20T12:00:00Z",
    },
  });
  const createdEventAfterCutoff = await coordinator.POST("/api/events", {
    body: {
      ...event,
      title: `E2E Past Event After Cutoff ${suffix}`,
      title_en: `E2E Past Event After Cutoff EN ${suffix}`,
      start_at: "2020-04-20T10:00:00Z",
      end_at: "2020-04-20T12:00:00Z",
    },
  });

  const { data, error, response } = await coordinator.GET("/api/events/past", {
    params: {
      query: {
        since: "2020-01-01T00:00:00Z",
        until: "2020-03-31T00:00:00Z",
      },
    },
  });

  expect(error).toBeFalsy();
  expect(response.status).toBe(200);
  expect(data).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        id: createdPastEvent.data.id,
        ...createdPastEvent.data,
      }),
    ]),
  );
  expect(data).not.toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        id: createdEventBeforeCutoff.data.id,
      }),
    ]),
  );
  expect(data).not.toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        id: createdEventAfterCutoff.data.id,
      }),
    ]),
  );
});

test("POST /api/events creates an event", async ({ coordinator }) => {
  const suffix = Date.now().toString();
  const event: components["schemas"]["EventSaveRequest"] = {
    title: `E2E Past Event ${suffix}`,
    title_en: `E2E Past Event EN ${suffix}`,
    description: "Created by the e2e POST /api/events test.",
    start_at: "2030-01-15T10:00:00Z",
    end_at: "2030-01-15T12:00:00Z",
    start_booking_at: "2030-01-01T00:00:00Z",
    end_booking_at: "2030-01-14T00:00:00Z",
    start_atc_booking_at: "2030-01-02T00:00:00Z",
    image_url: "https://example.test/event.png",
    community_link: "https://community.example.test/events/e2e",
    vatsim_link: "https://my.vatsim.net/events/e2e",
  };

  const { data, error, response } = await coordinator.POST("/api/events", {
    body: event,
  });

  expect(error).toBeFalsy();
  expect(response.status).toBe(200);
  expect(data).toBeTruthy();
  expect(data.id).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
  expect(data.title).toBe(event.title);
  expect(data.title_en).toBe(event.title_en);
  expect(data.description).toBe(event.description);
  expect(data.start_at).toBe(event.start_at);
  expect(data.end_at).toBe(event.end_at);
  expect(data.start_booking_at).toBe(event.start_booking_at);
  expect(data.end_booking_at).toBe(event.end_booking_at);
  expect(data.start_atc_booking_at).toBe(event.start_atc_booking_at);
  expect(data.image_url).toBe(event.image_url);
  expect(data.community_link).toBe(event.community_link);
  expect(data.vatsim_link).toBe(event.vatsim_link);
});

test("POST /api/events rejects users without event coordinator permission", async ({
  user,
}) => {
  const { data, error, response } = await user.POST("/api/events", {
    body: {
      title: `E2E Past Event`,
      title_en: `E2E Past Event EN`,
      description: "Created by the e2e POST /api/events test.",
      start_at: "2030-01-15T10:00:00Z",
      end_at: "2030-01-15T12:00:00Z",
    },
  });

  expect(response.status).toBe(403);
  expect(data).toBeFalsy();
  expect(error).toEqual({
    detail: "only user with roles {EventCoordinator} can perform this action",
    status: 403,
    title: "only user with roles {EventCoordinator} can perform this action",
    type: "urn:vatprc-uniapi-error:forbidden",
  });
});

test("ongoing events appear only in current events and not in past events", async ({
  coordinator,
}) => {
  const suffix = Date.now().toString();
  const createdOngoing = await coordinator.POST("/api/events", {
    body: {
      title: `E2E Ongoing Event ${suffix}`,
      title_en: `E2E Ongoing Event EN ${suffix}`,
      description: "",
      start_at: "2020-02-20T10:00:00Z",
      end_at: "2031-02-20T12:00:00Z",
    },
  });
  expect(createdOngoing.response.status).toBe(200);

  const current = await coordinator.GET("/api/events");
  expect(current.response.status).toBe(200);
  expect(current.data).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ id: createdOngoing.data!.id }),
    ]),
  );

  const past = await coordinator.GET("/api/events/past");
  expect(past.response.status).toBe(200);
  expect(past.data).not.toEqual(
    expect.arrayContaining([
      expect.objectContaining({ id: createdOngoing.data!.id }),
    ]),
  );
});

test("POST /api/events rejects invalid external links and reversed time ranges", async ({
  coordinator,
}) => {
  const baseEvent = {
    title: "Validation Event",
    description: "",
    start_at: "2030-01-15T10:00:00Z",
    end_at: "2030-01-15T12:00:00Z",
  };

  for (const invalidBody of [
    { ...baseEvent, community_link: "javascript:alert(1)" },
    { ...baseEvent, vatsim_link: "community.vatprc.net/t/123" },
    { ...baseEvent, end_at: "2030-01-15T09:00:00Z" },
    {
      ...baseEvent,
      start_booking_at: "2030-01-10T00:00:00Z",
      end_booking_at: "2030-01-09T00:00:00Z",
    },
  ]) {
    const res = await coordinator.POST("/api/events", { body: invalidBody });
    expect(res.response.status).toBe(400);
    expect(res.error?.type).toBe("urn:vatprc-uniapi-error:bad-request");
  }
});
