import { AssumeRoleModal } from "./assume-role-modal";
import { ExperimentalFeatures } from "./experimental-features";
import { RequireRole } from "@/components/require-role";
import { SectorUploadForm } from "@/components/sector-upload";
import { $api, assumedRolesAtom, logout, redirectToLogin } from "@/lib/client";
import { Trans } from "@lingui/react/macro";
import { Button, Indicator, Menu } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useAtomValue } from "jotai";
import type { FC } from "react";

export const UserInfo: FC = () => {
  const { data, error } = $api.useQuery("get", "/api/session", {}, { retry: false });
  const client = useQueryClient();
  const assumedRoles = useAtomValue(assumedRolesAtom);
  const [assumeRoleOpened, { open: openAssumeRole, close: closeAssumeRole }] = useDisclosure(false);
  const [uploadOpened, upload] = useDisclosure();

  const onLogout = () => {
    (async () => {
      await logout();
      await client.resetQueries();
    })().catch(console.error);
  };

  if (data?.user) {
    return (
      <>
        <Menu shadow="md" width={200}>
          <Menu.Target>
            <Button variant="subtle" color="gray">
              {data.user.full_name}
            </Button>
          </Menu.Target>

          <Menu.Dropdown className="flex flex-col gap-1">
            <Menu.Item renderRoot={(props) => <Link to="/users/me" {...props} />}>
              <Trans>User Info</Trans>
            </Menu.Item>
            <RequireRole role="software-engineer">
              {!data.user.roles.includes("controller") && (
                <Menu.Item onClick={upload.open}>
                  <Trans>Upload vatSys Release</Trans>
                </Menu.Item>
              )}
              <Indicator color="green" disabled={assumedRoles.length === 0} offset={14} position="middle-end" size={8}>
                <Menu.Item onClick={openAssumeRole}>
                  <Trans>Assume Role</Trans>
                </Menu.Item>
              </Indicator>
            </RequireRole>
            <ExperimentalFeatures />
            <Menu.Item onClick={onLogout}>
              <Trans>Logout</Trans>
            </Menu.Item>
          </Menu.Dropdown>
        </Menu>
        <RequireRole role="software-engineer">
          {uploadOpened && <SectorUploadForm onClose={upload.close} />}
          <AssumeRoleModal
            opened={assumeRoleOpened}
            onClose={closeAssumeRole}
            onSaved={() => void client.invalidateQueries()}
          />
        </RequireRole>
      </>
    );
  }

  if (!data && !error) {
    return (
      <Button variant="subtle">
        <Trans>Loading</Trans>
      </Button>
    );
  }

  return (
    <Button variant="subtle" onClick={redirectToLogin}>
      <Trans>Login</Trans>
    </Button>
  );
};
