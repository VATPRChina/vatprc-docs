import NoEventImage from "@/assets/no-event-image.svg";
import { AuditLogTable } from "@/components/audit-log/audit-log-table";
import { BackButton } from "@/components/back-button";
import { AtcSlotList } from "@/components/event/atc-slot-list";
import { CreateEvent } from "@/components/event/event-create";
import { EventDetail } from "@/components/event/event-detail";
import { SlotList } from "@/components/event/slot-list";
import { RequireRole } from "@/components/require-role";
import { $api, usePermission } from "@/lib/client";
import { Trans, useLingui } from "@lingui/react/macro";
import { Alert, Skeleton, Tabs } from "@mantine/core";
import { createFileRoute, Link } from "@tanstack/react-router";
import type { FC } from "react";
import { TbAirTrafficControl, TbCalendar, TbHistory } from "react-icons/tb";

const RouteComponent: FC = () => {
  const { id } = Route.useParams();
  const { i18n } = useLingui();
  const isEventCoordinator = usePermission("event-coordinator");
  const {
    data: event,
    error,
    isLoading,
  } = $api.useQuery("get", "/api/events/{id}", {
    params: { path: { id: id } },
  });
  const hasPilotBooking = Boolean(event?.start_booking_at && event?.end_booking_at);
  const showSlotTab = hasPilotBooking || isEventCoordinator;

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <Alert color="red" title={error.title}>
          {error.detail}
        </Alert>
      )}
      {isLoading && <Skeleton h={320} />}
      {event && (
        <div key={event.id} className="flex flex-col gap-4">
          <BackButton />
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
            <img src={event.image_url ?? NoEventImage} className="aspect-video" />
            <div className="flex flex-col gap-1">
              <div className="flex flex-row items-center gap-1">
                <Link
                  to="/events/$id"
                  params={{ id: event.id }}
                  role="heading"
                  aria-level={1}
                  className="text-4xl font-bold"
                >
                  {i18n.locale === "en" ? (event.title_en ?? event.title) : event.title}
                </Link>
                <CreateEvent eventId={event?.id} />
              </div>
              <EventDetail eventId={event.id} />
            </div>
          </div>
          <Tabs key={String(hasPilotBooking)} defaultValue={hasPilotBooking ? "slot" : "controller"}>
            <Tabs.List className="mb-2">
              {showSlotTab && (
                <Tabs.Tab value="slot" leftSection={<TbCalendar />}>
                  <Trans>Slots</Trans>
                </Tabs.Tab>
              )}
              <Tabs.Tab value="controller" leftSection={<TbAirTrafficControl />}>
                <Trans>Controllers</Trans>
              </Tabs.Tab>
              <RequireRole role="volunteer">
                <Tabs.Tab value="audit" leftSection={<TbHistory />}>
                  <Trans>Audit Logs</Trans>
                </Tabs.Tab>
              </RequireRole>
            </Tabs.List>

            {showSlotTab && (
              <Tabs.Panel value="slot" className="flex flex-col gap-1">
                <SlotList eventId={event.id} />
              </Tabs.Panel>
            )}

            <Tabs.Panel value="controller" className="flex flex-col gap-1">
              <AtcSlotList eventId={event.id} />
            </Tabs.Panel>

            <RequireRole role="volunteer">
              <Tabs.Panel value="audit" className="flex flex-col gap-1">
                <EventAuditLogPanel eventId={event.id} />
              </Tabs.Panel>
            </RequireRole>
          </Tabs>
        </div>
      )}
    </div>
  );
};

const EventAuditLogPanel: FC<{ eventId: string }> = ({ eventId }) => {
  const { data, error, isLoading } = $api.useQuery("get", "/api/events/{id}/audit", {
    params: { path: { id: eventId } },
  });

  return <AuditLogTable data={data} error={error} isLoading={isLoading} />;
};

export const Route = createFileRoute("/events/$id")({
  component: RouteComponent,
});
