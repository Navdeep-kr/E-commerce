import { after, describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PersistenceEngine } from "../src/persistence.ts";

describe("Launch Hardening & Closed-Loop Persistence (Step 8)", () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "storefront-db-test-"));
  const db = new PersistenceEngine(path.join(tempDir, "test-storefront-db.json"));
  const uniqueSuffix = Date.now().toString(36);

  after(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it("enforces persisted API key verification and revocation", () => {
    const org = db.createOrganization({ name: `ApiKey Store ${uniqueSuffix}` });

    // Unknown/arbitrary Bearer key must be rejected
    assert.equal(db.authenticateApiKey("sf_live_fake_arbitrary_key_999"), null);

    const { rawKey, record } = db.createApiKey(org.id, {
      name: "ERP Sync Key",
      environment: "live",
      scopes: ["orders:read", "inventory:write"],
    });

    const authed = db.authenticateApiKey(rawKey);
    assert.ok(authed);
    assert.equal(authed.organization_id, org.id);
    assert.equal(authed.id, record.id);

    // Revoke key -> subsequent authentication fails
    assert.equal(db.revokeApiKey(org.id, record.id), true);
    assert.equal(db.authenticateApiKey(rawKey), null);
  });

  it("supports single-use password reset tokens and updates credentials", () => {
    const org = db.createOrganization({ name: `Reset Auth Org ${uniqueSuffix}` });
    const email = `owner-${uniqueSuffix}@example.com`;
    db.createUser({
      email,
      fullName: "Test Owner",
      password: "OldPassword123!",
      role: "owner_admin",
      organizationId: org.id,
      organizationSlug: org.slug,
      organizationName: org.name,
    });

    const reset = db.createPasswordResetToken(email);
    assert.ok(reset);

    const result = db.resetPasswordWithToken(reset.rawToken, "NewStrongPass999!");
    assert.equal(result.success, true);

    // Old password rejected, new password accepted
    assert.equal(db.authenticate(email, "OldPassword123!"), null);
    assert.ok(db.authenticate(email, "NewStrongPass999!"));

    // Token cannot be replayed
    const replay = db.resetPasswordWithToken(reset.rawToken, "AnotherPass123!");
    assert.equal(replay.success, false);
  });

  it("persists team invitations and provisions accepted staff members", () => {
    const org = db.createOrganization({ name: `Invite Org ${uniqueSuffix}` });
    const inviteEmail = `packer-${uniqueSuffix}@example.com`;

    const { invitation, rawToken } = db.createInvitation({
      organizationId: org.id,
      email: inviteEmail,
      role: "fulfillment",
      invitedByEmail: `admin-${uniqueSuffix}@example.com`,
    });

    assert.equal(invitation.status, "pending");
    const lookup = db.getInvitationByToken(rawToken);
    assert.ok(lookup);
    assert.equal(lookup.email, inviteEmail);

    const accepted = db.acceptInvitation(rawToken, "Sam Packer", "PackerPass123!");
    assert.equal(accepted.user.role, "fulfillment");
    assert.equal(accepted.user.organization_id, org.id);
    assert.equal(db.getInvitationByToken(rawToken), null); // Token consumed
  });

  it("executes closed-loop bundle math, shipment deduction, ledger entries, and public tracking", () => {
    const org = db.createOrganization({ name: `ClosedLoop Store ${uniqueSuffix}` });

    // Brand-new workspace starts clean with 0 orders & 0 products
    assert.equal(db.getOrders(org.id).length, 0);
    assert.equal(db.getProducts(org.id).length, 0);

    db.createProduct(org.id, {
      title: "Test Hoodie",
      sku: `HOODIE-${uniqueSuffix}`,
      price_minor: 8000,
      cost_minor: 2500,
      on_hand: 20,
      committed: 0,
      available: 20,
    });

    db.createProduct(org.id, {
      title: "Test Cap",
      sku: `CAP-${uniqueSuffix}`,
      price_minor: 3000,
      cost_minor: 800,
      on_hand: 10,
      committed: 0,
      available: 10,
    });

    // Bundle uses 1 Hoodie + 2 Caps -> max capacity = min(20/1, 10/2) = 5
    const hoodieSku = `HOODIE-${uniqueSuffix}`.toUpperCase();
    const capSku = `CAP-${uniqueSuffix}`.toUpperCase();
    const bundleSku = `KIT-${uniqueSuffix}`.toUpperCase();
    db.createBundle(org.id, {
      bundleSku,
      title: "Starter Kit",
      priceMinor: 12000,
      components: [
        { sku: hoodieSku, qtyPerBundle: 1 },
        { sku: capSku, qtyPerBundle: 2 },
      ],
    });

    const bundles = db.getBundles(org.id);
    assert.equal(bundles.length, 1);
    assert.equal(bundles[0].availableBundles, 5);

    // Place order for 1 bundle -> reserves 1 Hoodie & 2 Caps
    const order = db.createOrder(org.id, {
      order_number: `ORD-${uniqueSuffix}`,
      status: "paid",
      total_minor: 12000,
      subtotal_minor: 12000,
      shipping_address: { city: "Austin", country: "US" },
    });

    db.commitOrderInventoryAndLedger(org.id, order, [
      {
        id: "l-1",
        sku: bundleSku,
        title: "Starter Kit",
        quantity: 1,
        fulfilledQuantity: 0,
        returnedQuantity: 0,
        unitPriceMinor: 12000,
        totalPriceMinor: 12000,
      },
    ]);

    const invAfterCommit = db.getInventory(org.id);
    const hoodieAfterCommit = invAfterCommit.find((i) => i.sku === hoodieSku);
    const capAfterCommit = invAfterCommit.find((i) => i.sku === capSku);
    assert.equal(hoodieAfterCommit?.committed, 1);
    assert.equal(hoodieAfterCommit?.available, 19);
    assert.equal(capAfterCommit?.committed, 2);
    assert.equal(capAfterCommit?.available, 8);

    // Complete shipment -> deducts on_hand, clears committed, writes shipping & COGS ledger, unlocks public tracking
    const shipped = db.completeOrderShipment(org.id, order.id, {
      id: "shp-test",
      carrier: "USPS",
      service: "Priority Mail",
      trackingNumber: "940011189956000001",
      labelUrl: "https://example.com/label.pdf",
      costMinor: 750,
    });

    assert.ok(shipped);
    assert.equal(shipped.order.status, "shipped");

    const capAfterShip = db.getInventory(org.id).find((i) => i.sku === capSku);
    assert.equal(capAfterShip?.on_hand, 8);
    assert.equal(capAfterShip?.committed, 0);
    assert.equal(capAfterShip?.available, 8);

    const ledger = db.getLedgerTransactions(org.id);
    assert.ok(ledger.some((t) => t.category === "revenue"));
    assert.ok(ledger.some((t) => t.category === "shipping"));
    assert.ok(ledger.some((t) => t.category === "cogs"));

    const publicTrack = db.getPublicOrderTracking(org.slug, order.order_number);
    assert.ok(publicTrack);
    assert.equal(publicTrack.trackingNumber, "940011189956000001");
  });

  it("persists multi-marketplace stores, marketing channels, attribution sync, and async flush cleanly", async () => {
    const org = db.createOrganization({ name: `Channels DB Org ${uniqueSuffix}` });

    const store = db.createStore({
      organizationId: org.id,
      platform: "amazon",
      name: "Acme Amazon IN",
      sellerId: `AMZ-${uniqueSuffix}`,
      marketplaceRegion: "Amazon.in (India)",
    });
    const syncedStore = db.recordStoreSync(org.id, store.id, 3);
    assert.equal(syncedStore?.orders_synced_count, 3);

    const ch = db.connectMarketingChannel(org.id, {
      platform: "whatsapp_business",
      name: "Acme WhatsApp CRM",
      accountId: `WABA-${uniqueSuffix}`,
      trackingMode: "Meta Cloud API",
      utmSource: "whatsapp",
      utmMedium: "crm_broadcast",
    });
    assert.equal(db.getMarketingChannels(org.id).length, 1);

    const syncRes = db.recordMarketingChannelSync(org.id, ch.id, {
      adSpendMinor: 50000,
      attributedRevenueMinor: 250000,
      newCustomersCount: 18,
      campaignName: "WhatsApp Cart Recovery",
      channelLabel: "WhatsApp Business API (CRM)",
    });
    assert.ok(syncRes);
    assert.equal(syncRes.channel.ad_spend_synced_minor, 50000);
    assert.equal(db.getCampaigns(org.id).length, 1);

    await db.flushAsync();

    assert.equal(db.disconnectMarketingChannel(org.id, ch.id), true);
    assert.equal(db.getMarketingChannels(org.id).length, 0);
  });

  it("broadcasts buffered stock updates across channels on orders, adjustments, and outage recovery", () => {
    const org = db.createOrganization({ name: `StockSync Org ${uniqueSuffix}` });
    const sku = `KURTA-${uniqueSuffix}`.toUpperCase();

    db.createProduct(org.id, {
      title: "Cotton Kurta",
      sku,
      price_minor: 149900,
      cost_minor: 50000,
      on_hand: 20,
      committed: 0,
      available: 20,
    });

    const amz = db.createStore({
      organizationId: org.id,
      platform: "amazon",
      name: "Amazon IN Store",
      sellerId: `AMZ-${uniqueSuffix}`,
    });
    const fk = db.createStore({
      organizationId: org.id,
      platform: "flipkart",
      name: "Flipkart Hub",
      sellerId: `FK-${uniqueSuffix}`,
    });
    db.updateStoreSyncSettings(org.id, fk.id, { stockSyncEnabled: true, safetyBuffer: 2 });

    // Order placed on Amazon -> commits 3 units (avail 20 -> 17), broadcasts 17 to Amazon and 15 (17 - 2) to Flipkart
    const order = db.createOrder(org.id, {
      order_number: `AMZ-${uniqueSuffix}`,
      total_minor: 449700,
      subtotal_minor: 449700,
      status: "paid",
      payment_status: "paid",
      fulfillment_status: "unfulfilled",
    });
    db.commitOrderInventoryAndLedger(
      org.id,
      order,
      [
        {
          id: "l1",
          sku,
          title: "Cotton Kurta",
          quantity: 3,
          fulfilledQuantity: 0,
          returnedQuantity: 0,
          unitPriceMinor: 149900,
          totalPriceMinor: 449700,
        },
      ],
      "Amazon IN"
    );

    const afterOrderEvents = db.getStockSyncEvents(org.id, 10);
    assert.equal(afterOrderEvents.length, 2);
    assert.equal(afterOrderEvents.find((e) => e.store_id === amz.id)?.pushed_quantity, 17);
    assert.equal(afterOrderEvents.find((e) => e.store_id === fk.id)?.pushed_quantity, 15);
    assert.ok(afterOrderEvents.every((e) => e.status === "synced"));

    // Simulate outage -> warehouse adjustment queues retry instead of immediate sync
    db.setChannelStockOutage(org.id, true);
    db.adjustInventory(org.id, sku, 5, "found"); // avail 17 -> 22
    const duringOutage = db.getStockSyncEvents(org.id, 2);
    assert.equal(duringOutage.filter((e) => e.status === "queued_retry").length, 2);

    // Restore outage -> automatically flushes queued pushes
    const restored = db.setChannelStockOutage(org.id, false);
    assert.equal(restored.flushedCount, 2);
    assert.equal(
      db.getStockSyncEvents(org.id, 10).filter((e) => e.status === "queued_retry").length,
      0
    );
  });

  it("persists product archival, customer merge, notifications read-state, and GDPR PII erasure", () => {
    const org = db.createOrganization({ name: `E2E Fix Org ${uniqueSuffix}` });

    const prod = db.createProduct(org.id, {
      title: "Archive Me Jacket",
      sku: `JKT-${uniqueSuffix}`,
      price_minor: 9900,
      cost_minor: 3500,
      on_hand: 10,
      committed: 0,
      available: 10,
    });
    assert.equal(db.archiveProducts(org.id, [prod.id]), 1);
    assert.equal(db.getProducts(org.id).find((p) => p.id === prod.id)?.status, "archived");

    const c1 = db.upsertCustomer(org.id, {
      email: `pri-${uniqueSuffix}@example.com`,
      first_name: "Priya",
      last_name: "Nair",
      orders_count: 2,
      total_spent_minor: 15000,
      tags: ["vip"],
    });
    const c2 = db.upsertCustomer(org.id, {
      email: `sec-${uniqueSuffix}@example.com`,
      first_name: "Priya",
      last_name: "Nair",
      orders_count: 1,
      total_spent_minor: 5000,
      tags: ["repeat"],
    });

    const merged = db.mergeCustomers(org.id, c1.id, c2.id);
    assert.ok(merged);
    assert.equal(merged.mergedPrimary.orders_count, 3);
    assert.equal(merged.mergedPrimary.total_spent_minor, 20000);
    assert.equal(db.getCustomerById(org.id, c2.id), null);

    db.updateCustomerMarketingOptOut(org.id, c1.id, true);
    assert.equal(db.getCustomerById(org.id, c1.id)?.marketing_opt_out, true);

    const notifsBefore = db.getNotifications(org.id, org.slug);
    assert.ok(notifsBefore.length >= 1);
    db.markNotificationsRead(org.id, org.slug, { markAll: true });
    assert.ok(db.getNotifications(org.id, org.slug).every((n) => n.read));

    const ord = db.createOrder(org.id, {
      order_number: `ORD-GDPR-${uniqueSuffix}`,
      customer_id: c1.id,
      total_minor: 5000,
      subtotal_minor: 5000,
      shipping_address: { address1: "10 Main St", email: `pri-${uniqueSuffix}@example.com` },
      billing_address: { email: `pri-${uniqueSuffix}@example.com`, name: "Priya Nair" },
    });
    const erased = db.eraseCustomerPii(org.id, c1.id, "Customer Article 17 request");
    assert.ok(erased);
    assert.equal(erased.redactedOrders, 1);
    assert.equal(db.getCustomerById(org.id, c1.id)?.first_name, "[REDACTED]");
    assert.equal(
      (
        db.getOrders(org.id, 10).find((o) => o.id === ord.id)?.billing_address as
          Record<string, unknown> | undefined
      )?.name,
      "[REDACTED]"
    );
  });
});
