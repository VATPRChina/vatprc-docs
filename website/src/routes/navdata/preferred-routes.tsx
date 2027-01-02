import { CRUISE_LEVELS } from "@/components/preferred-route-create";
import { $api, redirectToLogin } from "@/lib/client";
import { Trans, useLingui } from "@lingui/react/macro";
import { Alert, Button, Loader, Paper, TextInput } from "@mantine/core";
import { createFileRoute } from "@tanstack/react-router";
import type { ChangeEventHandler, FC } from "react";

const normalizeIcao: ChangeEventHandler<HTMLInputElement> = ({ currentTarget: input }) => {
  const { value, selectionStart } = input;
  const caret = value.slice(0, selectionStart ?? value.length).replace(/[^A-Za-z]/g, "").length;
  input.value = value
    .replace(/[^A-Za-z]/g, "")
    .toUpperCase()
    .slice(0, 4);
  input.setSelectionRange(caret, caret);
};

const RouteComponent: FC = () => {
  const { t, i18n } = useLingui();
  const session = $api.useQuery("get", "/api/session", {}, { retry: false });
  const { mutate, data, error, isPending } = $api.useMutation("get", "/api/navdata/preferred-routes");
  const user = session.data?.user;

  if (session.isLoading) return <Loader />;
  if (!user)
    return (
      <section aria-labelledby="login-heading" className="container mx-auto flex max-w-3xl flex-col items-start gap-4">
        <h1 id="login-heading" className="text-2xl font-semibold">
          <Trans>Preferred Routes</Trans>
        </h1>
        <p>
          <Trans>Log in with your VATSIM account to search preferred routes.</Trans>
        </p>
        <Button onClick={redirectToLogin}>
          <Trans>Login</Trans>
        </Button>
      </section>
    );

  return (
    <div className="container mx-auto flex max-w-3xl flex-col gap-4">
      <h1 className="text-2xl font-semibold">
        <Trans>Preferred Routes</Trans>
      </h1>
      {!user.roles.includes("volunteer") && (
        <p>
          <Trans>
            You can search two airport pairs in any 24 hours. Repeat searches are allowed. Both directions count as one
            pair. Searches with no results still count.
          </Trans>
        </p>
      )}
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const departure = form.get("departure");
          const arrival = form.get("arrival");
          if (typeof departure !== "string" || typeof arrival !== "string") return;
          mutate({ params: { query: { departure, arrival } } });
        }}
      >
        <TextInput
          name="departure"
          label={t`Departure ICAO`}
          placeholder="ZBAA"
          required
          pattern="[A-Z]{4}"
          onChange={normalizeIcao}
        />
        <TextInput
          name="arrival"
          label={t`Arrival ICAO`}
          placeholder="ZSPD"
          required
          pattern="[A-Z]{4}"
          onChange={normalizeIcao}
        />
        <Button type="submit" loading={isPending}>
          <Trans>Search</Trans>
        </Button>
      </form>
      {error && (
        <Alert color="red">
          {error.status === 429 ? (
            <Trans>You have reached the two-pair limit. Try a pair you searched in the last 24 hours.</Trans>
          ) : (
            error.detail || <Trans>Route search failed.</Trans>
          )}
        </Alert>
      )}
      {data?.length === 0 && (
        <p>
          <Trans>No preferred routes found.</Trans>
        </p>
      )}
      {data?.map((route, index) => (
        <Paper key={index} withBorder p="md" className="flex flex-col gap-2">
          <h2 className="font-semibold">
            {route.departure} → {route.arrival}
          </h2>
          <p className="font-mono break-words">{route.raw_route}</p>
          <p>{i18n._(CRUISE_LEVELS[route.cruising_level_restriction])}</p>
          {route.minimal_altitude > 0 && (
            <p>
              <Trans>Minimum altitude (ft)</Trans> · {route.minimal_altitude}
            </p>
          )}
          {route.allowed_altitudes.length > 0 && (
            <p>
              <Trans>Allowed altitudes (ft)</Trans> · {route.allowed_altitudes.join(", ")}
            </p>
          )}
          {route.remarks && <p>{route.remarks}</p>}
        </Paper>
      ))}
    </div>
  );
};

export const Route = createFileRoute("/navdata/preferred-routes")({
  component: RouteComponent,
});
