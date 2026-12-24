import { AtcBookingWarning } from "./atc-booking-warning";
import { DateTime } from "./datetime";
import { MarkdownContent } from "@/components/doc/markdown-content";
import { MarkdownDoc } from "@/components/doc/markdown-doc";
import { compileMarkdownDoc } from "@/components/doc/markdown-doc-compile";
import { components } from "@/lib/api";
import { $api } from "@/lib/client";
import { Trans } from "@lingui/react/macro";
import { Alert } from "@mantine/core";
import { FC, useMemo } from "react";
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
  const descriptionDoc = useMemo(
    () => (event?.description ? compileMarkdownDoc(event.description, { frontmatter: false }) : null),
    [event?.description],
  );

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
      </div>
      {descriptionDoc && (
        <MarkdownDoc inline>
          <MarkdownContent markdown={descriptionDoc.markdown} />
        </MarkdownDoc>
      )}
    </div>
  );
};
