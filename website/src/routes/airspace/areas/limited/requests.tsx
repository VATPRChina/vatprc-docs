import { ApplicationForm } from "@/components/limited-airspace/application-form";
import { $api } from "@/lib/client";
import { msg } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { Alert, Badge, Button, Loader, Paper } from "@mantine/core";
import { createFileRoute } from "@tanstack/react-router";
import type { FC } from "react";

const Applications: FC<{ reviewer: boolean }> = ({ reviewer }) => {
  const { t } = useLingui();
  const list = $api.useQuery("get", "/api/airspace/areas/limited/applications", {}, { retry: false, gcTime: 0 });
  const review = $api.useMutation("put", "/api/airspace/areas/limited/applications/{id}/review", {
    onSettled: () => void list.refetch(),
  });
  const types = { restricted: t`Restricted`, danger: t`Danger`, prohibited: t`Prohibited` };
  if (list.isPending) return <Loader aria-label={t`Loading`} />;
  if (list.isError)
    return (
      <Alert color="red" title={t`Failed to load applications`}>
        {list.error?.detail}
        <Button variant="subtle" onClick={() => void list.refetch()}>
          <Trans>Retry</Trans>
        </Button>
      </Alert>
    );
  return (
    <>
      <h2 className="text-xl font-bold">
        {reviewer ? <Trans>All applications</Trans> : <Trans>My applications</Trans>}
      </h2>
      {review.isError && (
        <Alert color="red" title={t`Review failed`}>
          {review.error?.detail}
        </Alert>
      )}
      {!list.data.length && (
        <p>
          <Trans>No applications yet</Trans>
        </p>
      )}
      {list.data.map(({ id, approved, applicant, request }) => {
        const { boundary, kind, start, end, label, lower_ft, upper_ft, remarks } = request;
        const decide = (approved: boolean) => review.mutate({ params: { path: { id } }, body: { approved } });
        return (
          <Paper key={id} withBorder p="md" className="flex flex-col gap-2 wrap-anywhere">
            <div className="flex flex-wrap items-center gap-3">
              <h3 className="font-bold">{label}</h3>
              {approved == null ? (
                <Badge color="yellow">
                  <Trans>Pending</Trans>
                </Badge>
              ) : approved ? (
                <Badge color="green">
                  <Trans>Approved</Trans>
                </Badge>
              ) : (
                <Badge color="red">
                  <Trans>Rejected</Trans>
                </Badge>
              )}
            </div>
            <p>
              {types[kind]} · {lower_ft}–{upper_ft} ft · CID {applicant.cid}
            </p>
            <p>
              {start.slice(0, 16).replace("T", " ")} – {end.slice(0, 16).replace("T", " ")} UTC
            </p>
            <p>
              {boundary.kind === "circle" ? (
                <>
                  {t`Circle`} · {boundary.center.lat}, {boundary.center.lon} · {boundary.radius_nm} NM
                </>
              ) : (
                <>
                  {t`Polygon`} · {boundary.points.map(({ lat, lon }) => `${lat}, ${lon}`).join(" → ")}
                </>
              )}
            </p>
            {remarks && <p className="whitespace-pre-wrap">{remarks}</p>}
            {reviewer && approved == null && (
              <div className="flex gap-2">
                <Button disabled={review.isPending} onClick={() => decide(true)}>
                  <Trans>Approve</Trans>
                </Button>
                <Button disabled={review.isPending} variant="outline" color="red" onClick={() => decide(false)}>
                  <Trans>Reject</Trans>
                </Button>
              </div>
            )}
          </Paper>
        );
      })}
    </>
  );
};

const RouteComponent: FC = () => {
  const session = $api.useQuery("get", "/api/session", {}, { retry: false });
  const roles = session.data?.user?.roles ?? [];
  const applicant = roles.includes("airspace-applicant");
  const reviewer = roles.includes("operation-director");
  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-5 px-4 py-6">
      <h1 className="text-3xl font-bold">
        <Trans>Limited Airspace Applications</Trans>
      </h1>
      {session.isPending ? (
        <Loader />
      ) : applicant || reviewer ? (
        <>
          {applicant && <ApplicationForm />}
          <Applications key={session.data?.user?.id} reviewer={reviewer} />
        </>
      ) : (
        <Alert color="red">
          <Trans>You do not have access to limited airspace applications.</Trans>
        </Alert>
      )}
    </main>
  );
};

export const Route = createFileRoute("/airspace/areas/limited/requests")({
  component: RouteComponent,
  head: (ctx) => ({ meta: [{ title: ctx.match.context.i18n._(msg`Limited Airspace Applications`) }] }),
});
