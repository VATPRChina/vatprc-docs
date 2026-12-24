import { POSITION_KINDS_MAP, POSITION_STATE_MAP } from "../atc-permission-modal";
import { DateTimeInput } from "../ui/datetime-input";
import { components } from "@/lib/api";
import { $api } from "@/lib/client";
import { promiseWithLog } from "@/lib/utils";
import { utc } from "@date-fns/utc";
import { Trans, useLingui } from "@lingui/react/macro";
import { Alert, Button, Modal, Select, TextInput } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { useForm } from "@tanstack/react-form";
import { useQueryClient } from "@tanstack/react-query";
import { addHours, formatISO, setMinutes, setSeconds } from "date-fns";
import { type FC, FormEvent } from "react";

export const CreateAtcSlot: FC<{ eventId: string; positionId?: string }> = ({ eventId, positionId }) => {
  const { t, i18n } = useLingui();
  const [opened, { toggle, close }] = useDisclosure(false);

  const queryClient = useQueryClient();
  const {
    data: event,
    error: eventError,
    isLoading,
  } = $api.useQuery("get", "/api/events/{id}", { params: { path: { id: eventId ?? "0" } } }, { enabled: !!eventId });
  const { data: slots, error: slotsError } = $api.useQuery("get", "/api/events/{event_id}/controllers", {
    params: { path: { event_id: eventId } },
  });
  const slot = slots?.find((s) => s.id === positionId);
  const callsign = slot?.callsign;

  const onSuccess = () => {
    close();
    promiseWithLog(
      queryClient.invalidateQueries(
        $api.queryOptions("get", "/api/events/{event_id}/controllers", {
          params: { path: { event_id: eventId } },
        }),
      ),
    );
  };
  const {
    mutate: create,
    isPending: isCreatePending,
    error: createError,
  } = $api.useMutation("post", "/api/events/{event_id}/controllers", {
    onSuccess,
  });
  const {
    mutate: update,
    isPending: isUpdatePending,
    error: updateError,
  } = $api.useMutation("put", "/api/events/{event_id}/controllers/{position_id}", { onSuccess });
  const defaultStartAt = setMinutes(setSeconds(Date.now(), 0), 0);
  const form = useForm({
    defaultValues: {
      callsign: slot?.callsign ?? "",
      start_at: slot?.start_at ?? event?.start_at ?? formatISO(defaultStartAt),
      end_at: slot?.end_at ?? event?.end_at ?? formatISO(addHours(defaultStartAt, 1)),
      position_kind_id: slot?.position_kind_id ?? "DEL",
      minimum_controller_state: slot?.minimum_controller_state ?? "student",
      remarks: slot?.remarks ?? "",
    } satisfies components["schemas"]["EventAtcPositionSaveRequest"],
    onSubmit: ({ value }) => {
      if (positionId) {
        update({ params: { path: { event_id: eventId, position_id: positionId } }, body: value });
      } else {
        create({ params: { path: { event_id: eventId } }, body: value });
      }
    },
    listeners: {
      onChange: ({ formApi }) => {
        if (formApi.state.submissionAttempts > 0) {
          void formApi.validate("submit");
        }
      },
    },
    validators: {
      onSubmit: ({ value }) => {
        const fields: Record<string, string> = {};
        if (!value.callsign.trim()) {
          fields["callsign"] = t`Callsign is required`;
        }
        if (new Date(value.start_at) >= new Date(value.end_at)) {
          fields["end_at"] = t`End time must be after start time`;
        }
        return { fields };
      },
    },
  });

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    promiseWithLog(form.handleSubmit());
  };

  return (
    <>
      {!positionId ? (
        <Button variant="subtle" onClick={toggle}>
          <Trans>Create ATC Position</Trans>
        </Button>
      ) : (
        <Button variant="subtle" onClick={toggle} size="compact-sm">
          <Trans>Edit</Trans>
        </Button>
      )}
      <Modal
        opened={opened}
        onClose={close}
        size="xl"
        title={positionId ? t`Edit ATC Position ${callsign}` : t`Create ATC Position`}
      >
        <form onSubmit={onSubmit} className="flex flex-col gap-4">
          {(eventError ?? slotsError ?? createError ?? updateError) && (
            <Alert color="red" title={(eventError ?? slotsError ?? createError ?? updateError)?.title}>
              {(eventError ?? slotsError ?? createError ?? updateError)?.detail}
            </Alert>
          )}
          <form.Field name="callsign">
            {(field) => (
              <TextInput
                label={t`Callsign`}
                onChange={(e) => field.handleChange(e.target.value.toUpperCase().replaceAll(" ", "_"))}
                value={field.state.value}
                onBlur={field.handleBlur}
                disabled={isLoading}
                error={field.state.meta.errors.join("")}
              />
            )}
          </form.Field>
          <div className="grid grid-cols-2 gap-2">
            <form.Field name="start_at">
              {(field) => (
                <DateTimeInput
                  label={t`Start at`}
                  onChange={(e) => field.handleChange(formatISO(e ?? new Date(), { in: utc }))}
                  value={new Date(field.state.value)}
                  onBlur={field.handleBlur}
                  disabled={isLoading}
                  error={field.state.meta.errors.join("")}
                />
              )}
            </form.Field>
            <form.Field name="end_at">
              {(field) => (
                <DateTimeInput
                  label={t`End at`}
                  onChange={(e) => field.handleChange(formatISO(e ?? new Date(), { in: utc }))}
                  value={new Date(field.state.value)}
                  onBlur={field.handleBlur}
                  disabled={isLoading}
                  error={field.state.meta.errors.join("")}
                />
              )}
            </form.Field>
          </div>
          <form.Field name="position_kind_id">
            {(field) => (
              <Select
                label={t`Position`}
                onChange={(e) => e && field.handleChange(e)}
                value={field.state.value}
                onBlur={field.handleBlur}
                disabled={isLoading}
                data={POSITION_KINDS_MAP.entries()
                  .map(([id, name]) => ({ value: id, label: i18n._(name) }))
                  .toArray()}
              />
            )}
          </form.Field>
          <form.Field name="minimum_controller_state">
            {(field) => (
              <Select
                label={t`Minimum State`}
                onChange={(e) => e && field.handleChange(e)}
                value={field.state.value}
                onBlur={field.handleBlur}
                disabled={isLoading}
                data={POSITION_STATE_MAP.entries()
                  .map(([id, name]) => ({ value: id, label: i18n._(name) }))
                  .toArray()}
              />
            )}
          </form.Field>
          <form.Field name="remarks">
            {(field) => (
              <TextInput
                label={t`Remark`}
                onChange={(e) => field.handleChange(e.target.value)}
                value={field.state.value}
                onBlur={field.handleBlur}
                disabled={isLoading}
              ></TextInput>
            )}
          </form.Field>
          <div className="flex flex-wrap items-center gap-1">
            <Button variant="subtle" type="submit" loading={isCreatePending || isUpdatePending}>
              {positionId ? t`Save` : t`Create`}
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
};
