import { ControllerListTable } from "./controller-list";
import { renderComponent } from "@/test/render-component";
import { expect, test, vi } from "vitest";

const controllers = [
  {
    user_id: "1",
    user: { full_name: "Solo Student", cid: "1234567" },
    rating: "S2",
    is_visiting: false,
    is_absent: false,
    permissions: [
      { position_kind_id: "GND", state: "certified" },
      { position_kind_id: "TWR", state: "solo", solo_expires_at: "2026-12-31T00:00:00Z" },
    ],
  },
];

vi.mock("@/lib/client", () => ({ $api: { useQuery: () => ({ data: controllers, isLoading: false }) } }));
vi.mock("@/lib/utils", async () => ({ cn: (await import("clsx")).clsx }));
vi.mock("./atc-permission-modal", () => ({ AtcPermissionModalButton: () => null }));

test("shows the solo expiry date below the badge without hovering", async () => {
  const screen = await renderComponent(<ControllerListTable />);

  await expect.element(screen.getByText("Solo Student")).toBeVisible();
  await expect.element(screen.getByText("S", { exact: true })).toBeVisible();
  await expect.element(screen.getByText("12-31", { exact: true })).toBeVisible();
  expect(screen.container.querySelectorAll("td span.text-xs")).toHaveLength(1);
});
