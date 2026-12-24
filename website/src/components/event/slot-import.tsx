import { DateTime } from "./datetime";
import { useUser } from "@/lib/client";
import { $api, client } from "@/lib/client/client";
import { utc } from "@date-fns/utc";
import { Trans, useLingui } from "@lingui/react/macro";
import { ActionIcon, Alert, Button, Modal, Pill, Table, useMantineTheme } from "@mantine/core";
import { Dropzone, FileWithPath } from "@mantine/dropzone";
import { useDisclosure } from "@mantine/hooks";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { parse } from "date-fns";
import { unique } from "radash";
import { type FC, useState } from "react";
import { TbFileImport, TbFileTypeCsv, TbUpload, TbX } from "react-icons/tb";

interface Slot {
  airspace: string;
  icao_codes: string[];
  enter_at: Date;
  leave_at?: Date;
  callsign?: string;
  aircraft_type_icao?: string;
}

const DATE_TIME_PATTERN = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/;

const isHeaderLine = (cells: string[]) => {
  const first = cells[0]?.toLowerCase();
  const second = cells[1]?.toLowerCase();
  return first === "dep" || first === "departure" || second === "dep_time" || second === "enter_at";
};

const parseUtcDateTime = (raw: string): Date | null => {
  if (!DATE_TIME_PATTERN.test(raw)) return null;
  const parsed = parse(raw, "yyyy-MM-dd HH:mm", Date.now(), { in: utc });
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

export const ImportSlot: FC<{ eventId: string }> = ({ eventId }) => {
  const { t } = useLingui();
  const [opened, { toggle, close }] = useDisclosure(false);
  const theme = useMantineTheme();
  const user = useUser();
  const queryClient = useQueryClient();

  const [slots, setSlots] = useState<Slot[]>([]);
  const [fileError, setFileError] = useState<Error | null>(null);

  const { error, isPending, mutate, reset } = useMutation({
    mutationKey: $api.queryOptions("get", "/api/events/{event_id}/slots", { params: { path: { event_id: eventId } } })
      .queryKey,
    mutationFn: async () => {
      const existingSlotsResponse = await client.GET("/api/events/{event_id}/slots", {
        params: { path: { event_id: eventId } },
      });
      const airspaceIds = new Map<string, string>();
      for (const existing of existingSlotsResponse.data ?? []) {
        airspaceIds.set(existing.airspace.name, existing.airspace.id);
      }

      const missingAirspaces = unique(slots, (s) => s.airspace).filter((s) => !airspaceIds.has(s.airspace));
      const createdAirspaces = await Promise.all(
        missingAirspaces.map((slot) =>
          client.POST("/api/events/{event_id}/airspaces", {
            params: { path: { event_id: eventId } },
            body: { name: slot.airspace, icao_codes: slot.icao_codes, description: "" },
          }),
        ),
      );
      const airspaceError = createdAirspaces.find((response) => response.error)?.error;
      if (airspaceError) {
        throw new Error(airspaceError.detail || airspaceError.title || t`Failed to import slots.`);
      }
      for (const created of createdAirspaces) {
        if (created.data) {
          airspaceIds.set(created.data.name, created.data.id);
        }
      }

      const slotResponses = await Promise.all(
        slots.map((slot) =>
          client.POST("/api/events/{event_id}/slots", {
            params: { path: { event_id: eventId } },
            body: {
              airspace_id: airspaceIds.get(slot.airspace) ?? "",
              enter_at: slot.enter_at.toISOString(),
              leave_at: slot.leave_at?.toISOString(),
              callsign: slot.callsign,
              aircraft_type_icao: slot.aircraft_type_icao,
            },
          }),
        ),
      );
      const slotError = slotResponses.find((response) => response.error)?.error;
      if (slotError) {
        const remainingSlots = slots.filter((_, index) => Boolean(slotResponses[index]?.error));
        setSlots(remainingSlots);
        if (remainingSlots.length < slots.length) {
          void queryClient.invalidateQueries(
            $api.queryOptions("get", "/api/events/{event_id}/slots", { params: { path: { event_id: eventId } } }),
          );
        }
        throw new Error(slotError.detail || slotError.title || t`Failed to import slots.`);
      }
    },
    onSuccess: () => {
      handleClose();
      return queryClient.invalidateQueries(
        $api.queryOptions("get", "/api/events/{event_id}/slots", { params: { path: { event_id: eventId } } }),
      );
    },
  });

  const handleClose = () => {
    close();
    setSlots([]);
    setFileError(null);
    reset();
  };

  const onDrop = async (files: FileWithPath[]) => {
    try {
      setFileError(null);
      reset();
      const file = files[0];
      const data = (await file?.text()) ?? "";
      const nonEmptyLines = data
        .split(/\r\n|\r|\n/)
        .map((line, index) => ({ text: line.trim(), lineNumber: index + 1 }))
        .filter((entry) => entry.text.length > 0);

      const dataLines =
        nonEmptyLines.length > 0 && isHeaderLine(nonEmptyLines[0].text.split(",").map((cell) => cell.trim()))
          ? nonEmptyLines.slice(1)
          : nonEmptyLines;

      const parsedSlots = dataLines.map((entry) => {
        const [dep = "", depTime = "", arr = "", arrTime = "", callsign = "", aircraftTypeIcao = ""] = entry.text
          .split(",")
          .map((cell) => cell.trim());
        const lineNumber = entry.lineNumber;
        if (!dep || !depTime || !arr) {
          throw new Error(t`Invalid CSV format on line ${lineNumber}: dep, dep_time, and arr are required.`);
        }
        const enterAt = parseUtcDateTime(depTime);
        if (!enterAt) {
          throw new Error(t`Invalid dep_time on line ${lineNumber}: expected yyyy-MM-dd HH:mm in UTC.`);
        }
        let leaveAt: Date | undefined;
        if (arrTime) {
          const parsedLeave = parseUtcDateTime(arrTime);
          if (!parsedLeave) {
            throw new Error(t`Invalid arr_time on line ${lineNumber}: expected yyyy-MM-dd HH:mm in UTC.`);
          }
          if (parsedLeave <= enterAt) {
            throw new Error(t`Invalid time range on line ${lineNumber}: arr_time must be after dep_time.`);
          }
          leaveAt = parsedLeave;
        }
        return {
          airspace: `${dep} - ${arr}`,
          icao_codes: [dep, arr],
          enter_at: enterAt,
          leave_at: leaveAt,
          callsign: callsign || undefined,
          aircraft_type_icao: aircraftTypeIcao || undefined,
        };
      });

      setSlots(parsedSlots);
    } catch (caught) {
      setSlots([]);
      setFileError(caught instanceof Error ? caught : new Error(t`Failed to read the CSV file.`));
    }
  };

  const onSubmit = () => {
    mutate();
  };

  if (!user?.roles.includes("event-coordinator")) return null;
  return (
    <>
      <ActionIcon variant="subtle" aria-label={t`Import Slots`} onClick={toggle}>
        <TbFileImport size={18} />
      </ActionIcon>
      <Modal opened={opened} onClose={handleClose} title={t`Import slots`} size="xl">
        <div className="flex flex-col gap-4">
          {(fileError ?? error) && (
            <Alert color="red" title={<Trans>Failed to import slots.</Trans>}>
              {(fileError ?? error)?.message}
            </Alert>
          )}
          <p className="text-base">
            <Trans>
              CSV columns: dep, dep_time, arr, arr_time, callsign, aircraft_type_icao (UTC time in yyyy-MM-dd HH:mm;
              arr_time, callsign, and aircraft_type_icao are optional; header row is optional).
            </Trans>
          </p>
          <Dropzone onDrop={(files) => void onDrop(files)}>
            <div className="pointer-events-none flex flex-wrap items-center justify-center gap-2">
              <Dropzone.Accept>
                <TbUpload color={theme.colors.green[7]} size={52} strokeWidth={1.5} />
              </Dropzone.Accept>
              <Dropzone.Reject>
                <TbX color={theme.colors.red[7]} size={52} strokeWidth={1.5} />
              </Dropzone.Reject>
              <Dropzone.Idle>
                <TbFileTypeCsv color={theme.colors.gray[7]} size={52} strokeWidth={1.5} />
              </Dropzone.Idle>

              <p className="text-xl leading-none">
                <Trans>Drag CSV here or click to select files</Trans>
              </p>
            </div>
          </Dropzone>
          <Button onClick={onSubmit} disabled={slots.length === 0} loading={isPending}>
            <Trans>Create Slots</Trans>
          </Button>
          <Table highlightOnHover>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>
                  <Trans>Area</Trans>
                </Table.Th>
                <Table.Th>
                  <Trans>Enter at</Trans>
                </Table.Th>
                <Table.Th>
                  <Trans>Callsign</Trans>
                </Table.Th>
                <Table.Th>
                  <Trans>Aircraft Type</Trans>
                </Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {slots.map((slot, i) => (
                <Table.Tr key={i}>
                  <Table.Td>{slot.airspace}</Table.Td>
                  <Table.Td>
                    <div className="flex flex-col gap-1">
                      <p className="text-base">
                        <Pill className="mr-1">
                          <Trans>CTOT</Trans>
                        </Pill>
                        <DateTime noDate>{slot.enter_at}</DateTime>
                      </p>
                      {slot.leave_at && (
                        <p className="text-base">
                          <Pill className="mr-1">
                            <Trans>ELDT</Trans>
                          </Pill>
                          <DateTime noDate>{slot.leave_at}</DateTime>
                        </p>
                      )}
                    </div>
                  </Table.Td>
                  <Table.Td>{slot.callsign}</Table.Td>
                  <Table.Td>{slot.aircraft_type_icao}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </div>
      </Modal>
    </>
  );
};
