import { RequireRole } from "@/components/require-role";
import { SectorUploadForm } from "@/components/sector-upload";
import { $api } from "@/lib/client";
import { Trans, useLingui } from "@lingui/react/macro";
import { Alert, Button, Loader, PasswordInput, Table } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { createFileRoute } from "@tanstack/react-router";
import { type FC, useState } from "react";
import { TbDownload, TbUpload } from "react-icons/tb";

const ReleaseList: FC<{ isController: boolean }> = ({ isController }) => {
  const { t } = useLingui();
  const [uploadOpened, upload] = useDisclosure();
  const [betaKey, setBetaKey] = useState("");
  const header = betaKey ? { "X-VATPRC-Test-Keys": betaKey } : undefined;
  const list = $api.useQuery(
    "get",
    "/api/sectors/releases/{client}",
    {
      params: { path: { client: "vatsys" }, header },
    },
    { gcTime: 0, retry: false },
  );
  const download = $api.useMutation("get", "/api/sectors/releases/{client}/{version}/download", {
    gcTime: 0,
    onSuccess: ({ url }) => window.location.assign(url),
  });

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold">
          <Trans>vatSys Releases</Trans>
        </h1>
        <RequireRole role="software-engineer">
          <Button leftSection={<TbUpload />} onClick={upload.open}>
            <Trans>Upload Release</Trans>
          </Button>
          {uploadOpened && (
            <SectorUploadForm
              onClose={upload.close}
              onPublished={(key) => {
                if (key && key !== betaKey) setBetaKey(key);
                else void list.refetch();
              }}
            />
          )}
        </RequireRole>
      </div>
      {isController && (
        <form
          key={betaKey}
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const key = new FormData(event.currentTarget).get("key");
            if (typeof key === "string") setBetaKey(key.trim());
          }}
        >
          <PasswordInput
            className="w-64 max-w-full"
            label={t`Beta test key`}
            name="key"
            autoComplete="off"
            defaultValue={betaKey}
            pattern={String.raw`[a-zA-Z0-9_\-]+`}
            maxLength={128}
          />
          <Button type="submit" variant="default">
            <Trans context="beta test key">Apply</Trans>
          </Button>
          {betaKey && (
            <Button variant="subtle" onClick={() => setBetaKey("")}>
              <Trans>Clear</Trans>
            </Button>
          )}
        </form>
      )}
      {list.isPending && <Loader aria-label={t`Loading`} />}
      {list.isError && (
        <Alert color="red" title={t`Failed to load releases`}>
          {list.error?.detail}
          <Button ml="sm" variant="subtle" onClick={() => void list.refetch()}>
            <Trans>Retry</Trans>
          </Button>
        </Alert>
      )}
      {download.isError && (
        <Alert color="red" title={t`Download failed`}>
          {download.error?.detail}
        </Alert>
      )}
      {list.isSuccess &&
        (list.data.releases.length === 0 ? (
          <p>
            <Trans>No releases available.</Trans>
          </p>
        ) : (
          <Table.ScrollContainer minWidth={660}>
            <Table verticalSpacing="sm" highlightOnHover>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>
                    <Trans>Release version</Trans>
                  </Table.Th>
                  <Table.Th>
                    <Trans>Size</Trans>
                  </Table.Th>
                  <Table.Th>
                    <Trans>Minimum sector version</Trans>
                  </Table.Th>
                  <Table.Th>
                    <Trans>Minimum launcher version</Trans>
                  </Table.Th>
                  {isController && (
                    <Table.Th>
                      <span className="sr-only">
                        <Trans>Download</Trans>
                      </span>
                    </Table.Th>
                  )}
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {list.data.releases
                  .toSorted((a, b) => b.version.localeCompare(a.version, "en", { numeric: true }))
                  .map(({ version, size, minimum_version, minimum_launcher_version }) => (
                    <Table.Tr key={version}>
                      <Table.Th scope="row">{version}</Table.Th>
                      <Table.Td>{(size / 1024 / 1024).toFixed(2)} MiB</Table.Td>
                      <Table.Td>{minimum_version ?? "—"}</Table.Td>
                      <Table.Td>{minimum_launcher_version ?? "—"}</Table.Td>
                      {isController && (
                        <Table.Td align="right">
                          <Button
                            size="xs"
                            variant="light"
                            leftSection={<TbDownload />}
                            aria-label={t`Download ${version}`}
                            loading={download.isPending && download.variables.params.path.version === version}
                            disabled={download.isPending}
                            onClick={() => download.mutate({ params: { path: { client: "vatsys", version }, header } })}
                          >
                            <Trans>Download</Trans>
                          </Button>
                        </Table.Td>
                      )}
                    </Table.Tr>
                  ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        ))}
    </>
  );
};

const RouteComponent: FC = () => {
  const session = $api.useQuery("get", "/api/session", {}, { retry: false });
  const user = session.data?.user;
  const isController = user?.roles.includes("controller") ?? false;
  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-5 px-4 py-4">
      {session.isPending ? (
        <Loader />
      ) : user && (isController || user.roles.includes("software-engineer")) ? (
        <ReleaseList key={user.id} isController={isController} />
      ) : (
        <Alert color="red">
          <Trans>Controller or software engineer access required.</Trans>
        </Alert>
      )}
    </main>
  );
};

export const Route = createFileRoute("/controller/sector-releases")({ component: RouteComponent });
