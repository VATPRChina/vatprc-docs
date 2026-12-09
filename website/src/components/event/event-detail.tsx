import { AtcBookingWarning } from "./atc-booking-warning";
import { DateTime } from "./datetime";
import { EventDiscordPublish } from "./event-discord-publish";
import { RequireRole } from "@/components/require-role";
import { components } from "@/lib/api";
import { $api } from "@/lib/client";
import { Trans } from "@lingui/react/macro";
import { Alert } from "@mantine/core";
import { FC } from "react";
import { TbArrowRight } from "react-icons/tb";

export const EventSummary: FC<
  Pick<
    components["schemas"]["EventDto"],
    "start_at" | "end_at" | "start_booking_at" | "end_booking_at" | "start_atc_booking_at"
  >
> = ({ start_at, end_at, start_booking_at, end_booking_at, start_atc_booking_at }) => {
  return (
    <>
      <div className="flex flex-row flex-wrap items-baseline gap-1">
        <span>
          <Trans>Time:</Trans>
        </span>
        <DateTime>{start_at}</DateTime>
        <TbArrowRight size={12} />
        <DateTime>{end_at}</DateTime>
      </div>
      {start_booking_at && end_booking_at ? (
        <div className="flex flex-row flex-wrap items-baseline gap-1">
          <span>
            <Trans>Booking:</Trans>
          </span>
          <DateTime>{start_booking_at}</DateTime>
          <TbArrowRight size={12} />
          <DateTime>{end_booking_at}</DateTime>
        </div>
      ) : (
        <div className="flex flex-row flex-wrap items-baseline gap-1">
          <span>
            <Trans>This event does not have pilot booking.</Trans>
          </span>
        </div>
      )}
      {start_atc_booking_at && (
        <div className="flex flex-row flex-wrap items-baseline gap-1">
          <span>
            <Trans>ATC Booking:</Trans>
          </span>
          <DateTime>{start_atc_booking_at}</DateTime>
          <TbArrowRight size={12} />
          <DateTime>{start_at}</DateTime>
        </div>
      )}
    </>
  );
};

export const EventDetail: FC<{ eventId: string }> = ({ eventId }) => {
  const { data: event, error } = $api.useQuery("get", "/api/events/{id}", {
    params: { path: { id: eventId } },
  });

  return (
    <div className="flex flex-col gap-1">
      {error && (
        <Alert color="red" title={error.title}>
          {error.detail}
        </Alert>
      )}
      {event && <EventSummary {...event} />}
      {event && <AtcBookingWarning eventId={event.id} eventStart={event.start_at} />}
      <div className="flex flex-row items-baseline gap-1">
        {event?.community_link && event.community_link.length > 0 && (
          <a
            href={event.community_link}
            target="_blank"
            rel="noreferrer"
            className="text-(--mantine-color-anchor) hover:underline"
          >
            <Trans>Forum</Trans>
          </a>
        )}
        {event?.vatsim_link && event.vatsim_link.length > 0 && (
          <a
            href={event.vatsim_link}
            target="_blank"
            rel="noreferrer"
            className="text-(--mantine-color-anchor) hover:underline"
          >
            <Trans>VATSIM</Trans>
          </a>
        )}
        {event?.discord_link && (
          <a
            href={event.discord_link}
            target="_blank"
            rel="noreferrer"
            className="text-(--mantine-color-anchor) hover:underline"
          >
            <Trans>Discord post</Trans>
          </a>
        )}
      </div>
      {event && !event.discord_link && (
        <RequireRole role="event-coordinator">
          <div>
            <EventDiscordPublish eventId={event.id} />
          </div>
        </RequireRole>
      )}
      <div>{event?.description}</div>
    </div>
  );
};
