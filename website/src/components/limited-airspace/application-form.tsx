import type { components } from "@/lib/api";
import { $api } from "@/lib/client";
import { parsePolygon } from "@/lib/limited-airspace";
import { Trans, useLingui } from "@lingui/react/macro";
import { Alert, Button, NativeSelect, Textarea, TextInput } from "@mantine/core";
import { useQueryClient } from "@tanstack/react-query";
import { type FC, useState } from "react";

export const ApplicationForm: FC = () => {
  const { t } = useLingui();
  const [polygon, setPolygon] = useState(false);
  const [error, setError] = useState("");
  const queryClient = useQueryClient();
  const submit = $api.useMutation("post", "/api/limited-airspace/applications");
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const data = new FormData(form);
        const field = (name: string) => {
          const value = data.get(name);
          return typeof value === "string" ? value.trim() : "";
        };
        const start = field("start") + "Z";
        const end = field("end") + "Z";
        const lower_ft = Number(field("lower"));
        const upper_ft = Number(field("upper"));
        submit.reset();
        if (Date.parse(end) <= Math.max(Date.now(), Date.parse(start)))
          return setError(t`End time must be after the start time and in the future.`);
        if (upper_ft <= lower_ft) return setError(t`Maximum altitude must exceed minimum altitude.`);
        if (!polygon && Number(field("radius")) <= 0) return setError(t`Radius must be positive.`);
        const points = polygon ? parsePolygon(field("points")) : undefined;
        if (polygon && !points)
          return setError(t`Enter at least four valid points, repeating the first point at the end.`);
        setError("");
        submit.mutate(
          {
            body: {
              start: new Date(start).toISOString(),
              end: new Date(end).toISOString(),
              lower_ft,
              upper_ft,
              label: field("label"),
              remarks: field("remarks") || null,
              kind: field("kind") as components["schemas"]["LimitedAirspaceType"],
              boundary: points
                ? { kind: "polygon", points }
                : {
                    kind: "circle",
                    center: { lat: Number(field("lat")), lon: Number(field("lon")) },
                    radius_nm: Number(field("radius")),
                  },
            },
          },
          {
            onSuccess: () => {
              form.reset();
              setPolygon(false);
              void queryClient.invalidateQueries($api.queryOptions("get", "/api/limited-airspace/applications"));
            },
          },
        );
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <TextInput required type="datetime-local" name="start" label={t`Start (UTC)`} />
        <TextInput required type="datetime-local" name="end" label={t`End (UTC)`} />
        <NativeSelect
          label={t`Limited airspace type`}
          name="kind"
          data={[
            { value: "restricted", label: t`Restricted` },
            { value: "danger", label: t`Danger` },
            { value: "prohibited", label: t`Prohibited` },
          ]}
        />
        <TextInput required name="label" pattern={String.raw`.*\S.*`} label={t`Label`} />
        <TextInput required type="number" min={0} name="lower" label={t`Minimum altitude (ft)`} />
        <TextInput required type="number" min={1} name="upper" label={t`Maximum altitude (ft)`} />
      </div>
      <NativeSelect
        label={t`Boundary`}
        value={polygon ? "polygon" : "circle"}
        onChange={(e) => setPolygon(e.currentTarget.value === "polygon")}
        data={[
          { value: "circle", label: t`Circle` },
          { value: "polygon", label: t`Polygon` },
        ]}
      />
      {polygon ? (
        <Textarea
          required
          name="points"
          minRows={4}
          label={t`WGS-84 coordinates`}
          description={t`Enter decimal latitude, longitude on each line. Repeat the first point to close the polygon.`}
          placeholder={"21, 115\n22, 115\n22, 116\n21, 115"}
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-3">
          <TextInput
            required
            type="number"
            step="any"
            min={-90}
            max={90}
            name="lat"
            label={t`Center latitude (WGS-84 °)`}
          />
          <TextInput
            required
            type="number"
            step="any"
            min={-180}
            max={180}
            name="lon"
            label={t`Center longitude (WGS-84 °)`}
          />
          <TextInput required type="number" step="any" min={0} name="radius" label={t`Radius (NM)`} />
        </div>
      )}
      <Textarea name="remarks" label={t`Remarks (optional)`} />
      {(error || submit.isError) && (
        <Alert color="red" title={t`Application failed`}>
          {error || submit.error?.detail}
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
    </form>
  );
};
