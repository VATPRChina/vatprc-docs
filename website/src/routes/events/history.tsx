import { EventCard } from "@/components/event/event-card";
import { components } from "@/lib/api";
import { $api } from "@/lib/client";
import { getQuarterOptions, getRangeQuery, type RangeOption, RECENT_RANGE } from "@/lib/event-history";
import { Trans, useLingui } from "@lingui/react/macro";
import { Alert, Select, Skeleton } from "@mantine/core";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import type { FC } from "react";

type HistorySearch = {
  range: string;
};

const RouteComponent: FC = () => {
  const { range } = Route.useSearch();
  const { t } = useLingui();
  const navigate = useNavigate({ from: Route.fullPath });
  const rangeOptions: RangeOption[] = [{ value: RECENT_RANGE, label: t`Recent 3 months` }, ...getQuarterOptions()];
  const query = getRangeQuery(range);

  const {
    data: events,
    error,
    isLoading,
  } = $api.useQuery("get", "/api/events/past", {
    params: {
      query,
    },
  });

  const sortedEvents = events?.toSorted(
    (a, b) => new Date(b.start_at).getTime() - new Date(a.start_at).getTime(),
  ) satisfies components["schemas"]["EventDto"][] | undefined;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="text-3xl font-bold">
            <Trans>Past Events</Trans>
          </h1>
        </div>
        <div className="flex flex-row items-center gap-1">
          <Link to="/events" className="w-full text-sm underline">
            <Trans>Back to upcoming events</Trans>
          </Link>
          <Select
            label={<Trans>Time Range</Trans>}
            data={rangeOptions}
            value={range}
            onChange={(value) =>
              void navigate({
                search: {
                  range: value ?? RECENT_RANGE,
                },
                replace: true,
              })
            }
            allowDeselect={false}
            className="w-full md:max-w-56"
          />
        </div>
      </div>
      {error && (
        <Alert color="red">
          <Trans>Failed to load past events.</Trans>
        </Alert>
      )}
      {isLoading && (
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2" aria-label={t`Loading past events`}>
          {Array.from({ length: 2 }, (_, index) => (
            <Skeleton key={index} className="aspect-video w-full" />
          ))}
        </div>
      )}
      {!isLoading && !error && sortedEvents?.length === 0 && (
        <Alert>
          <Trans>No past events found in the selected time range.</Trans>
        </Alert>
      )}
      {!isLoading && !error && (
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
          {sortedEvents?.map((event) => (
            <EventCard event={event} key={event.id} />
          ))}
        </div>
      )}
    </div>
  );
};

export const Route = createFileRoute("/events/history")({
  validateSearch: (search: Record<string, unknown>): HistorySearch => ({
    range: typeof search["range"] === "string" ? search["range"] : RECENT_RANGE,
  }),
  component: RouteComponent,
});
