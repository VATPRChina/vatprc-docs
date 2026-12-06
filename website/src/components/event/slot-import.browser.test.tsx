import { ImportSlot } from "./slot-import";
import { renderComponent } from "@/test/render-component";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";

const { post } = vi.hoisted(() => ({
  post: vi.fn<(path: string, options: { body: { airspace_id?: string } }) => Promise<unknown>>(),
}));

vi.mock("@/lib/client", () => ({
  useUser: () => ({ roles: ["event-coordinator"] }),
}));

vi.mock("@/lib/client/client", () => ({
  client: { POST: post },
  $api: { queryOptions: () => ({ queryKey: ["event-slots"] }) },
}));

test("creates one airspace for slots on the same route", async () => {
  post.mockResolvedValueOnce({ data: { name: "ZBAA - ZSPD", id: "airspace-id" } }).mockResolvedValue({ data: {} });
  await renderComponent(
    <QueryClientProvider client={new QueryClient()}>
      <ImportSlot eventId="event-id" />
    </QueryClientProvider>,
  );

  await page.getByRole("button", { name: "Import Slots" }).click();
  const dropTarget = page.getByText("Drag CSV here or click to select files").element();
  const dataTransfer = new DataTransfer();
  dataTransfer.items.add(
    new File(["ZBAA,2026-12-03 12:00,ZSPD,,CCA101\nZBAA,2026-12-03 12:15,ZSPD,,CCA102"], "slots.csv", {
      type: "text/csv",
    }),
  );
  dropTarget.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer }));
  await page.getByRole("button", { name: "Create Slots" }).click();
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();

  expect(post.mock.calls.map(([path]) => path)).toEqual([
    "/api/events/{event_id}/airspaces",
    "/api/events/{event_id}/slots",
    "/api/events/{event_id}/slots",
  ]);
  expect(post.mock.calls.slice(1).map(([, options]) => options.body.airspace_id)).toEqual([
    "airspace-id",
    "airspace-id",
  ]);
});
