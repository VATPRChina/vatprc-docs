import { expect, test, type Page } from "playwright/test";

const path = "/en/airspace/areas/limited/requests";
const endpoint = "**/uniapi/api/airspace/areas/limited/applications";
const request = {
  label: "Practice area",
  kind: "danger",
  start: "2099-10-31T10:00:00.000Z",
  end: "2099-10-31T12:59:00.000Z",
  lower_ft: 0,
  upper_ft: 10000,
  remarks: null,
  boundary: {
    kind: "polygon",
    points: [
      { lat: 21, lon: 115 },
      { lat: 22, lon: 115 },
      { lat: 22, lon: 116 },
      { lat: 21, lon: 115 },
    ],
  },
};
const application = {
  id: "a",
  applicant: {
    id: "applicant",
    cid: "123456",
    full_name: "",
    roles: ["airspace-applicant"],
    direct_roles: ["airspace-applicant"],
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  },
  request,
  approved: null,
};

const session = async (page: Page, roles: string[]) => {
  await page.route("**/uniapi/**", (route) => route.fulfill({ status: 404 }));
  await page.route("**/uniapi/api/session", (route) =>
    route.fulfill({ json: { user: { id: "test", full_name: "Test User", roles } } }),
  );
};

test("applicant navigates to the form and closes a polygon before submission", async ({ page }) => {
  await session(page, ["airspace-applicant"]);
  let submitted = false;
  await page.route(endpoint, (route) => {
    if (route.request().method() === "POST") {
      expect(route.request().postDataJSON()).toEqual(request);
      submitted = true;
      return route.fulfill({ status: 204 });
    }
    return route.fulfill({ json: submitted ? [application] : [] });
  });
  await page.route("**/uniapi/api/events", (route) => route.fulfill({ json: [] }));
  await page.goto("/en/events");
  await expect(page.getByRole("button", { name: "Test User" })).toBeVisible();
  await page.getByRole("button", { name: "Airspace", exact: true }).hover();
  await page.getByText("Limited Airspace Applications", { exact: true }).click();
  await expect(page).toHaveURL(new RegExp(path + "$"));
  await expect(page.getByText("No applications yet")).toBeVisible();
  await page.getByLabel("Start (UTC)").fill("2099-10-31T10:00");
  await page.getByLabel("End (UTC)").fill("2099-10-31T12:59");
  await page.getByLabel("Limited airspace type").selectOption("danger");
  await page.getByLabel("Label").fill(request.label);
  await page.getByLabel("Minimum altitude").fill("0");
  await page.getByLabel("Maximum altitude").fill("10000");
  await page.getByLabel("Boundary").selectOption("polygon");
  const points = page.getByLabel("WGS-84 coordinates");
  await points.fill("21,115\n22,115\n22,116");
  await page.getByRole("button", { name: "Submit application" }).click();
  await expect(page.getByText(/Enter at least four/)).toBeVisible();
  await points.fill("21,115\n22,115\n22,116\n21,115");
  await page.getByRole("button", { name: "Submit application" }).click();
  await expect(page.getByText("Pending", { exact: true })).toBeVisible();
  await expect(page.getByText("My applications")).toBeVisible();
  await expect(page.getByRole("button", { name: "Approve", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Reject" })).toHaveCount(0);
});

test("applicant corrects circle, time, and altitude errors before submission", async ({ page }) => {
  await session(page, ["airspace-applicant"]);
  let submissions = 0;
  await page.route(endpoint, (route) => {
    if (route.request().method() === "POST") {
      submissions++;
      expect(route.request().postDataJSON()).toEqual({
        ...request,
        kind: "restricted",
        boundary: { kind: "circle", center: { lat: 21.5, lon: 115 }, radius_nm: 10.8 },
      });
      return route.fulfill({ status: 204 });
    }
    return route.fulfill({ json: [] });
  });
  await page.goto(path);
  await page.getByLabel("Start (UTC)").fill("2099-10-31T10:00");
  await page.getByLabel("End (UTC)").fill("2099-10-31T09:00");
  await page.getByLabel("Label").fill(request.label);
  await page.getByLabel("Minimum altitude").fill("10000");
  await page.getByLabel("Maximum altitude").fill("10000");
  await page.getByLabel("Center latitude").fill("21.5");
  await page.getByLabel("Center longitude").fill("115");
  await page.getByLabel("Radius (NM)").fill("0");
  const submit = page.getByRole("button", { name: "Submit application" });
  await submit.click();
  await expect(page.getByText(/End time must be after/)).toBeVisible();
  await expect(page.getByText(/Maximum altitude must exceed/)).toBeVisible();
  await expect(page.getByText("Radius must be positive.")).toBeVisible();
  expect(submissions).toBe(0);
  await page.getByLabel("End (UTC)").fill("2099-10-31T12:59");
  await page.getByLabel("Minimum altitude").fill("0");
  await page.getByLabel("Radius (NM)").fill("10.8");
  await submit.click();
  await expect(page.getByText("Application submitted")).toBeVisible();
  await expect(page.getByLabel("Center latitude")).toHaveValue("");
  expect(submissions).toBe(1);
});

test("director approves a request", async ({ page }) => {
  await session(page, ["operation-director"]);
  let approved: boolean | null = null;
  await page.route(endpoint, (route) => route.fulfill({ json: [{ ...application, approved }] }));
  await page.route(endpoint + "/a/review", (route) => {
    approved = route.request().postDataJSON().approved;
    return route.fulfill({ status: 204 });
  });
  await page.goto(path);
  await expect(page.getByText("All applications")).toBeVisible();
  await expect(page.getByRole("button", { name: "Submit application" })).toHaveCount(0);
  await page.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(page.getByText("Approved", { exact: true })).toBeVisible();
});

test("members with both roles can submit and review", async ({ page }) => {
  await session(page, ["airspace-applicant", "operation-director"]);
  await page.route(endpoint, (route) => route.fulfill({ json: [application] }));
  await page.goto(path);
  await expect(page.getByRole("button", { name: "Submit application" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Approve", exact: true })).toBeVisible();
});

test("unprivileged members cannot access the form directly", async ({ page }) => {
  await session(page, []);
  await page.goto(path);
  await expect(page.getByText(/You do not have access/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Submit application" })).toHaveCount(0);
});
