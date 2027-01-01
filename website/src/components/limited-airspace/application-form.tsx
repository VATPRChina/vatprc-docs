import { DateTimeInput } from "@/components/ui/datetime-input";
import type { components } from "@/lib/api";
import { $api } from "@/lib/client";
import { promiseWithLog } from "@/lib/utils";
import { Trans, useLingui } from "@lingui/react/macro";
import { Alert, Button, NumberInput, type NumberInputProps, Select, Textarea, TextInput } from "@mantine/core";
import { useForm } from "@tanstack/react-form";
import { useQueryClient } from "@tanstack/react-query";
import type { FC } from "react";

export const parsePolygon = (value: string) => {
  const points: components["schemas"]["GeoPoint"][] = [];
  for (const line of value.trim().split(/\r?\n/)) {
    const [lat, lon, ...extra] = line.split(",").map((part) => (part.trim() ? Number(part) : NaN));
    if (extra.length || !(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return;
    points.push({ lat, lon });
  }
  const first = points[0];
  const last = points[points.length - 1];
  if (points.length >= 4 && first.lat === last.lat && first.lon === last.lon) return points;
};

const path = "/api/airspace/areas/limited/applications";
const defaultValues = {
  start: "",
  end: "",
  kind: "restricted" as components["schemas"]["LimitedAirspaceType"],
  label: "",
  lower: "",
  upper: "",
  boundary: "circle",
  lat: "",
  lon: "",
  radius: "",
  points: "",
  remarks: "",
};

export const ApplicationForm: FC = () => {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const submit = $api.useMutation("post", path);
  const form = useForm({
    defaultValues,
    listeners: {
      onChange: ({ formApi }) => {
        if (formApi.state.submissionAttempts > 0) void formApi.validate("submit");
      },
    },
    validators: {
      onSubmit: ({ value }) => {
        const fields: Record<string, string> = {};
        if (!value.start) fields.start = t`Start time is required`;
        if (!value.end) fields.end = t`End time is required`;
        else if (Date.parse(value.end) <= Math.max(Date.now(), Date.parse(value.start)))
          fields.end = t`End time must be after the start time and in the future.`;
        if (Number(value.upper) <= Number(value.lower))
          fields.upper = t`Maximum altitude must exceed minimum altitude.`;
        if (value.boundary === "circle") {
          if (!(Math.abs(Number(value.lat)) <= 90)) fields.lat = t`Latitude must be between -90 and 90.`;
          if (!(Math.abs(Number(value.lon)) <= 180)) fields.lon = t`Longitude must be between -180 and 180.`;
          if (!(Number(value.radius) > 0)) fields.radius = t`Radius must be positive.`;
        }
        if (value.boundary === "polygon" && !parsePolygon(value.points))
          fields.points = t`Enter at least four valid points, repeating the first point at the end.`;
        return { fields };
      },
    },
    onSubmit: ({ value, formApi }) => {
      submit.mutate(
        {
          body: {
            start: new Date(value.start).toISOString(),
            end: new Date(value.end).toISOString(),
            kind: value.kind,
            label: value.label.trim(),
            lower_ft: Number(value.lower),
            upper_ft: Number(value.upper),
            remarks: value.remarks.trim() || null,
            boundary:
              value.boundary === "polygon"
                ? { kind: "polygon", points: parsePolygon(value.points)! }
                : {
                    kind: "circle",
                    center: { lat: Number(value.lat), lon: Number(value.lon) },
                    radius_nm: Number(value.radius),
                  },
          },
        },
        {
          onSuccess: () => {
            formApi.reset();
            void queryClient.invalidateQueries($api.queryOptions("get", path));
          },
        },
      );
    },
  });

  const dateTime = (name: "start" | "end", label: string) => (
    <form.Field name={name}>
      {(field) => (
        <DateTimeInput
          required
          label={label}
          value={field.state.value ? new Date(field.state.value) : null}
          onBlur={field.handleBlur}
          onChange={(value) => field.handleChange(value ?? "")}
          timePickerProps={{ hoursInputLabel: t`Hours`, minutesInputLabel: t`Minutes` }}
          submitButtonProps={{ "aria-label": t`Confirm date and time` }}
          error={field.state.meta.errors[0]}
        />
      )}
    </form.Field>
  );

  const numberInput = (name: "lower" | "upper" | "lat" | "lon" | "radius", props: NumberInputProps) => (
    <form.Field name={name}>
      {(field) => (
        <NumberInput
          {...props}
          required
          value={field.state.value}
          onChange={(value) => field.handleChange(String(value))}
          error={field.state.meta.errors[0]}
        />
      )}
    </form.Field>
  );

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        submit.reset();
        promiseWithLog(form.handleSubmit());
      }}
    >
      <fieldset disabled={submit.isPending} className="flex flex-col gap-4">
        <div className="grid gap-3 sm:grid-cols-2">
          {dateTime("start", t`Start at`)}
          {dateTime("end", t`End at`)}
          <form.Field name="kind">
            {(field) => (
              <Select
                allowDeselect={false}
                label={t`Limited airspace type`}
                value={field.state.value}
                onChange={(value) => value && field.handleChange(value)}
                data={[
                  { value: "restricted", label: t`Restricted` },
                  { value: "danger", label: t`Danger` },
                  { value: "prohibited", label: t`Prohibited` },
                ]}
              />
            )}
          </form.Field>
          <form.Field name="label">
            {(field) => (
              <TextInput
                required
                pattern={String.raw`.*\S.*`}
                label={t`Label`}
                value={field.state.value}
                onChange={(event) => field.handleChange(event.currentTarget.value)}
              />
            )}
          </form.Field>
          {numberInput("lower", { allowDecimal: false, min: 0, label: t`Minimum altitude (ft)` })}
          {numberInput("upper", { allowDecimal: false, min: 1, label: t`Maximum altitude (ft)` })}
        </div>
        <form.Field name="boundary">
          {(field) => (
            <>
              <Select
                allowDeselect={false}
                label={t`Boundary`}
                value={field.state.value}
                onChange={(value) => value && field.handleChange(value)}
                data={[
                  { value: "circle", label: t`Circle` },
                  { value: "polygon", label: t`Polygon` },
                ]}
              />
              {field.state.value === "polygon" ? (
                <form.Field name="points">
                  {(points) => (
                    <Textarea
                      required
                      autosize
                      minRows={4}
                      label={t`WGS-84 coordinates`}
                      description={t`Enter decimal latitude, longitude on each line. Repeat the first point to close the polygon.`}
                      placeholder={"21, 115\n22, 115\n22, 116\n21, 115"}
                      value={points.state.value}
                      error={points.state.meta.errors[0]}
                      onChange={(event) => points.handleChange(event.currentTarget.value)}
                    />
                  )}
                </form.Field>
              ) : (
                <div className="grid gap-3 sm:grid-cols-3">
                  {numberInput("lat", {
                    clampBehavior: "none",
                    min: -90,
                    max: 90,
                    label: t`Center latitude (WGS-84 °)`,
                  })}
                  {numberInput("lon", {
                    clampBehavior: "none",
                    min: -180,
                    max: 180,
                    label: t`Center longitude (WGS-84 °)`,
                  })}
                  {numberInput("radius", { allowNegative: false, label: t`Radius (NM)` })}
                </div>
              )}
            </>
          )}
        </form.Field>
        <form.Field name="remarks">
          {(field) => (
            <Textarea
              label={t`Remarks (optional)`}
              value={field.state.value}
              onChange={(event) => field.handleChange(event.currentTarget.value)}
            />
          )}
        </form.Field>
        {submit.isError && (
          <Alert color="red" title={t`Application failed`}>
            {submit.error?.detail}
          </Alert>
        )}
        {submit.isSuccess && (
          <Alert color="green">
            <Trans>Application submitted</Trans>
          </Alert>
        )}
        <Button type="submit" className="self-start" loading={submit.isPending}>
          <Trans>Submit application</Trans>
        </Button>
      </fieldset>
    </form>
  );
};
