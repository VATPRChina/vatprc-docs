import { $api } from "@/lib/client";
import { Trans, useLingui } from "@lingui/react/macro";
import { Alert, Button, Modal, Select } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { useQueryClient } from "@tanstack/react-query";
import { FC, useState } from "react";
import { TbBrandDiscord } from "react-icons/tb";

export const EventDiscordPublish: FC<{ eventId: string }> = ({ eventId }) => {
  const { t } = useLingui();
  const [opened, { open, close }] = useDisclosure(false);
  const [channelId, setChannelId] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const params = { path: { id: eventId } };
  const {
    data: channels,
    error: channelsError,
    isFetching,
  } = $api.useQuery("get", "/api/events/discord/channels", {}, { enabled: opened, retry: false });
  const publish = $api.useMutation("post", "/api/events/{id}/discord", {
    onSuccess: (event) => {
      close();
      queryClient.setQueryData($api.queryOptions("get", "/api/events/{id}", { params }).queryKey, event);
    },
    onError: (error) => {
      if (error.type === "urn:vatprc-uniapi-error:discord-post-exists") {
        void queryClient.invalidateQueries($api.queryOptions("get", "/api/events/{id}", { params }));
      }
    },
  });
  const error = channelsError ?? publish.error;
  const canPublish = channels?.some((channel) => channel.id === channelId) && !channelsError;
  const openPublish = () => {
    setChannelId(null);
    publish.reset();
    open();
  };

  return (
    <>
      <Button size="compact-sm" variant="subtle" leftSection={<TbBrandDiscord />} onClick={openPublish}>
        <Trans>Publish to Discord</Trans>
      </Button>
      <Modal opened={opened} onClose={close} title={t`Publish to Discord`}>
        <div className="flex flex-col gap-3">
          {error && (
            <Alert color="red" title={error.title}>
              {error.detail}
            </Alert>
          )}
          <Select
            label={t`Discord channel`}
            placeholder={isFetching ? t`Loading Discord channels…` : t`Select a channel`}
            data={channels?.map(({ id, name }) => ({ value: id, label: `#${name}` })) ?? []}
            value={channelId}
            onChange={setChannelId}
            disabled={isFetching || !!channelsError || publish.isPending}
            searchable
            nothingFoundMessage={t`No Discord channels available`}
          />
          <Button
            disabled={!canPublish || isFetching}
            loading={publish.isPending}
            onClick={() => {
              if (channelId) publish.mutate({ params, body: { channel_id: channelId } });
            }}
          >
            <Trans>Publish</Trans>
          </Button>
        </div>
      </Modal>
    </>
  );
};
