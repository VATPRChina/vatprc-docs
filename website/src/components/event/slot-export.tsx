import { RequireRole } from "../require-role";
import { components } from "@/lib/api";
import { client } from "@/lib/client/client";
import { useLingui } from "@lingui/react/macro";
import { ActionIcon } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { useMutation } from "@tanstack/react-query";
import type { FC } from "react";
import { TbFileExport } from "react-icons/tb";

const parseProblemDetails = async (error: unknown): Promise<Partial<components["schemas"]["ProblemDetails"]>> => {
  if (error instanceof Blob) {
    try {
      return JSON.parse(await error.text()) as Partial<components["schemas"]["ProblemDetails"]>;
    } catch {
      return {};
    }
  }
  if (typeof error === "string") {
    try {
      return JSON.parse(error) as Partial<components["schemas"]["ProblemDetails"]>;
    } catch {
      return { detail: error };
    }
  }
  if (error && typeof error === "object") {
    return error;
  }
  return {};
};

export const ExportSlot: FC<{ eventId: string }> = ({ eventId }) => {
  const { t } = useLingui();
  const { mutate, isPending } = useMutation({
    mutationFn: async () => {
      const { data, error, response } = await client.GET("/api/events/{event_id}/slots/bookings.csv", {
        params: { path: { event_id: eventId } },
        parseAs: "blob",
      });
      if (error !== undefined || !data) {
        if (response.status > 0 && response.status < 500) {
          const problem = await parseProblemDetails(error);
          notifications.show({
            color: "red",
            title: problem.title ?? t`Failed to export slots.`,
            message: problem.detail ?? response.statusText,
          });
        }
        return;
      }
      const url = URL.createObjectURL(data);
      try {
        const link = document.createElement("a");
        link.download = "slot_booking.csv";
        link.href = url;
        document.body.appendChild(link);
        link.click();
        link.remove();
      } finally {
        setTimeout(() => URL.revokeObjectURL(url), 0);
      }
    },
  });

  return (
    <RequireRole role="event-coordinator">
      <ActionIcon
        variant="subtle"
        aria-label={t`Export slots`}
        loading={isPending}
        disabled={isPending}
        onClick={() => mutate()}
      >
        <TbFileExport />
      </ActionIcon>
    </RequireRole>
  );
};
