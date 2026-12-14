import { $api } from "@/lib/client";
import { promiseWithLog } from "@/lib/utils";
import { Trans, useLingui } from "@lingui/react/macro";
import { Alert, Button, FileInput, Modal, PasswordInput, TextInput } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { useForm } from "@tanstack/react-form";
import type { FC } from "react";

const MAX_ARCHIVE_BYTES = 64 * 1024 * 1024;

export const SectorUploadForm: FC<{
  onClose: () => void;
  onPublished?: (betaKey?: string) => void;
}> = ({ onClose, onPublished }) => {
  const { t } = useLingui();
  const release = $api.useMutation("post", "/api/sectors/releases/{client}", { retry: false, gcTime: 0 });
  const form = useForm({
    defaultValues: {
      version: "",
      minimum_version: "",
      minimum_launcher_version: "",
      test_key: "",
      archive: null as File | null,
    },
    onSubmit: ({ value }) => {
      const { archive, version } = value;
      if (release.isPending || !archive || archive.size > MAX_ARCHIVE_BYTES) return;
      const betaKey = version.endsWith("-beta") ? value.test_key : undefined;
      release.mutate(
        {
          params: { path: { client: "vatsys" } },
          body: {
            version,
            minimum_version: value.minimum_version.trim() || undefined,
            minimum_launcher_version: value.minimum_launcher_version.trim() || undefined,
            test_key: betaKey,
            archive: archive.name,
          },
          bodySerializer: (body) => {
            const multipart = new FormData();
            for (const [name, field] of Object.entries(body)) {
              if (field != null) multipart.set(name, name === "archive" ? archive : field);
            }
            return multipart;
          },
        },
        {
          onSuccess: ({ version: publishedVersion }) => {
            notifications.show({ color: "green", message: t`Release ${publishedVersion} was published.` });
            onClose();
            onPublished?.(betaKey);
          },
        },
      );
    },
  });
  return (
    <Modal
      opened
      onClose={() => {
        if (!release.isPending) onClose();
      }}
      title={t`Upload vatSys Release`}
      withCloseButton={!release.isPending}
      size="lg"
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          promiseWithLog(form.handleSubmit());
        }}
      >
        <fieldset disabled={release.isPending} className="flex flex-col gap-4">
          <form.Field name="version">
            {(field) => (
              <TextInput
                label={t`Release version`}
                description={t`Use AIRAC.VERSION for stable releases or AIRAC.VERSION-beta for beta releases.`}
                placeholder="2612.1"
                required
                pattern="[1-9][0-9]{3}\.(0|[1-9][0-9]*)(-beta)?"
                value={field.state.value}
                onChange={(event) => field.handleChange(event.currentTarget.value)}
              />
            )}
          </form.Field>
          <form.Subscribe selector={(state) => state.values.version.endsWith("-beta")}>
            {(beta) =>
              beta && (
                <form.Field name="test_key">
                  {(field) => (
                    <PasswordInput
                      label={t`Beta test key`}
                      description={t`Use a strong key with letters, numbers, underscores, or hyphens.`}
                      autoComplete="new-password"
                      required
                      maxLength={128}
                      pattern={String.raw`[a-zA-Z0-9_\-]+`}
                      value={field.state.value}
                      onChange={(event) => field.handleChange(event.currentTarget.value)}
                    />
                  )}
                </form.Field>
              )
            }
          </form.Subscribe>
          <div className="grid gap-3 sm:grid-cols-2">
            <form.Field name="minimum_version">
              {(field) => (
                <TextInput
                  label={t`Minimum sector version (optional)`}
                  placeholder="2612.0"
                  value={field.state.value}
                  onChange={(event) => field.handleChange(event.currentTarget.value)}
                />
              )}
            </form.Field>
            <form.Field name="minimum_launcher_version">
              {(field) => (
                <TextInput
                  label={t`Minimum launcher version (optional)`}
                  placeholder="1.2.0"
                  value={field.state.value}
                  onChange={(event) => field.handleChange(event.currentTarget.value)}
                />
              )}
            </form.Field>
          </div>
          <form.Field name="archive">
            {(field) => (
              <FileInput
                label={t`Release ZIP`}
                description={t`Maximum file size is 64 MiB.`}
                accept=".zip,application/zip"
                value={field.state.value}
                onChange={field.handleChange}
                error={
                  field.state.value && field.state.value.size > MAX_ARCHIVE_BYTES
                    ? t`Choose a ZIP that is 64 MiB or smaller.`
                    : undefined
                }
                clearable
                withAsterisk
              />
            )}
          </form.Field>
          {release.isError && (
            <Alert color="red" title={t`Release upload failed`} role="alert">
              {release.error.detail || release.error.title}
            </Alert>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="default" onClick={onClose}>
              <Trans>Cancel</Trans>
            </Button>
            <form.Subscribe selector={(state) => state.values.archive}>
              {(archive) => (
                <Button
                  type="submit"
                  loading={release.isPending}
                  disabled={!archive || archive.size > MAX_ARCHIVE_BYTES}
                >
                  <Trans>Upload Release</Trans>
                </Button>
              )}
            </form.Subscribe>
          </div>
        </fieldset>
      </form>
    </Modal>
  );
};
