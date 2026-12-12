import { expect, test, type Page } from "@playwright/test";

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL(/\/acme-commerce\/today/);
}

test.describe("Storefront Ops Interactive UI E2E", () => {
  test("Support RBAC restricts sidebar, redirects Finance to unauthorized, and logout clears session", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await signIn(page, "support@acmecommerce.com", "password123");

    // Verify Support role in sidebar and privileged navigation hidden
    const sidebar = page.locator("aside");
    await expect(sidebar).toContainText("support");
    await expect(sidebar).not.toContainText("owner admin");
    await expect(sidebar.getByRole("link", { name: "Finance" })).toHaveCount(0);
    await expect(sidebar.getByRole("link", { name: "Settings" })).toHaveCount(0);

    // Direct navigation to restricted Finance module redirects to /unauthorized
    await page.goto("/acme-commerce/finance");
    await page.waitForURL(/\/acme-commerce\/unauthorized/);
    await expect(page.getByText(/Permission Denied/i)).toBeVisible();

    // Log out from Topbar user menu
    await page.getByRole("button", { name: /Taylor Chen/i }).click();
    await page.getByRole("button", { name: /Log out/i }).click();
    await page.waitForURL(/\/login/);

    expect(pageErrors).toEqual([]);
  });

  test("Admin can inspect Orders/Inventory drawers and save Settings without 5xx or JS errors", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const serverErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("response", (res) => {
      if (res.status() >= 500) {
        serverErrors.push(`${res.status()} ${res.url()}`);
      }
    });

    await signIn(page, "admin@acmecommerce.com", "password123");

    const sidebar = page.locator("aside");
    await expect(sidebar).toContainText("owner admin");
    await expect(page.locator("header")).toContainText("Alex Mercer");

    // 1. Orders table & SlideOverDrawer
    await page.goto("/acme-commerce/orders");
    const firstOrderRow = page.locator("tbody tr").first();
    await expect(firstOrderRow).toBeVisible();
    await firstOrderRow.click();
    const orderDialog = page.getByRole("dialog");
    await expect(orderDialog).toBeVisible();
    await orderDialog.getByRole("button", { name: "Close drawer" }).click();
    await expect(orderDialog).toHaveCount(0);

    // 2. Inventory table & SlideOverDrawer
    await page.goto("/acme-commerce/inventory");
    const firstInvRow = page.locator("tbody tr").first();
    await expect(firstInvRow).toBeVisible();
    await firstInvRow.click();
    const invDialog = page.getByRole("dialog");
    await expect(invDialog).toBeVisible();
    await invDialog.getByRole("button", { name: "Close drawer" }).click();
    await expect(invDialog).toHaveCount(0);

    // 3. Settings save mutation
    await page.goto("/acme-commerce/settings");
    await page.getByRole("button", { name: /Save Changes/i }).click();
    await expect(page.getByText(/Organization settings saved permanently!/i)).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  });
});
