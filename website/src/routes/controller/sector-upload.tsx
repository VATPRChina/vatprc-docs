import { $api, usePermission } from "@/lib/client";
import { Trans, useLingui } from "@lingui/react/macro";
import { Alert, Button, FileInput, Paper, PasswordInput, TextInput } from "@mantine/core";
import { createFileRoute } from "@tanstack/react-router";
import { type FC, useState } from "react";

const MAX_ARCHIVE_BYTES = 64 * 1024 * 1024;

const SectorUploadForm: FC = () => {
  const { t } = useLingui();
  const [version, setVersion] = useState("");
  const [archive, setArchive] = useState<File | null>(null);
  const archiveTooLarge = archive !== null && archive.size > MAX_ARCHIVE_BYTES;
  const release = $api.useMutation("post", "/api/sectors/releases/{client}", { retry: false });
  const publishedVersion = release.data?.version;

  return (
    <>
      <Paper withBorder p="md">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!archive || archiveTooLarge || release.isPending) return;
            const form = event.currentTarget;
            const fields = new FormData(form);
            const textField = (name: string) => {
              const value = fields.get(name);
              return typeof value === "string" ? value : undefined;
            };
            const metadata = {
              version: version.trim(),
              minimum_version: textField("minimum_version")?.trim() || undefined,
              minimum_launcher_version: textField("minimum_launcher_version")?.trim() || undefined,
              test_key: textField("test_key") || undefined,
            };
            release.mutate(
              {
                params: { path: { client: "vatsys" } },
                body: { ...metadata, archive: archive.name },
                bodySerializer: (body) => {
                  const multipart = new FormData();
                  for (const [name, value] of Object.entries(body)) {
                    if (value != null) multipart.set(name, name === "archive" ? archive : value);
                  }
                  return multipart;
                },
              },
              {
                onSuccess: () => {
                  form.reset();
                  setArchive(null);
                  setVersion("");
                },
              },
            );
          }}
        >
          <fieldset disabled={release.isPending} className="flex flex-col gap-4">
            <TextInput
              label={t`Release version`}
              description={t`Use AIRAC.VERSION for stable releases or AIRAC.VERSION-beta for beta releases.`}
              placeholder="2612.1"
              required
              pattern="[1-9][0-9]{3}\.(0|[1-9][0-9]*)(-beta)?"
              value={version}
              onChange={(event) => setVersion(event.currentTarget.value)}
            />
            {version.endsWith("-beta") && (
              <PasswordInput
                name="test_key"
                label={t`Beta test key`}
                description={t`Use a strong key with letters, numbers, underscores, or hyphens.`}
                autoComplete="new-password"
                required
                maxLength={128}
                pattern={String.raw`[a-zA-Z0-9_\-]+`}
              />
            )}
            <TextInput name="minimum_version" label={t`Minimum sector version (optional)`} placeholder="2612.0" />
            <TextInput
              name="minimum_launcher_version"
              label={t`Minimum launcher version (optional)`}
              placeholder="1.2.0"
            />
            <FileInput
              label={t`Release ZIP`}
              description={t`Maximum file size is 64 MiB.`}
              accept=".zip,application/zip"
              value={archive}
              onChange={setArchive}
              error={archiveTooLarge ? t`Choose a ZIP that is 64 MiB or smaller.` : undefined}
              clearable
              withAsterisk
            />
            <Button
              type="submit"
              loading={release.isPending}
              disabled={!archive || archiveTooLarge}
              className="self-start"
            >
              <Trans>Upload Release</Trans>
            </Button>
          </fieldset>
        </form>
      </Paper>
      {release.isError && (
        <Alert color="red" title={t`Release upload failed`} role="alert">
          {release.error.detail || release.error.title}
        </Alert>
      )}
      {publishedVersion && (
        <Alert color="green" role="status">
          <Trans>Release {publishedVersion} was published.</Trans>
        </Alert>
      )}
    </>
  );
};

const RouteComponent: FC = () => {
  const canUpload = usePermission("software-engineer");
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-4 px-4">
      <h1 className="text-3xl font-bold">
        <Trans>Upload vatSys Release</Trans>
      </h1>
      {canUpload ? (
        <SectorUploadForm />
      ) : (
        <Alert color="red">
          <Trans>Software engineer access required.</Trans>
        </Alert>
      )}
    </main>
  );
};

export const Route = createFileRoute("/controller/sector-upload")({
  component: RouteComponent,
});
