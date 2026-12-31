/**
 * Storefront Ops - Multi-Tenant Persistence Engine
 * Supports PostgreSQL when DATABASE_URL is configured, with an automatic
 * file-backed atomic persistent store for zero-setup local dev and continuous uptime.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash, scryptSync, randomBytes, timingSafeEqual } from "node:crypto";
import { generateSeedData } from "./seed-generator.ts";
import { PostgresClient } from "./postgres-client.ts";
import type { AutomationRule, ExecutionLog, OrderStatus } from "@storefront-ops/core";
import type { Organization, User, Membership, UserRole, Order, Task, Ticket } from "./types.ts";

// Password Security
export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derivedKey = scryptSync(password, salt, 64);
  return `${salt}:${derivedKey.toString("hex")}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  try {
    const [salt, key] = storedHash.split(":");
    if (!salt || !key) return false;
    const keyBuffer = Buffer.from(key, "hex");
    const derivedKey = scryptSync(password, salt, 64);
    return timingSafeEqual(keyBuffer, derivedKey);
  } catch {
    return false;
  }
}

export interface StoredUser extends User {
  password_hash: string;
  role: UserRole;
  organization_id: string;
  organization_slug: string;
  organization_name: string;
}

export type StorePlatform =
  | "amazon"
  | "flipkart"
  | "meesho"
  | "myntra"
  | "ajio"
  | "nykaa"
  | "ebay"
  | "etsy"
  | "walmart"
  | "tiktok_shop"
  | "shopify"
  | "woocommerce"
  | "stripe"
  | "carrier";

export interface StoreIntegration {
  id: string;
  organization_id: string;
  platform: StorePlatform;
  name: string;
  store_url?: string;
  shop_domain?: string;
  seller_id?: string;
  marketplace_region?: string;
  api_key?: string;
  orders_synced_count?: number;
  stock_sync_enabled?: boolean;
  safety_buffer?: number;
  status: "connected" | "disconnected" | "error";
  created_at: string;
  last_sync_at: string;
}

export interface StoredStockSyncEvent {
  id: string;
  organization_id: string;
  store_id: string;
  store_name: string;
  platform: StorePlatform;
  protocol: string;
  sku: string;
  warehouse_available: number;
  safety_buffer: number;
  pushed_quantity: number;
  trigger_source: string;
  status: "synced" | "queued_retry";
  attempt_count: number;
  created_at: string;
  synced_at?: string;
}

export type SubscriptionPlanId = "starter" | "growth" | "scale";
export type SubscriptionStatus = "trialing" | "active" | "past_due" | "canceled" | "unpaid";

export interface TenantSubscription {
  organizationId: string;
  planId: SubscriptionPlanId;
  status: SubscriptionStatus;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  trialEnd: string | null;
  cancelAtPeriodEnd: boolean;
  gracePeriodEnd: string | null;
  stripeCustomerId: string;
  stripeSubscriptionId: string;
  isReadOnly: boolean;
}

export interface StoredProduct {
  id: string;
  organization_id: string;
  title: string;
  sku: string;
  vendor?: string;
  product_type?: string;
  status: "active" | "draft" | "archived";
  price_minor: number;
  cost_minor: number;
  on_hand: number;
  committed: number;
  available: number;
  reorder_point?: number;
  tags: string[];
  created_at: string;
  updated_at: string;
}

export interface StoredInventoryItem {
  id: string;
  organization_id: string;
  sku: string;
  title: string;
  location_name: string;
  bin_location: string;
  on_hand: number;
  committed: number;
  available: number;
  incoming: number;
  reorder_point: number;
  days_of_stock: number;
  status: "ok" | "low" | "out" | "overstock";
  created_at: string;
  updated_at: string;
}

export interface StoredCustomer {
  id: string;
  organization_id: string;
  email: string;
  first_name: string;
  last_name: string;
  phone?: string;
  orders_count: number;
  total_spent_minor: number;
  tags: string[];
  marketing_opt_out?: boolean;
  addresses: Array<{
    street1: string;
    city: string;
    state?: string;
    zip?: string;
    country: string;
    isDefault?: boolean;
  }>;
  created_at: string;
  updated_at: string;
}

export interface StoredApiKey {
  id: string;
  organization_id: string;
  name: string;
  key_prefix: "sf_live_" | "sf_test_";
  hashed_key: string;
  preview: string;
  scopes: string[];
  rate_limit_per_min: number;
  created_at: string;
  last_used_at?: string;
  revoked_at?: string | null;
}

export interface StoredInvitation {
  id: string;
  organization_id: string;
  organization_name: string;
  organization_slug: string;
  email: string;
  role: UserRole;
  token_hash: string;
  invited_by_email: string;
  status: "pending" | "accepted" | "revoked";
  expires_at: string;
  created_at: string;
}

export interface PasswordResetRecord {
  id: string;
  user_id: string;
  email: string;
  token_hash: string;
  expires_at: string;
  used_at?: string | null;
  created_at: string;
}

export interface StoredOutboundWebhook {
  id: string;
  organization_id: string;
  target_url: string;
  secret: string;
  subscribed_events: string[];
  enabled: boolean;
  created_at: string;
}

export interface StoredOrderLineItem {
  id: string;
  sku: string;
  title: string;
  variantTitle?: string;
  quantity: number;
  fulfilledQuantity: number;
  returnedQuantity: number;
  unitPriceMinor: number;
  totalPriceMinor: number;
  costMinor?: number;
  barcode?: string;
}

export interface StoredOrderMetadata {
  order_id: string;
  organization_id: string;
  channel: string;
  location_name: string;
  payment_terms?: "due_on_receipt" | "net_15" | "net_30";
  carrier?: string;
  service_name?: string;
  tracking_number?: string;
  label_url?: string;
  shipping_cost_minor: number;
  payment_fee_minor: number;
  cogs_minor: number;
  refunded_minor: number;
  lines: StoredOrderLineItem[];
  timeline: Array<{ id: string; event: string; time: string; user: string }>;
  internalNotes: Array<{ id: string; author: string; text: string; time: string }>;
  shipments: Array<{
    id: string;
    carrier: string;
    service: string;
    trackingNumber: string;
    labelUrl: string;
    costMinor: number;
    lines: Array<{ sku: string; quantity: number }>;
    createdAt: string;
  }>;
}

export interface StoredInventoryMovement {
  id: string;
  organization_id: string;
  sku: string;
  location_name: string;
  quantity_delta: number;
  reason: string;
  reference_type: string;
  reference_id?: string;
  notes?: string;
  created_at: string;
}

export interface StoredWarehouseLocation {
  id: string;
  organization_id: string;
  name: string;
  code: string;
  city: string;
  state: string;
  country: string;
  is_default: boolean;
  created_at: string;
}

export interface StoredBundle {
  id: string;
  organization_id: string;
  bundle_sku: string;
  title: string;
  price_minor: number;
  components: Array<{ sku: string; qtyPerBundle: number }>;
  created_at: string;
}

export interface StoredSupplier {
  id: string;
  organization_id: string;
  name: string;
  code: string;
  contactName: string;
  email: string;
  phone: string;
  leadTimeDays: number;
  moq: number;
  paymentTerms: string;
  currency: string;
  scorecard: {
    onTimeDeliveryRate: number;
    qualityPassRate: number;
    activePosCount: number;
    totalSpendMinor: number;
  };
}

export interface StoredPurchaseOrder {
  id: string;
  organization_id: string;
  poNumber: string;
  supplierName: string;
  supplierCode: string;
  supplierEmail?: string;
  status: "draft" | "sent" | "confirmed" | "partially_received" | "received" | "cancelled";
  orderDate: string;
  expectedDeliveryDate: string;
  itemsCount: number;
  totalGoodsMinor: number;
  freightCostMinor: number;
  customsDutiesMinor: number;
  totalLandedCostMinor: number;
  lines: Array<{
    id: string;
    sku: string;
    title: string;
    quantityOrdered: number;
    quantityReceived: number;
    unitCostMinor: number;
  }>;
}

export interface StoredReturnRecord {
  id: string;
  organization_id: string;
  rmaNumber: string;
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  sku: string;
  quantity: number;
  reason: "wrong_size" | "damaged" | "not_as_described" | "changed_mind" | "defective";
  resolution: "refund" | "exchange" | "store_credit";
  exchangeSku?: string;
  bonusCreditMinor?: number;
  status: "requested" | "in_transit" | "received" | "graded" | "refunded";
  conditionGrade: "restock" | "quarantine" | "dispose" | null;
  refundAmountMinor: number;
  targetBin?: string;
  createdAt: string;
}

export interface StoredSupportTicket {
  id: string;
  organization_id: string;
  ticketNumber: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  orderNumber?: string;
  subject: string;
  priority: "low" | "medium" | "high" | "urgent";
  status: "open" | "pending" | "resolved" | "closed";
  channel: "email" | "chat" | "sms";
  createdAt: string;
  firstResponseDueIso: string;
  messages: Array<{
    id: string;
    author: string;
    role: "customer" | "agent" | "system";
    content: string;
    timestamp: string;
  }>;
}

export interface StoredLedgerTransaction {
  id: string;
  organization_id: string;
  entryNumber: string;
  occurredAtIso: string;
  description: string;
  category: "revenue" | "refund" | "cogs" | "shipping" | "processor_fee" | "ad_spend";
  lines: Array<{
    accountId: string;
    accountName: string;
    debitMinor: number;
    creditMinor: number;
  }>;
}

export interface StoredCampaign {
  id: string;
  organization_id: string;
  name: string;
  channel: string;
  channelPlatform?: string;
  status: "active" | "paused" | "completed";
  startDate: string;
  endDate: string;
  adSpendMinor: number;
  attributedRevenueMinor: number;
  newCustomersCount: number;
}

export interface StoredMarketingChannel {
  id: string;
  organization_id: string;
  platform: string;
  name: string;
  account_id: string;
  tracking_mode?: string;
  api_token?: string;
  utm_source: string;
  utm_medium: string;
  status: "connected" | "paused";
  ad_spend_synced_minor: number;
  attributed_revenue_minor: number;
  campaigns_count: number;
  last_sync_at: string;
  created_at: string;
}

export interface StoredDiscount {
  id: string;
  organization_id: string;
  code: string;
  type: "percentage" | "fixed_amount" | "free_shipping";
  value: number;
  minPurchaseMinor: number;
  usageCount: number;
  maxUses: number;
  status: "active" | "expired" | "scheduled";
  expiresAt: string;
}

export interface OrderAddressFields {
  email?: string;
  name?: string;
  firstName?: string;
  lastName?: string;
  address1?: string;
  city?: string;
  province?: string;
  postalCode?: string;
  zip?: string;
  country?: string;
  channel?: string;
  [key: string]: unknown;
}

export interface StoredAutomationState {
  organization_id: string;
  installedRuleIds: string[];
  customRules: AutomationRule[];
  logs: ExecutionLog[];
}

export interface DatabaseState {
  organizations: Organization[];
  users: StoredUser[];
  memberships: Membership[];
  orders: Order[];
  orderDetails?: Record<string, StoredOrderMetadata>;
  customers: StoredCustomer[];
  products: StoredProduct[];
  inventory: StoredInventoryItem[];
  inventoryMovements?: StoredInventoryMovement[];
  locations?: StoredWarehouseLocation[];
  bundles?: StoredBundle[];
  suppliers?: StoredSupplier[];
  purchaseOrders?: StoredPurchaseOrder[];
  returns?: StoredReturnRecord[];
  supportTickets?: StoredSupportTicket[];
  ledgerTransactions?: StoredLedgerTransaction[];
  campaigns?: StoredCampaign[];
  marketingChannels?: StoredMarketingChannel[];
  discounts?: StoredDiscount[];
  automationStates?: Record<string, StoredAutomationState>;
  tasks: Task[];
  tickets: Ticket[];
  stores?: StoreIntegration[];
  stockSyncEvents?: StoredStockSyncEvent[];
  stockSyncOutageOrgs?: Record<string, boolean>;
  readNotificationIds?: Record<string, string[]>;
  subscriptions?: Record<string, TenantSubscription>;
  apiKeys?: StoredApiKey[];
  invitations?: StoredInvitation[];
  passwordResetTokens?: PasswordResetRecord[];
  outboundWebhooks?: StoredOutboundWebhook[];
  revokedTokens?: Record<string, number>;
  consumedOAuthNonces?: Record<string, number>;
}

export class PersistenceEngine {
  private state: DatabaseState | null = null;
  private dbFilePath: string;
  private lastLoadedMtime = 0;

  private applySchemaEvolution(target: DatabaseState): DatabaseState {
    const defaultOrgId = "00000000-0000-0000-0000-000000000001";
    const needsSeedReturns =
      !target.returns || !target.returns.some((r) => r.organization_id === defaultOrgId);
    const needsSeedLedger =
      !target.ledgerTransactions ||
      !target.ledgerTransactions.some((t) => t.organization_id === defaultOrgId);

    if (
      !target.products?.length ||
      !target.inventory?.length ||
      !target.customers?.length ||
      target.marketingChannels === undefined ||
      needsSeedReturns ||
      needsSeedLedger
    ) {
      const seedDefaults = this.buildInitialSeed();
      if (!target.products || target.products.length === 0) {
        target.products = seedDefaults.products;
      }
      if (!target.inventory || target.inventory.length === 0) {
        target.inventory = seedDefaults.inventory;
      }
      if (!target.customers || target.customers.length === 0) {
        target.customers = seedDefaults.customers;
      }
      if (target.marketingChannels === undefined) {
        target.marketingChannels = seedDefaults.marketingChannels;
      }
      if (needsSeedReturns) {
        target.returns = [...(target.returns || []), ...(seedDefaults.returns || [])];
      }
      if (needsSeedLedger) {
        target.ledgerTransactions = [
          ...(target.ledgerTransactions || []),
          ...(seedDefaults.ledgerTransactions || []),
        ];
      }
    }
    return target;
  }

  constructor(customDbPath?: string) {
    // In serverless environments (Vercel Lambda / AWS Lambda), the deployment filesystem root is read-only (EROFS).
    // Use os.tmpdir() to guarantee a writable persistent store for the serverless container.
    const envPath = customDbPath || process.env.STOREFRONT_DB_PATH;
    if (envPath) {
      this.dbFilePath = path.resolve(envPath);
      return;
    }
    const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
    if (isServerless) {
      this.dbFilePath = path.join(os.tmpdir(), "storefront-db.json");
    } else {
      const webDataDir = path.resolve(process.cwd(), "apps", "web", ".data");
      const localDataDir = path.resolve(process.cwd(), ".data");
      const chosenDir = fs.existsSync(webDataDir) ? webDataDir : localDataDir;
      this.dbFilePath = path.join(chosenDir, "storefront-db.json");
    }
  }

  /**
   * Redirect persistence path (primarily used by isolated unit tests).
   */
  public retargetPath(filePath: string): void {
    this.dbFilePath = path.resolve(filePath);
    this.state = null;
    this.lastLoadedMtime = 0;
  }

  private ensureLoaded(): DatabaseState {
    const dataDir = path.dirname(this.dbFilePath);
    if (!fs.existsSync(dataDir)) {
      try {
        fs.mkdirSync(dataDir, { recursive: true });
      } catch {
        // Ignore if directory already created concurrently
      }
    }

    if (fs.existsSync(this.dbFilePath)) {
      try {
        const stat = fs.statSync(this.dbFilePath);
        if (this.state && stat.mtimeMs <= this.lastLoadedMtime) {
          return this.state;
        }

        const raw = fs.readFileSync(this.dbFilePath, "utf8");
        this.state = JSON.parse(raw);
        this.lastLoadedMtime = stat.mtimeMs;

        if (
          this.state &&
          Array.isArray(this.state.organizations) &&
          Array.isArray(this.state.users)
        ) {
          return this.applySchemaEvolution(this.state);
        }
      } catch (err) {
        console.warn(
          "⚠️ [PersistenceEngine] Failed to parse existing DB file, re-initializing seed:",
          err
        );
      }
    }

    if (this.state) {
      return this.state;
    }

    // Initialize initial seed state
    this.state = this.buildInitialSeed();
    this.save();
    return this.state;
  }

  private writeLocalFileSnapshot(): void {
    if (!this.state) return;
    const dataDir = path.dirname(this.dbFilePath);
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    const serialized = JSON.stringify(this.state, null, 2);
    fs.writeFileSync(this.dbFilePath, serialized, "utf8");
    try {
      this.lastLoadedMtime = fs.statSync(this.dbFilePath).mtimeMs;
    } catch {}
  }

  private save(): void {
    if (!this.state) return;
    try {
      this.writeLocalFileSnapshot();
      if (this.isPostgresConfigured()) {
        this.hasUnflushedPgChanges = true;
        void this.syncSnapshotToPostgresAsync();
      }
    } catch (err) {
      console.error("❌ [PersistenceEngine] Error writing to DB file:", err);
    }
  }

  private buildInitialSeed(): DatabaseState {
    const seed = generateSeedData(0.05);
    const nowIso = new Date().toISOString();

    const defaultOrgId = "00000000-0000-0000-0000-000000000001";
    const defaultOrg: Organization = {
      id: defaultOrgId,
      organization_id: defaultOrgId,
      name: "Acme Commerce Labs",
      slug: "acme-commerce",
      default_currency: "USD",
      reporting_currency: "USD",
      timezone: "America/New_York (EST)",
      created_at: nowIso,
      updated_at: nowIso,
    };

    const secondaryOrgId = "00000000-0000-0000-0000-000000000002";
    const secondaryOrg: Organization = {
      id: secondaryOrgId,
      organization_id: secondaryOrgId,
      name: "Acme Corp",
      slug: "acme-corp",
      default_currency: "USD",
      reporting_currency: "USD",
      timezone: "America/New_York (EST)",
      created_at: nowIso,
      updated_at: nowIso,
    };

    // Pre-hash password123 for standard demo users
    const defaultPasswordHash = hashPassword("password123");

    const demoUsers: StoredUser[] = [
      {
        id: "30000000-0000-0000-0000-000000000001",
        email: "admin@acmecommerce.com",
        full_name: "Alex Mercer",
        password_hash: defaultPasswordHash,
        role: "owner_admin",
        organization_id: defaultOrgId,
        organization_slug: "acme-commerce",
        organization_name: "Acme Commerce Labs",
        is_active: true,
        created_at: nowIso,
        updated_at: nowIso,
      },
      {
        id: "30000000-0000-0000-0000-000000000002",
        email: "manager@acmecommerce.com",
        full_name: "Morgan Blake",
        password_hash: defaultPasswordHash,
        role: "manager",
        organization_id: defaultOrgId,
        organization_slug: "acme-commerce",
        organization_name: "Acme Commerce Labs",
        is_active: true,
        created_at: nowIso,
        updated_at: nowIso,
      },
      {
        id: "30000000-0000-0000-0000-000000000003",
        email: "warehouse@acmecommerce.com",
        full_name: "Sam Rivera",
        password_hash: defaultPasswordHash,
        role: "fulfillment",
        organization_id: defaultOrgId,
        organization_slug: "acme-commerce",
        organization_name: "Acme Commerce Labs",
        is_active: true,
        created_at: nowIso,
        updated_at: nowIso,
      },
      {
        id: "30000000-0000-0000-0000-000000000004",
        email: "purchasing@acmecommerce.com",
        full_name: "Dana Vance",
        password_hash: defaultPasswordHash,
        role: "purchasing",
        organization_id: defaultOrgId,
        organization_slug: "acme-commerce",
        organization_name: "Acme Commerce Labs",
        is_active: true,
        created_at: nowIso,
        updated_at: nowIso,
      },
      {
        id: "30000000-0000-0000-0000-000000000005",
        email: "marketing@acmecommerce.com",
        full_name: "Riley Hayes",
        password_hash: defaultPasswordHash,
        role: "marketing",
        organization_id: defaultOrgId,
        organization_slug: "acme-commerce",
        organization_name: "Acme Commerce Labs",
        is_active: true,
        created_at: nowIso,
        updated_at: nowIso,
      },
      {
        id: "30000000-0000-0000-0000-000000000006",
        email: "support@acmecommerce.com",
        full_name: "Taylor Chen",
        password_hash: defaultPasswordHash,
        role: "support",
        organization_id: defaultOrgId,
        organization_slug: "acme-commerce",
        organization_name: "Acme Commerce Labs",
        is_active: true,
        created_at: nowIso,
        updated_at: nowIso,
      },
      {
        id: "30000000-0000-0000-0000-000000000007",
        email: "finance@acmecommerce.com",
        full_name: "Jordan Bell",
        password_hash: defaultPasswordHash,
        role: "finance",
        organization_id: defaultOrgId,
        organization_slug: "acme-commerce",
        organization_name: "Acme Commerce Labs",
        is_active: true,
        created_at: nowIso,
        updated_at: nowIso,
      },
      {
        id: "30000000-0000-0000-0000-000000000008",
        email: "viewer@acmecommerce.com",
        full_name: "Chris Evans",
        password_hash: defaultPasswordHash,
        role: "viewer",
        organization_id: defaultOrgId,
        organization_slug: "acme-commerce",
        organization_name: "Acme Commerce Labs",
        is_active: true,
        created_at: nowIso,
        updated_at: nowIso,
      },
    ];

    const memberships: Membership[] = demoUsers.map((u, i) => ({
      id: `mem-${i + 1}`,
      organization_id: defaultOrgId,
      user_id: u.id,
      role: u.role,
      created_at: nowIso,
      updated_at: nowIso,
    }));

    // Orders from seed
    const orders: Order[] = seed.sampleOrders.map((so) => ({
      id: so.id,
      organization_id: defaultOrgId,
      customer_id: "cust-101",
      order_number: so.orderNumber,
      status: so.status as OrderStatus,
      currency: "USD",
      subtotal_minor: so.totalMinor,
      discount_minor: 0,
      shipping_minor: 0,
      tax_minor: 0,
      total_minor: so.totalMinor,
      payment_status: so.status === "pending_payment" ? "unpaid" : "paid",
      fulfillment_status: ["packed", "shipped", "delivered"].includes(so.status)
        ? "fulfilled"
        : "unfulfilled",
      risk_level: so.riskLevel as "low" | "medium" | "high",
      shipping_address: {},
      billing_address: {},
      tags: [],
      placed_at: so.placedAt,
      created_at: so.placedAt,
      updated_at: so.placedAt,
    }));

    // Initial tasks
    const tasks: Task[] = [
      {
        id: "task-1",
        organization_id: defaultOrgId,
        title: "Review high-risk order ORD-10892",
        description: "Verify billing address with issuing bank before releasing fulfillment hold.",
        status: "todo",
        priority: "high",
        team: "Fulfillment",
        created_at: nowIso,
        updated_at: nowIso,
      },
      {
        id: "task-2",
        organization_id: defaultOrgId,
        title: "Conduct weekly cycle count for Zone A",
        description: "Scan bins A-01 through A-10 to calibrate available vs on-hand accuracy.",
        status: "in_progress",
        priority: "medium",
        team: "Warehouse",
        created_at: nowIso,
        updated_at: nowIso,
      },
      {
        id: "task-3",
        organization_id: defaultOrgId,
        title: "Approve vendor PO-402 for heavyweight fleece",
        description: "3-way match confirmed. Ready for wire transfer authorization.",
        status: "done",
        priority: "high",
        team: "Purchasing",
        created_at: nowIso,
        updated_at: nowIso,
      },
    ];

    const periodEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    const subscriptions: Record<string, TenantSubscription> = {
      [defaultOrgId]: {
        organizationId: defaultOrgId,
        planId: "growth",
        status: "active",
        currentPeriodStart: nowIso,
        currentPeriodEnd: periodEnd,
        trialEnd: null,
        cancelAtPeriodEnd: false,
        gracePeriodEnd: null,
        stripeCustomerId: "cus_acme_prod",
        stripeSubscriptionId: "sub_growth_monthly",
        isReadOnly: false,
      },
      [secondaryOrgId]: {
        organizationId: secondaryOrgId,
        planId: "starter",
        status: "active",
        currentPeriodStart: nowIso,
        currentPeriodEnd: periodEnd,
        trialEnd: null,
        cancelAtPeriodEnd: false,
        gracePeriodEnd: null,
        stripeCustomerId: "cus_acme_corp",
        stripeSubscriptionId: "sub_starter_monthly",
        isReadOnly: false,
      },
    };

    // Products from seed for Acme Commerce Labs
    const defaultProducts: StoredProduct[] = seed.sampleProducts.map((sp, idx) => ({
      id: sp.id,
      organization_id: defaultOrgId,
      title: sp.title,
      sku: sp.sku,
      vendor: "Acme Supply Co.",
      product_type: "Apparel",
      status: idx % 10 === 0 ? "draft" : "active",
      price_minor: sp.priceMinor,
      cost_minor: sp.costMinor,
      on_hand: sp.onHand,
      committed: sp.committed,
      available: sp.available,
      reorder_point: 15,
      tags: ["bestseller", "core"],
      created_at: nowIso,
      updated_at: nowIso,
    }));

    const locations = ["East Coast DC", "West Coast Hub", "UK & EU 3PL"];
    const defaultInventory: StoredInventoryItem[] = defaultProducts.map((p, idx) => {
      const loc = locations[idx % locations.length];
      const bin = `${String.fromCharCode(65 + (idx % 4))}-0${(idx % 9) + 1}-1${idx % 8}`;
      const daysOfStock = p.available === 0 ? 0 : Math.round((p.available / 2) * 1.5);
      let status: "ok" | "low" | "out" | "overstock" = "ok";
      if (p.available === 0) status = "out";
      else if (p.available < 15) status = "low";
      else if (p.available > 100) status = "overstock";

      return {
        id: `inv-${p.id}`,
        organization_id: defaultOrgId,
        sku: p.sku,
        title: p.title,
        location_name: loc,
        bin_location: bin,
        on_hand: p.on_hand,
        committed: p.committed,
        available: p.available,
        incoming: idx % 3 === 0 ? 50 : 0,
        reorder_point: 15,
        days_of_stock: daysOfStock,
        status,
        created_at: nowIso,
        updated_at: nowIso,
      };
    });

    const defaultCustomers: StoredCustomer[] = [
      {
        id: "cust-101",
        organization_id: defaultOrgId,
        email: "alex.mercer@example.com",
        first_name: "Alex",
        last_name: "Mercer",
        phone: "+1 212-555-0143",
        orders_count: 14,
        total_spent_minor: 168000,
        tags: ["vip", "early-adopter"],
        addresses: [
          {
            street1: "142 Grand Street, Apt 4B",
            city: "Brooklyn",
            state: "NY",
            zip: "11249",
            country: "US",
            isDefault: true,
          },
        ],
        created_at: "2025-02-14T00:00:00Z",
        updated_at: nowIso,
      },
      {
        id: "cust-102",
        organization_id: defaultOrgId,
        email: "brianna.hayes@example.com",
        first_name: "Brianna",
        last_name: "Hayes",
        phone: "+1 503-555-0182",
        orders_count: 6,
        total_spent_minor: 72000,
        tags: ["apparel-preferred"],
        addresses: [
          {
            street1: "882 Sunset Blvd",
            city: "Portland",
            state: "OR",
            zip: "97201",
            country: "US",
            isDefault: true,
          },
        ],
        created_at: "2025-05-10T00:00:00Z",
        updated_at: nowIso,
      },
      {
        id: "cust-103",
        organization_id: defaultOrgId,
        email: "carlos.r@example.com",
        first_name: "Carlos",
        last_name: "Rivera",
        phone: "+1 512-555-0199",
        orders_count: 5,
        total_spent_minor: 48000,
        tags: ["at-risk-warning"],
        addresses: [
          {
            street1: "402 Congress Ave",
            city: "Austin",
            state: "TX",
            zip: "78701",
            country: "US",
            isDefault: true,
          },
        ],
        created_at: "2025-01-10T00:00:00Z",
        updated_at: nowIso,
      },
      {
        id: "cust-104",
        organization_id: defaultOrgId,
        email: "diana.prince@example.com",
        first_name: "Diana",
        last_name: "Prince",
        phone: "+1 312-555-0128",
        orders_count: 9,
        total_spent_minor: 112000,
        tags: ["vip"],
        addresses: [
          {
            street1: "200 E Randolph St",
            city: "Chicago",
            state: "IL",
            zip: "60601",
            country: "US",
            isDefault: true,
          },
        ],
        created_at: "2025-03-22T00:00:00Z",
        updated_at: nowIso,
      },
    ];

    const defaultApiKeys: StoredApiKey[] = [
      {
        id: "key_demo_live",
        organization_id: defaultOrgId,
        name: "Production ERP Connector",
        key_prefix: "sf_live_",
        hashed_key: createHash("sha256")
          .update("sf_live_demo1234567890abcdef12345678", "utf8")
          .digest("hex"),
        preview: "sf_live_...5678",
        scopes: [
          "orders:read",
          "orders:write",
          "inventory:read",
          "inventory:write",
          "products:read",
          "webhooks:manage",
        ],
        rate_limit_per_min: 120,
        created_at: nowIso,
        revoked_at: null,
      },
    ];

    const defaultOutboundWebhooks: StoredOutboundWebhook[] = [
      {
        id: "wh_sub_01",
        organization_id: defaultOrgId,
        target_url: "https://erp.example.com/webhooks/storefront",
        secret: "whsec_client_secret_998124",
        subscribed_events: ["order.created", "order.shipped", "inventory.adjusted"],
        enabled: true,
        created_at: nowIso,
      },
    ];

    const defaultLocations: StoredWarehouseLocation[] = [
      {
        id: "loc-east",
        organization_id: defaultOrgId,
        name: "East Coast DC",
        code: "NYC-DC1",
        city: "Brooklyn",
        state: "NY",
        country: "US",
        is_default: true,
        created_at: nowIso,
      },
      {
        id: "loc-west",
        organization_id: defaultOrgId,
        name: "West Coast Hub",
        code: "LAX-DC2",
        city: "Los Angeles",
        state: "CA",
        country: "US",
        is_default: false,
        created_at: nowIso,
      },
      {
        id: "loc-eu",
        organization_id: defaultOrgId,
        name: "UK & EU 3PL",
        code: "LON-3PL",
        city: "London",
        state: "LDN",
        country: "GB",
        is_default: false,
        created_at: nowIso,
      },
    ];

    const defaultBundles: StoredBundle[] = [
      {
        id: "bnd-starter-kit",
        organization_id: defaultOrgId,
        bundle_sku: "KIT-WINTER-STARTER",
        title: "Winter Essential Bundle (Hoodie + Tee)",
        price_minor: 11000,
        components: [
          { sku: defaultProducts[0]?.sku || "HOODIE-BLK-M", qtyPerBundle: 1 },
          { sku: defaultProducts[1]?.sku || "TEE-WHT-L", qtyPerBundle: 1 },
        ],
        created_at: nowIso,
      },
    ];

    const defaultSuppliers: StoredSupplier[] = [
      {
        id: "sup-1",
        organization_id: defaultOrgId,
        name: "Pacific Mills & Textiles",
        code: "PAC-MILLS",
        contactName: "David Chen",
        email: "dchen@pacificmills.example.com",
        phone: "+1 415-555-0912",
        leadTimeDays: 14,
        moq: 100,
        paymentTerms: "Net 30",
        currency: "USD",
        scorecard: {
          onTimeDeliveryRate: 98.4,
          qualityPassRate: 99.2,
          activePosCount: 1,
          totalSpendMinor: 48500000,
        },
      },
      {
        id: "sup-2",
        organization_id: defaultOrgId,
        name: "Atlas Garment Manufacturing",
        code: "ATLAS-GARMENT",
        contactName: "Elena Rostova",
        email: "elena@atlasgarment.example.com",
        phone: "+1 312-555-0814",
        leadTimeDays: 21,
        moq: 250,
        paymentTerms: "Net 45",
        currency: "USD",
        scorecard: {
          onTimeDeliveryRate: 94.1,
          qualityPassRate: 97.8,
          activePosCount: 1,
          totalSpendMinor: 32000000,
        },
      },
      {
        id: "sup-3",
        organization_id: defaultOrgId,
        name: "Summit Headwear & Accessories",
        code: "SUMMIT-CAPS",
        contactName: "Marcus Wright",
        email: "mwright@summitaccessories.example.com",
        phone: "+1 206-555-0199",
        leadTimeDays: 10,
        moq: 50,
        paymentTerms: "Net 15",
        currency: "USD",
        scorecard: {
          onTimeDeliveryRate: 99.5,
          qualityPassRate: 99.8,
          activePosCount: 0,
          totalSpendMinor: 14500000,
        },
      },
    ];

    const defaultPurchaseOrders: StoredPurchaseOrder[] = [
      {
        id: "po-101",
        organization_id: defaultOrgId,
        poNumber: "PO-2026-089",
        supplierName: "Pacific Mills & Textiles",
        supplierCode: "PAC-MILLS",
        supplierEmail: "dchen@pacificmills.example.com",
        status: "confirmed",
        orderDate: "2026-10-24T00:00:00Z",
        expectedDeliveryDate: "2026-11-07T00:00:00Z",
        itemsCount: 200,
        totalGoodsMinor: 480000,
        freightCostMinor: 35000,
        customsDutiesMinor: 12500,
        totalLandedCostMinor: 527500,
        lines: [
          {
            id: "l-1",
            sku: defaultProducts[0]?.sku || "HOODIE-BLK-M",
            title: defaultProducts[0]?.title || "Heavyweight Fleece Hoodie (Black / M)",
            quantityOrdered: 100,
            quantityReceived: 0,
            unitCostMinor: 2400,
          },
          {
            id: "l-2",
            sku: defaultProducts[1]?.sku || "TEE-WHT-L",
            title: defaultProducts[1]?.title || "Classic Cotton Tee (White / L)",
            quantityOrdered: 100,
            quantityReceived: 0,
            unitCostMinor: 2400,
          },
        ],
      },
      {
        id: "po-102",
        organization_id: defaultOrgId,
        poNumber: "PO-2026-090",
        supplierName: "Atlas Garment Manufacturing",
        supplierCode: "ATLAS-GARMENT",
        supplierEmail: "elena@atlasgarment.example.com",
        status: "sent",
        orderDate: "2026-10-28T00:00:00Z",
        expectedDeliveryDate: "2026-11-18T00:00:00Z",
        itemsCount: 500,
        totalGoodsMinor: 400000,
        freightCostMinor: 28000,
        customsDutiesMinor: 0,
        totalLandedCostMinor: 428000,
        lines: [
          {
            id: "l-3",
            sku: defaultProducts[1]?.sku || "TEE-WHT-L",
            title: defaultProducts[1]?.title || "Classic Cotton Tee (White / L)",
            quantityOrdered: 500,
            quantityReceived: 0,
            unitCostMinor: 800,
          },
        ],
      },
    ];

    const nowMs = Date.now();
    const defaultReturns: StoredReturnRecord[] = [
      {
        id: "ret-1001",
        organization_id: defaultOrgId,
        rmaNumber: "RMA-90812",
        orderNumber: "ORD-10842",
        customerName: "Marcus Vance",
        customerEmail: "m.vance@example.com",
        sku: defaultProducts[0]?.sku || "HOODIE-BLK-M",
        quantity: 1,
        reason: "wrong_size",
        resolution: "exchange",
        exchangeSku: "HOODIE-BLK-L",
        status: "received",
        conditionGrade: null,
        refundAmountMinor: 8500,
        createdAt: "2026-10-30T14:10:00Z",
      },
      {
        id: "ret-1002",
        organization_id: defaultOrgId,
        rmaNumber: "RMA-90813",
        orderNumber: "ORD-10839",
        customerName: "Sarah Jenkins",
        customerEmail: "s.jenkins@example.com",
        sku: defaultProducts[2]?.sku || "JACKET-DWN-L",
        quantity: 1,
        reason: "damaged",
        resolution: "refund",
        status: "in_transit",
        conditionGrade: null,
        refundAmountMinor: 19500,
        createdAt: "2026-10-31T09:20:00Z",
      },
      {
        id: "ret-1003",
        organization_id: defaultOrgId,
        rmaNumber: "RMA-90809",
        orderNumber: "ORD-10825",
        customerName: "Elena Rostova",
        customerEmail: "elena.r@example.com",
        sku: defaultProducts[1]?.sku || "TEE-WHT-L",
        quantity: 2,
        reason: "changed_mind",
        resolution: "store_credit",
        bonusCreditMinor: 560,
        status: "graded",
        conditionGrade: "restock",
        refundAmountMinor: 5600,
        targetBin: "A-01-01",
        createdAt: "2026-10-28T16:45:00Z",
      },
    ];

    const defaultSupportTickets: StoredSupportTicket[] = [
      {
        id: "tkt-401",
        organization_id: defaultOrgId,
        ticketNumber: "TICK-1049",
        customerId: "cust-101",
        customerName: "Alex Mercer",
        customerEmail: "alex.mercer@example.com",
        orderNumber: orders[0]?.order_number || "ORD-10892",
        subject: "Where is my order? Need delivery confirmation for apartment gate",
        priority: "high",
        status: "open",
        channel: "email",
        createdAt: new Date(nowMs - 90 * 60000).toISOString(),
        firstResponseDueIso: new Date(nowMs + 150 * 60000).toISOString(),
        messages: [
          {
            id: "msg-1",
            author: "Alex Mercer",
            role: "customer",
            content: "Hi! Could you confirm delivery instructions include gate code #4421?",
            timestamp: new Date(nowMs - 90 * 60000).toISOString(),
          },
        ],
      },
      {
        id: "tkt-402",
        organization_id: defaultOrgId,
        ticketNumber: "TICK-1050",
        customerId: "cust-102",
        customerName: "Brianna Hayes",
        customerEmail: "brianna.hayes@example.com",
        orderNumber: orders[1]?.order_number || "ORD-10893",
        subject: "Wrong size received, need to exchange for a Medium",
        priority: "medium",
        status: "open",
        channel: "chat",
        createdAt: new Date(nowMs - 40 * 60000).toISOString(),
        firstResponseDueIso: new Date(nowMs + 680 * 60000).toISOString(),
        messages: [
          {
            id: "msg-2",
            author: "Brianna Hayes",
            role: "customer",
            content: "Received Large instead of Medium — can we swap this quickly?",
            timestamp: new Date(nowMs - 40 * 60000).toISOString(),
          },
        ],
      },
      {
        id: "tkt-403",
        organization_id: defaultOrgId,
        ticketNumber: "TICK-1045",
        customerId: "cust-103",
        customerName: "Carlos Rivera",
        customerEmail: "carlos.r@example.com",
        orderNumber: orders[2]?.order_number || "ORD-10894",
        subject: "Urgent: Address was entered incorrectly before shipment",
        priority: "urgent",
        status: "open",
        channel: "sms",
        createdAt: new Date(nowMs - 50 * 60000).toISOString(),
        firstResponseDueIso: new Date(nowMs + 10 * 60000).toISOString(),
        messages: [
          {
            id: "msg-3",
            author: "Carlos Rivera",
            role: "customer",
            content: "Please update apartment to 4B before it leaves the warehouse!",
            timestamp: new Date(nowMs - 50 * 60000).toISOString(),
          },
        ],
      },
    ];

    const nowUtc = new Date(nowMs);
    const ledgerIso = (daysAgo: number) => {
      const d = new Date(nowMs - daysAgo * 24 * 60 * 60 * 1000);
      if (
        d.getUTCFullYear() !== nowUtc.getUTCFullYear() ||
        d.getUTCMonth() !== nowUtc.getUTCMonth()
      ) {
        return new Date(
          Date.UTC(nowUtc.getUTCFullYear(), nowUtc.getUTCMonth(), 1, 9, 0, 0)
        ).toISOString();
      }
      return d.toISOString();
    };

    const defaultLedgerTransactions: StoredLedgerTransaction[] = [
      {
        id: "tx-rev-101",
        organization_id: defaultOrgId,
        entryNumber: "JE-REV-01",
        occurredAtIso: ledgerIso(3),
        description: "E-Commerce Online Store Sales (Shopify/Stripe)",
        category: "revenue",
        lines: [
          {
            accountId: "101",
            accountName: "Stripe Settlement Account",
            debitMinor: 14850000,
            creditMinor: 0,
          },
          {
            accountId: "401",
            accountName: "Product Sales Revenue",
            debitMinor: 0,
            creditMinor: 14850000,
          },
        ],
      },
      {
        id: "tx-rev-102",
        organization_id: defaultOrgId,
        entryNumber: "JE-REV-02",
        occurredAtIso: ledgerIso(2),
        description: "Wholesale B2B Order Settlement",
        category: "revenue",
        lines: [
          {
            accountId: "102",
            accountName: "Bank Operating Account",
            debitMinor: 2500000,
            creditMinor: 0,
          },
          {
            accountId: "402",
            accountName: "Wholesale Revenue",
            debitMinor: 0,
            creditMinor: 2500000,
          },
        ],
      },
      {
        id: "tx-ref-101",
        organization_id: defaultOrgId,
        entryNumber: "JE-REF-01",
        occurredAtIso: ledgerIso(1),
        description: "Customer Returns & Order Refunds",
        category: "refund",
        lines: [
          {
            accountId: "403",
            accountName: "Returns & Allowances",
            debitMinor: 680000,
            creditMinor: 0,
          },
          {
            accountId: "101",
            accountName: "Stripe Settlement Account",
            debitMinor: 0,
            creditMinor: 680000,
          },
        ],
      },
      {
        id: "tx-cogs-101",
        organization_id: defaultOrgId,
        entryNumber: "JE-COGS-01",
        occurredAtIso: ledgerIso(1),
        description: "Inventory Cost of Sold Items (Weighted Average)",
        category: "cogs",
        lines: [
          {
            accountId: "501",
            accountName: "Cost of Goods Sold (COGS)",
            debitMinor: 6250000,
            creditMinor: 0,
          },
          { accountId: "120", accountName: "Inventory Asset", debitMinor: 0, creditMinor: 6250000 },
        ],
      },
      {
        id: "tx-ship-101",
        organization_id: defaultOrgId,
        entryNumber: "JE-SHIP-01",
        occurredAtIso: ledgerIso(1),
        description: "USPS & UPS Outbound Postage Costs",
        category: "shipping",
        lines: [
          {
            accountId: "601",
            accountName: "Freight & Outbound Shipping Expense",
            debitMinor: 1420000,
            creditMinor: 0,
          },
          { accountId: "101", accountName: "Cash", debitMinor: 0, creditMinor: 1420000 },
        ],
      },
      {
        id: "tx-fee-101",
        organization_id: defaultOrgId,
        entryNumber: "JE-FEE-01",
        occurredAtIso: ledgerIso(0),
        description: "Stripe & PayPal Merchant Processing Fees (2.9% + 30c)",
        category: "processor_fee",
        lines: [
          {
            accountId: "602",
            accountName: "Payment Processor Fees",
            debitMinor: 512000,
            creditMinor: 0,
          },
          {
            accountId: "101",
            accountName: "Stripe Settlement Account",
            debitMinor: 0,
            creditMinor: 512000,
          },
        ],
      },
      {
        id: "tx-ad-101",
        organization_id: defaultOrgId,
        entryNumber: "JE-AD-01",
        occurredAtIso: ledgerIso(0),
        description: "Meta Ads & Google Shopping Paid Customer Acquisition",
        category: "ad_spend",
        lines: [
          {
            accountId: "603",
            accountName: "Digital Advertising Expense",
            debitMinor: 2850000,
            creditMinor: 0,
          },
          {
            accountId: "102",
            accountName: "Bank Operating Account",
            debitMinor: 0,
            creditMinor: 2850000,
          },
        ],
      },
    ];

    const defaultCampaigns: StoredCampaign[] = [
      {
        id: "cmp-1",
        organization_id: defaultOrgId,
        name: "Fall Outerwear Launch 2026",
        channel: "Meta Ads (Instagram & Facebook)",
        status: "active",
        startDate: "2026-10-01",
        endDate: "2026-10-31",
        adSpendMinor: 1450000,
        attributedRevenueMinor: 6800000,
        newCustomersCount: 320,
      },
      {
        id: "cmp-2",
        organization_id: defaultOrgId,
        name: "Google Shopping Brand Search",
        channel: "Google Ads",
        status: "active",
        startDate: "2026-10-01",
        endDate: "2026-10-31",
        adSpendMinor: 850000,
        attributedRevenueMinor: 4650000,
        newCustomersCount: 195,
      },
    ];

    const defaultDiscounts: StoredDiscount[] = [
      {
        id: "disc-1",
        organization_id: defaultOrgId,
        code: "WELCOME15",
        type: "percentage",
        value: 15,
        minPurchaseMinor: 5000,
        usageCount: 142,
        maxUses: 500,
        status: "active",
        expiresAt: "2026-12-31",
      },
      {
        id: "disc-2",
        organization_id: defaultOrgId,
        code: "FREESHIP75",
        type: "free_shipping",
        value: 0,
        minPurchaseMinor: 7500,
        usageCount: 89,
        maxUses: 300,
        status: "active",
        expiresAt: "2026-12-31",
      },
    ];

    const defaultMarketingChannels: StoredMarketingChannel[] = [
      {
        id: "mch-meta-default",
        organization_id: defaultOrgId,
        platform: "meta_ads",
        name: "Acme Meta Ads (IG/FB)",
        account_id: "act_10492038491",
        tracking_mode: "Server CAPI + Pixel",
        utm_source: "instagram",
        utm_medium: "paid_social",
        status: "connected",
        ad_spend_synced_minor: 1450000,
        attributed_revenue_minor: 6800000,
        campaigns_count: 1,
        last_sync_at: "2 mins ago",
        created_at: nowIso,
      },
      {
        id: "mch-google-default",
        organization_id: defaultOrgId,
        platform: "google_ads",
        name: "Acme Google Shopping",
        account_id: "482-910-3341",
        tracking_mode: "Enhanced Conversions + Gtag",
        utm_source: "google",
        utm_medium: "cpc",
        status: "connected",
        ad_spend_synced_minor: 850000,
        attributed_revenue_minor: 4650000,
        campaigns_count: 1,
        last_sync_at: "5 mins ago",
        created_at: nowIso,
      },
    ];

    return {
      organizations: [defaultOrg, secondaryOrg],
      users: demoUsers,
      memberships,
      orders,
      orderDetails: {},
      customers: defaultCustomers,
      products: defaultProducts,
      inventory: defaultInventory,
      inventoryMovements: [],
      locations: defaultLocations,
      bundles: defaultBundles,
      suppliers: defaultSuppliers,
      purchaseOrders: defaultPurchaseOrders,
      returns: defaultReturns,
      supportTickets: defaultSupportTickets,
      ledgerTransactions: defaultLedgerTransactions,
      campaigns: defaultCampaigns,
      marketingChannels: defaultMarketingChannels,
      discounts: defaultDiscounts,
      automationStates: {},
      tasks,
      tickets: [],
      subscriptions,
      apiKeys: defaultApiKeys,
      invitations: [],
      passwordResetTokens: [],
      outboundWebhooks: defaultOutboundWebhooks,
    };
  }

  // -------------------------------------------------------------
  // Organization Operations
  // -------------------------------------------------------------
  public getAllOrganizations(): Organization[] {
    const state = this.ensureLoaded();
    return state.organizations;
  }

  public getOrganizationBySlug(slug: string): Organization | null {
    const state = this.ensureLoaded();
    const cleanSlug = slug.toLowerCase().trim();
    return state.organizations.find((o) => o.slug.toLowerCase() === cleanSlug) || null;
  }

  public getOrganizationById(id: string): Organization | null {
    const state = this.ensureLoaded();
    return state.organizations.find((o) => o.id === id) || null;
  }

  public updateOrganization(
    id: string,
    updates: Partial<
      Pick<Organization, "name" | "default_currency" | "reporting_currency" | "timezone">
    >
  ): Organization | null {
    const state = this.ensureLoaded();
    const org = state.organizations.find((o) => o.id === id);
    if (!org) return null;

    if (updates.name) org.name = updates.name.trim();
    if (updates.default_currency) org.default_currency = updates.default_currency;
    if (updates.reporting_currency) org.reporting_currency = updates.reporting_currency;
    if (updates.timezone) org.timezone = updates.timezone;
    org.updated_at = new Date().toISOString();

    if (updates.name) {
      for (const user of state.users) {
        if (user.organization_id === id) {
          user.organization_name = org.name;
          user.updated_at = org.updated_at;
        }
      }
    }

    this.save();
    return org;
  }

  public getOrganizationByStoreDomain(domain?: string): Organization | null {
    if (!domain) return null;
    const state = this.ensureLoaded();
    const clean = domain.toLowerCase().trim();
    const store = state.stores?.find(
      (s) =>
        s.shop_domain?.toLowerCase() === clean ||
        s.store_url?.toLowerCase().includes(clean) ||
        s.seller_id?.toLowerCase() === clean
    );
    if (!store) return null;
    return state.organizations.find((o) => o.id === store.organization_id) || null;
  }

  public createOrganization(data: {
    name: string;
    slug?: string;
    defaultCurrency?: string;
    timezone?: string;
  }): Organization {
    const state = this.ensureLoaded();
    const nowIso = new Date().toISOString();
    const id = randomBytes(16).toString("hex");
    const baseSlug = (data.slug || data.name)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");

    // Ensure unique slug
    let uniqueSlug = baseSlug || "store";
    let counter = 1;
    while (state.organizations.some((o) => o.slug === uniqueSlug)) {
      uniqueSlug = `${baseSlug}-${counter}`;
      counter++;
    }

    const org: Organization = {
      id,
      organization_id: id,
      name: data.name,
      slug: uniqueSlug,
      default_currency: data.defaultCurrency || "USD",
      reporting_currency: data.defaultCurrency || "USD",
      timezone: data.timezone || "America/New_York (EST)",
      created_at: nowIso,
      updated_at: nowIso,
    };

    state.organizations.push(org);

    // Seed starter onboarding tasks for new organization
    state.tasks.push(
      {
        id: `task-${randomBytes(6).toString("hex")}`,
        organization_id: id,
        title: "Connect your Shopify or WooCommerce store",
        description:
          "Navigate to Integrations and connect your primary sales channel to sync live orders.",
        status: "todo",
        priority: "high",
        team: "Operations",
        created_at: nowIso,
        updated_at: nowIso,
      },
      {
        id: `task-${randomBytes(6).toString("hex")}`,
        organization_id: id,
        title: "Configure warehouse pack station & thermal printer",
        description: "Set default 4x6 label formats and integrate carrier credentials.",
        status: "todo",
        priority: "medium",
        team: "Warehouse",
        created_at: nowIso,
        updated_at: nowIso,
      }
    );

    // Initialize 14-day Growth trial subscription for new tenant
    if (!state.subscriptions) state.subscriptions = {};
    const trialEnd = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
    state.subscriptions[id] = {
      organizationId: id,
      planId: "growth",
      status: "trialing",
      currentPeriodStart: nowIso,
      currentPeriodEnd: trialEnd,
      trialEnd,
      cancelAtPeriodEnd: false,
      gracePeriodEnd: null,
      stripeCustomerId: `cus_${id.slice(0, 10)}`,
      stripeSubscriptionId: `sub_trial_${id.slice(0, 8)}`,
      isReadOnly: false,
    };

    this.save();
    return org;
  }

  // -------------------------------------------------------------
  // User & Authentication Operations
  // -------------------------------------------------------------
  public getUserByEmail(email: string): StoredUser | null {
    const state = this.ensureLoaded();
    const cleanEmail = email.toLowerCase().trim();
    return state.users.find((u) => u.email.toLowerCase() === cleanEmail) || null;
  }

  public getUserById(id: string): StoredUser | null {
    const state = this.ensureLoaded();
    return state.users.find((u) => u.id === id) || null;
  }

  public getUsersByOrganization(organizationId: string): StoredUser[] {
    const state = this.ensureLoaded();
    return state.users.filter((u) => u.organization_id === organizationId);
  }

  public createUser(data: {
    email: string;
    fullName: string;
    password: string;
    role?: UserRole;
    organizationId: string;
    organizationSlug: string;
    organizationName: string;
  }): StoredUser {
    const state = this.ensureLoaded();
    const cleanEmail = data.email.toLowerCase().trim();

    const existing = state.users.find((u) => u.email.toLowerCase() === cleanEmail);
    if (existing) {
      throw new Error(`User with email "${data.email}" already exists.`);
    }

    const nowIso = new Date().toISOString();
    const userId = randomBytes(16).toString("hex");
    const passwordHash = hashPassword(data.password);
    const role = data.role || "owner_admin";

    const newUser: StoredUser = {
      id: userId,
      email: cleanEmail,
      full_name: data.fullName,
      password_hash: passwordHash,
      role,
      organization_id: data.organizationId,
      organization_slug: data.organizationSlug,
      organization_name: data.organizationName,
      is_active: true,
      created_at: nowIso,
      updated_at: nowIso,
    };

    state.users.push(newUser);

    state.memberships.push({
      id: `mem-${randomBytes(6).toString("hex")}`,
      organization_id: data.organizationId,
      user_id: userId,
      role,
      created_at: nowIso,
      updated_at: nowIso,
    });

    this.save();
    return newUser;
  }

  public authenticate(email: string, password: string): StoredUser | null {
    const user = this.getUserByEmail(email);
    if (!user || !user.is_active) return null;

    if (verifyPassword(password, user.password_hash)) {
      return user;
    }

    // Non-production fallback for pre-seeded demo accounts
    if (
      process.env.NODE_ENV !== "production" &&
      password === "password123" &&
      user.email.endsWith("@acmecommerce.com")
    ) {
      return user;
    }

    return null;
  }

  public updateUserPassword(userId: string, newPassword: string): boolean {
    const state = this.ensureLoaded();
    const user = state.users.find((u) => u.id === userId);
    if (!user) return false;
    user.password_hash = hashPassword(newPassword);
    user.updated_at = new Date().toISOString();
    this.save();
    return true;
  }

  // -------------------------------------------------------------
  // Password Reset & Team Invitations
  // -------------------------------------------------------------
  public createPasswordResetToken(email: string): { rawToken: string; user: StoredUser } | null {
    const state = this.ensureLoaded();
    const cleanEmail = email.toLowerCase().trim();
    const user = state.users.find((u) => u.email.toLowerCase() === cleanEmail && u.is_active);
    if (!user) return null;

    if (!state.passwordResetTokens) state.passwordResetTokens = [];

    const rawToken = randomBytes(32).toString("hex");
    const tokenHash = createHash("sha256").update(rawToken, "utf8").digest("hex");
    const now = Date.now();

    // Invalidate previous active tokens for this user
    for (const t of state.passwordResetTokens) {
      if (t.user_id === user.id && !t.used_at) {
        t.used_at = new Date(now).toISOString();
      }
    }

    state.passwordResetTokens.push({
      id: `rst_${randomBytes(6).toString("hex")}`,
      user_id: user.id,
      email: user.email,
      token_hash: tokenHash,
      expires_at: new Date(now + 60 * 60 * 1000).toISOString(), // 1 hour
      used_at: null,
      created_at: new Date(now).toISOString(),
    });

    this.save();
    return { rawToken, user };
  }

  public resetPasswordWithToken(
    rawToken: string,
    newPassword: string
  ): { success: boolean; error?: string } {
    const state = this.ensureLoaded();
    if (!state.passwordResetTokens)
      return { success: false, error: "Invalid or expired reset token." };

    const tokenHash = createHash("sha256").update(rawToken.trim(), "utf8").digest("hex");
    const record = state.passwordResetTokens.find((t) => t.token_hash === tokenHash);
    if (!record || record.used_at) {
      return {
        success: false,
        error: "This password reset link is invalid or has already been used.",
      };
    }
    if (Date.now() > new Date(record.expires_at).getTime()) {
      return {
        success: false,
        error: "This password reset link has expired. Please request a new one.",
      };
    }

    const user = state.users.find((u) => u.id === record.user_id);
    if (!user) {
      return { success: false, error: "Account not found." };
    }

    user.password_hash = hashPassword(newPassword);
    user.updated_at = new Date().toISOString();
    record.used_at = new Date().toISOString();
    this.save();
    return { success: true };
  }

  public getInvitations(organizationId: string): StoredInvitation[] {
    const state = this.ensureLoaded();
    if (!state.invitations) state.invitations = [];
    return state.invitations.filter((i) => i.organization_id === organizationId);
  }

  public createInvitation(data: {
    organizationId: string;
    email: string;
    role: UserRole;
    invitedByEmail: string;
  }): { invitation: StoredInvitation; rawToken: string } {
    const state = this.ensureLoaded();
    if (!state.invitations) state.invitations = [];

    const org = this.getOrganizationById(data.organizationId);
    if (!org) throw new Error("Organization not found");

    const cleanEmail = data.email.toLowerCase().trim();
    const existingMember = state.users.find(
      (u) => u.organization_id === data.organizationId && u.email.toLowerCase() === cleanEmail
    );
    if (existingMember) {
      throw new Error(`User "${data.email}" is already a member of this workspace.`);
    }

    const rawToken = randomBytes(24).toString("hex");
    const tokenHash = createHash("sha256").update(rawToken, "utf8").digest("hex");
    const nowIso = new Date().toISOString();

    const invitation: StoredInvitation = {
      id: `inv_${randomBytes(6).toString("hex")}`,
      organization_id: org.id,
      organization_name: org.name,
      organization_slug: org.slug,
      email: cleanEmail,
      role: data.role,
      token_hash: tokenHash,
      invited_by_email: data.invitedByEmail,
      status: "pending",
      expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      created_at: nowIso,
    };

    state.invitations.unshift(invitation);
    this.save();
    return { invitation, rawToken };
  }

  public getInvitationByToken(rawToken: string): StoredInvitation | null {
    const state = this.ensureLoaded();
    if (!state.invitations || !rawToken) return null;
    const tokenHash = createHash("sha256").update(rawToken.trim(), "utf8").digest("hex");
    const inv = state.invitations.find((i) => i.token_hash === tokenHash);
    if (!inv || inv.status !== "pending" || Date.now() > new Date(inv.expires_at).getTime()) {
      return null;
    }
    return inv;
  }

  public acceptInvitation(
    rawToken: string,
    fullName: string,
    password: string
  ): { user: StoredUser; invitation: StoredInvitation } {
    this.ensureLoaded();
    const inv = this.getInvitationByToken(rawToken);
    if (!inv) {
      throw new Error("Invitation is invalid, revoked, or expired.");
    }

    const existingUser = this.getUserByEmail(inv.email);
    if (existingUser) {
      throw new Error(
        "An account with this email already exists. Sign in with your existing credentials."
      );
    }

    const user = this.createUser({
      email: inv.email,
      fullName,
      password,
      role: inv.role,
      organizationId: inv.organization_id,
      organizationSlug: inv.organization_slug,
      organizationName: inv.organization_name,
    });

    inv.status = "accepted";
    this.save();
    return { user, invitation: inv };
  }

  public revokeInvitation(organizationId: string, invitationId: string): boolean {
    const state = this.ensureLoaded();
    if (!state.invitations) return false;
    const inv = state.invitations.find(
      (i) => i.id === invitationId && i.organization_id === organizationId
    );
    if (!inv) return false;
    inv.status = "revoked";
    this.save();
    return true;
  }

  // -------------------------------------------------------------
  // API Keys & Outbound Webhooks (Tenant Scoped)
  // -------------------------------------------------------------
  public getApiKeys(organizationId: string): StoredApiKey[] {
    const state = this.ensureLoaded();
    if (!state.apiKeys) state.apiKeys = [];
    return state.apiKeys.filter((k) => k.organization_id === organizationId && !k.revoked_at);
  }

  public createApiKey(
    organizationId: string,
    data: { name: string; environment: "live" | "test"; scopes: string[]; rateLimitPerMin?: number }
  ): { rawKey: string; record: StoredApiKey } {
    const state = this.ensureLoaded();
    if (!state.apiKeys) state.apiKeys = [];

    const prefix = data.environment === "live" ? "sf_live_" : "sf_test_";
    const rawKey = `${prefix}${randomBytes(24).toString("hex")}`;
    const hashedKey = createHash("sha256").update(rawKey, "utf8").digest("hex");

    const record: StoredApiKey = {
      id: `key_${randomBytes(6).toString("hex")}`,
      organization_id: organizationId,
      name: data.name.trim(),
      key_prefix: prefix,
      hashed_key: hashedKey,
      preview: `${prefix}...${rawKey.slice(-4)}`,
      scopes: data.scopes,
      rate_limit_per_min: data.rateLimitPerMin ?? (data.environment === "live" ? 120 : 60),
      created_at: new Date().toISOString(),
      revoked_at: null,
    };

    state.apiKeys.unshift(record);
    this.save();
    return { rawKey, record };
  }

  public revokeApiKey(organizationId: string, keyId: string): boolean {
    const state = this.ensureLoaded();
    if (!state.apiKeys) return false;
    const key = state.apiKeys.find((k) => k.id === keyId && k.organization_id === organizationId);
    if (!key) return false;
    key.revoked_at = new Date().toISOString();
    this.save();
    return true;
  }

  public authenticateApiKey(rawKey: string): StoredApiKey | null {
    const state = this.ensureLoaded();
    if (!state.apiKeys || !rawKey) return null;
    const hashed = createHash("sha256").update(rawKey.trim(), "utf8").digest("hex");
    const key = state.apiKeys.find((k) => k.hashed_key === hashed && !k.revoked_at);
    if (!key) return null;
    key.last_used_at = new Date().toISOString();
    return key;
  }

  public getOutboundWebhooks(organizationId: string): StoredOutboundWebhook[] {
    const state = this.ensureLoaded();
    if (!state.outboundWebhooks) state.outboundWebhooks = [];
    return state.outboundWebhooks.filter((w) => w.organization_id === organizationId);
  }

  public createOutboundWebhook(
    organizationId: string,
    data: { targetUrl: string; events: string[]; secret?: string }
  ): StoredOutboundWebhook {
    const state = this.ensureLoaded();
    if (!state.outboundWebhooks) state.outboundWebhooks = [];

    const sub: StoredOutboundWebhook = {
      id: `wh_sub_${randomBytes(6).toString("hex")}`,
      organization_id: organizationId,
      target_url: data.targetUrl,
      secret: data.secret || `whsec_${randomBytes(16).toString("hex")}`,
      subscribed_events: data.events,
      enabled: true,
      created_at: new Date().toISOString(),
    };

    state.outboundWebhooks.unshift(sub);
    this.save();
    return sub;
  }

  public deleteOutboundWebhook(organizationId: string, webhookId: string): boolean {
    const state = this.ensureLoaded();
    if (!state.outboundWebhooks) return false;
    const before = state.outboundWebhooks.length;
    state.outboundWebhooks = state.outboundWebhooks.filter(
      (w) => !(w.id === webhookId && w.organization_id === organizationId)
    );
    if (state.outboundWebhooks.length !== before) {
      this.save();
      return true;
    }
    return false;
  }

  // -------------------------------------------------------------
  // Orders & Multi-Tenant Operations
  // -------------------------------------------------------------
  public getOrders(organizationId: string, limit = 50): Order[] {
    const state = this.ensureLoaded();
    return state.orders.filter((o) => o.organization_id === organizationId).slice(0, limit);
  }

  public createOrder(organizationId: string, orderData: Partial<Order>): Order {
    const state = this.ensureLoaded();
    const nowIso = new Date().toISOString();
    const id = orderData.id || `ord-${randomBytes(6).toString("hex")}`;

    const newOrder: Order = {
      id,
      organization_id: organizationId,
      customer_id: orderData.customer_id || "cust-101",
      order_number: orderData.order_number || `ORD-${Math.floor(10000 + Math.random() * 90000)}`,
      status: orderData.status || "pending_payment",
      currency: orderData.currency || "USD",
      subtotal_minor: orderData.subtotal_minor || 0,
      discount_minor: orderData.discount_minor || 0,
      shipping_minor: orderData.shipping_minor || 0,
      tax_minor: orderData.tax_minor || 0,
      total_minor: orderData.total_minor || 0,
      payment_status: orderData.payment_status || "unpaid",
      fulfillment_status: orderData.fulfillment_status || "unfulfilled",
      risk_level: orderData.risk_level || "low",
      shipping_address: orderData.shipping_address || {},
      billing_address: orderData.billing_address || {},
      tags: orderData.tags || [],
      placed_at: orderData.placed_at || nowIso,
      created_at: nowIso,
      updated_at: nowIso,
    };

    state.orders.unshift(newOrder);

    // Auto-upsert customer profile if email present in address
    const bAddr = (orderData.billing_address || {}) as OrderAddressFields;
    const sAddr = (orderData.shipping_address || {}) as OrderAddressFields;
    const custEmail = bAddr.email || sAddr.email;
    if (custEmail) {
      const existingCust = state.customers.find(
        (c) =>
          c.organization_id === organizationId && c.email.toLowerCase() === custEmail.toLowerCase()
      );
      if (existingCust) {
        existingCust.orders_count += 1;
        existingCust.total_spent_minor += newOrder.total_minor;
        existingCust.updated_at = nowIso;
      } else {
        const nameParts = (bAddr.name || sAddr.name || "Customer").split(" ");
        state.customers.unshift({
          id: `cust-${id.slice(0, 10)}`,
          organization_id: organizationId,
          email: custEmail.toLowerCase(),
          first_name: nameParts[0] || "Customer",
          last_name: nameParts.slice(1).join(" ") || "",
          orders_count: 1,
          total_spent_minor: newOrder.total_minor,
          tags: ["new-buyer"],
          addresses: [
            sAddr.address1
              ? {
                  street1: sAddr.address1,
                  city: sAddr.city || "",
                  state: sAddr.province || "",
                  zip: sAddr.zip || sAddr.postalCode || "",
                  country: sAddr.country || "US",
                  isDefault: true,
                }
              : { street1: "Main St", city: "City", country: "US", isDefault: true },
          ],
          created_at: nowIso,
          updated_at: nowIso,
        });
      }
    }

    this.save();
    return newOrder;
  }

  public getTasks(organizationId: string): Task[] {
    const state = this.ensureLoaded();
    return state.tasks.filter((t) => t.organization_id === organizationId);
  }

  public updateTaskStatus(
    organizationId: string,
    taskId: string,
    status: Task["status"]
  ): Task | null {
    const state = this.ensureLoaded();
    const task = state.tasks.find((t) => t.id === taskId && t.organization_id === organizationId);
    if (!task) return null;

    task.status = status;
    task.updated_at = new Date().toISOString();
    this.save();
    return task;
  }

  // -------------------------------------------------------------
  // Store Integrations Operations
  // -------------------------------------------------------------
  public getStores(organizationId: string): StoreIntegration[] {
    const state = this.ensureLoaded();
    if (!state.stores) state.stores = [];
    return state.stores.filter((s) => s.organization_id === organizationId);
  }

  public createStore(data: {
    organizationId: string;
    platform: StorePlatform;
    name: string;
    storeUrl?: string;
    shopDomain?: string;
    sellerId?: string;
    marketplaceRegion?: string;
    apiKey?: string;
  }): StoreIntegration {
    const state = this.ensureLoaded();
    if (!state.stores) state.stores = [];
    const nowIso = new Date().toISOString();
    const store: StoreIntegration = {
      id: `store-${randomBytes(6).toString("hex")}`,
      organization_id: data.organizationId,
      platform: data.platform,
      name: data.name,
      store_url: data.storeUrl,
      shop_domain: data.shopDomain,
      seller_id: data.sellerId,
      marketplace_region: data.marketplaceRegion,
      api_key: data.apiKey,
      orders_synced_count: 0,
      stock_sync_enabled: !["stripe", "carrier"].includes(data.platform),
      safety_buffer: 0,
      status: "connected",
      created_at: nowIso,
      last_sync_at: "Just now",
    };
    state.stores.push(store);
    this.save();
    return store;
  }

  public recordStoreSync(
    organizationId: string,
    storeId: string,
    newOrdersCount: number
  ): StoreIntegration | null {
    const state = this.ensureLoaded();
    if (!state.stores) return null;
    const store = state.stores.find(
      (s) => s.id === storeId && s.organization_id === organizationId
    );
    if (!store) return null;
    store.orders_synced_count = (store.orders_synced_count || 0) + newOrdersCount;
    store.last_sync_at = "Just now";
    this.save();
    return store;
  }

  public deleteStore(storeId: string, organizationId: string): boolean {
    const state = this.ensureLoaded();
    if (!state.stores) return false;
    const initialLen = state.stores.length;
    state.stores = state.stores.filter(
      (s) => !(s.id === storeId && s.organization_id === organizationId)
    );
    if (state.stores.length !== initialLen) {
      this.save();
      return true;
    }
    return false;
  }

  private getStockProtocolLabel(platform: StorePlatform): string {
    const map: Record<StorePlatform, string> = {
      amazon: "SP-API Feeds Inventory v2",
      flipkart: "Flipkart Seller Hub Listings v3",
      meesho: "Meesho Supplier Stock Sync",
      myntra: "Myntra PPMP Inventory API",
      ajio: "AJIO Seller Inventory API",
      nykaa: "Nykaa Merchant Stock Feed",
      ebay: "eBay Inventory API (bulkUpdate)",
      etsy: "Etsy Open API v3 Listings",
      walmart: "Walmart Marketplace Inventory v3",
      tiktok_shop: "TikTok Shop Stock Sync API",
      shopify: "Shopify InventoryLevel GraphQL",
      woocommerce: "WooCommerce REST Products Batch",
      stripe: "Payment Gateway",
      carrier: "Shipping Aggregator",
    };
    return map[platform] || "Channel Inventory Push";
  }

  private enqueueStockBroadcast(
    state: DatabaseState,
    organizationId: string,
    updates: Array<{ sku: string; available: number }>,
    triggerSource: string,
    onlyStoreId?: string
  ): StoredStockSyncEvent[] {
    if (!updates.length || !state.stores?.length) return [];

    const targets = state.stores.filter(
      (s) =>
        s.organization_id === organizationId &&
        s.status === "connected" &&
        s.stock_sync_enabled !== false &&
        !["stripe", "carrier"].includes(s.platform) &&
        (!onlyStoreId || s.id === onlyStoreId)
    );
    if (targets.length === 0) return [];

    if (!state.stockSyncEvents) state.stockSyncEvents = [];
    const outageActive = Boolean(state.stockSyncOutageOrgs?.[organizationId]);
    const nowIso = new Date().toISOString();

    const deduped = new Map<string, number>();
    for (const u of updates) {
      deduped.set(u.sku, Math.max(0, Math.floor(u.available)));
    }

    const created: StoredStockSyncEvent[] = [];
    for (const [sku, avail] of deduped.entries()) {
      for (const store of targets) {
        const buffer = Math.max(0, Math.floor(store.safety_buffer || 0));
        const pushed = Math.max(0, avail - buffer);
        const ev: StoredStockSyncEvent = {
          id: `stk-${randomBytes(5).toString("hex")}`,
          organization_id: organizationId,
          store_id: store.id,
          store_name: store.name,
          platform: store.platform,
          protocol: this.getStockProtocolLabel(store.platform),
          sku,
          warehouse_available: avail,
          safety_buffer: buffer,
          pushed_quantity: pushed,
          trigger_source: triggerSource,
          status: outageActive ? "queued_retry" : "synced",
          attempt_count: 1,
          created_at: nowIso,
          ...(outageActive ? {} : { synced_at: nowIso }),
        };
        created.push(ev);
        if (!outageActive) {
          store.last_sync_at = "Just now";
        }
      }
    }

    if (created.length > 0) {
      state.stockSyncEvents = [...created, ...state.stockSyncEvents].slice(0, 600);
    }
    return created;
  }

  public getStockSyncEvents(organizationId: string, limit = 100): StoredStockSyncEvent[] {
    const state = this.ensureLoaded();
    if (!state.stockSyncEvents) state.stockSyncEvents = [];
    return state.stockSyncEvents
      .filter((e) => e.organization_id === organizationId)
      .slice(0, limit);
  }

  public updateStoreSyncSettings(
    organizationId: string,
    storeId: string,
    settings: { stockSyncEnabled?: boolean; safetyBuffer?: number }
  ): StoreIntegration | null {
    const state = this.ensureLoaded();
    if (!state.stores) return null;
    const store = state.stores.find(
      (s) => s.id === storeId && s.organization_id === organizationId
    );
    if (!store) return null;
    if (settings.stockSyncEnabled !== undefined) {
      store.stock_sync_enabled = settings.stockSyncEnabled;
    }
    if (settings.safetyBuffer !== undefined) {
      store.safety_buffer = Math.max(0, Math.floor(settings.safetyBuffer));
    }
    this.save();
    return store;
  }

  public broadcastAllSkusToChannels(
    organizationId: string,
    storeId?: string
  ): StoredStockSyncEvent[] {
    const state = this.ensureLoaded();
    const orgInventory = state.inventory.filter((i) => i.organization_id === organizationId);
    const created = this.enqueueStockBroadcast(
      state,
      organizationId,
      orgInventory.map((i) => ({ sku: i.sku, available: i.available })),
      "Manual Full Catalog Sync",
      storeId
    );
    if (created.length > 0) {
      this.save();
    }
    return created;
  }

  public retryStockSyncEvents(
    organizationId: string,
    eventId?: string
  ): { flushedCount: number; remainingQueued: number } {
    const state = this.ensureLoaded();
    if (!state.stockSyncEvents) state.stockSyncEvents = [];
    const outageActive = Boolean(state.stockSyncOutageOrgs?.[organizationId]);
    if (outageActive) {
      const remainingQueued = state.stockSyncEvents.filter(
        (e) => e.organization_id === organizationId && e.status === "queued_retry"
      ).length;
      return { flushedCount: 0, remainingQueued };
    }

    const nowIso = new Date().toISOString();
    let flushedCount = 0;
    for (const ev of state.stockSyncEvents) {
      if (
        ev.organization_id === organizationId &&
        ev.status === "queued_retry" &&
        (!eventId || ev.id === eventId)
      ) {
        ev.status = "synced";
        ev.attempt_count += 1;
        ev.synced_at = nowIso;
        flushedCount += 1;
      }
    }
    if (flushedCount > 0) {
      this.save();
    }
    const remainingQueued = state.stockSyncEvents.filter(
      (e) => e.organization_id === organizationId && e.status === "queued_retry"
    ).length;
    return { flushedCount, remainingQueued };
  }

  public getChannelStockOutage(organizationId: string): boolean {
    const state = this.ensureLoaded();
    return Boolean(state.stockSyncOutageOrgs?.[organizationId]);
  }

  public setChannelStockOutage(
    organizationId: string,
    active: boolean
  ): { outageActive: boolean; flushedCount: number } {
    const state = this.ensureLoaded();
    if (!state.stockSyncOutageOrgs) state.stockSyncOutageOrgs = {};
    state.stockSyncOutageOrgs[organizationId] = active;
    let flushedCount = 0;
    if (!active) {
      const res = this.retryStockSyncEvents(organizationId);
      flushedCount = res.flushedCount;
    }
    this.save();
    return { outageActive: active, flushedCount };
  }

  // -------------------------------------------------------------
  // Subscription & Billing Operations
  // -------------------------------------------------------------
  public getSubscription(organizationId: string): TenantSubscription {
    const state = this.ensureLoaded();
    if (!state.subscriptions) state.subscriptions = {};
    if (!state.subscriptions[organizationId]) {
      const now = new Date();
      const periodEnd = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
      state.subscriptions[organizationId] = {
        organizationId,
        planId: "growth",
        status: "active",
        currentPeriodStart: now.toISOString(),
        currentPeriodEnd: periodEnd.toISOString(),
        trialEnd: null,
        cancelAtPeriodEnd: false,
        gracePeriodEnd: null,
        stripeCustomerId: `cus_${organizationId.slice(0, 10)}`,
        stripeSubscriptionId: `sub_growth_${organizationId.slice(0, 8)}`,
        isReadOnly: false,
      };
      this.save();
    }
    return state.subscriptions[organizationId];
  }

  public updateSubscription(
    organizationId: string,
    updates: Partial<TenantSubscription>
  ): TenantSubscription {
    const current = this.getSubscription(organizationId);
    const updated: TenantSubscription = { ...current, ...updates };
    const state = this.ensureLoaded();
    if (!state.subscriptions) state.subscriptions = {};
    state.subscriptions[organizationId] = updated;
    this.save();
    return updated;
  }

  // -------------------------------------------------------------
  // Catalog & Products Operations
  // -------------------------------------------------------------
  public getProducts(organizationId: string): StoredProduct[] {
    const state = this.ensureLoaded();
    return state.products.filter((p) => p.organization_id === organizationId);
  }

  public createProduct(organizationId: string, data: Partial<StoredProduct>): StoredProduct {
    const state = this.ensureLoaded();
    const nowIso = new Date().toISOString();
    const id = data.id || `prod_${Date.now()}_${randomBytes(4).toString("hex")}`;
    const onHand = data.on_hand ?? data.available ?? 0;
    const committed = data.committed ?? 0;
    const available = Math.max(0, onHand - committed);

    const product: StoredProduct = {
      id,
      organization_id: organizationId,
      title: data.title || "Untitled Product",
      sku: (data.sku || `SKU-${Date.now()}`).toUpperCase(),
      vendor: data.vendor || "In-House",
      product_type: data.product_type || "General",
      status: data.status || "active",
      price_minor: data.price_minor ?? 0,
      cost_minor: data.cost_minor ?? 0,
      on_hand: onHand,
      committed,
      available,
      reorder_point: data.reorder_point ?? 15,
      tags: data.tags || [],
      created_at: nowIso,
      updated_at: nowIso,
    };

    state.products.unshift(product);

    // Sync inventory record automatically
    const existingInv = state.inventory.find(
      (inv) => inv.organization_id === organizationId && inv.sku === product.sku
    );
    if (!existingInv) {
      state.inventory.unshift({
        id: `inv-${product.id}`,
        organization_id: organizationId,
        sku: product.sku,
        title: product.title,
        location_name: "East Coast DC",
        bin_location: "A-01-01",
        on_hand: onHand,
        committed,
        available,
        incoming: 0,
        reorder_point: product.reorder_point ?? 15,
        days_of_stock: available > 0 ? 30 : 0,
        status: available === 0 ? "out" : available < 15 ? "low" : "ok",
        created_at: nowIso,
        updated_at: nowIso,
      });
    }

    this.save();
    return product;
  }

  public archiveProducts(organizationId: string, productIds: string[]): number {
    const state = this.ensureLoaded();
    const idSet = new Set(productIds);
    const nowIso = new Date().toISOString();
    let updatedCount = 0;
    for (const p of state.products) {
      if (p.organization_id === organizationId && (idSet.has(p.id) || idSet.has(p.sku))) {
        p.status = "archived";
        p.updated_at = nowIso;
        updatedCount++;
      }
    }
    if (updatedCount > 0) {
      this.save();
    }
    return updatedCount;
  }

  // -------------------------------------------------------------
  // Inventory Operations
  // -------------------------------------------------------------
  public getInventory(organizationId: string): StoredInventoryItem[] {
    const state = this.ensureLoaded();
    return state.inventory.filter((i) => i.organization_id === organizationId);
  }

  public adjustInventory(
    organizationId: string,
    sku: string,
    quantityDelta: number,
    reason: string
  ): StoredInventoryItem | null {
    const state = this.ensureLoaded();
    const cleanSku = sku.toUpperCase().trim();
    const item = state.inventory.find(
      (i) => i.organization_id === organizationId && i.sku.toUpperCase() === cleanSku
    );
    if (!item) return null;

    item.on_hand = Math.max(0, item.on_hand + quantityDelta);
    item.available = Math.max(0, item.on_hand - item.committed);
    item.days_of_stock = item.available > 0 ? Math.round(item.available * 0.75) : 0;
    if (item.available === 0) item.status = "out";
    else if (item.available < item.reorder_point) item.status = "low";
    else if (item.available > 100) item.status = "overstock";
    else item.status = "ok";
    item.updated_at = new Date().toISOString();

    // Also update product on_hand & available
    const prod = state.products.find(
      (p) => p.organization_id === organizationId && p.sku.toUpperCase() === cleanSku
    );
    if (prod) {
      prod.on_hand = item.on_hand;
      prod.available = item.available;
      prod.updated_at = item.updated_at;
    }

    this.enqueueStockBroadcast(
      state,
      organizationId,
      [{ sku: item.sku, available: item.available }],
      `Inventory ${reason}`
    );

    this.save();
    return item;
  }

  // -------------------------------------------------------------
  // Customer CRM Operations
  // -------------------------------------------------------------
  public getCustomers(organizationId: string): StoredCustomer[] {
    const state = this.ensureLoaded();
    return state.customers.filter((c) => c.organization_id === organizationId);
  }

  public upsertCustomer(
    organizationId: string,
    data: Partial<StoredCustomer> & { email: string }
  ): StoredCustomer {
    const state = this.ensureLoaded();
    const cleanEmail = data.email.toLowerCase().trim();
    let cust = state.customers.find(
      (c) => c.organization_id === organizationId && c.email.toLowerCase() === cleanEmail
    );
    const nowIso = new Date().toISOString();

    if (!cust) {
      cust = {
        id: `cust-${Date.now()}_${randomBytes(4).toString("hex")}`,
        organization_id: organizationId,
        email: cleanEmail,
        first_name: data.first_name || "",
        last_name: data.last_name || "",
        phone: data.phone,
        orders_count: data.orders_count || 1,
        total_spent_minor: data.total_spent_minor || 0,
        tags: data.tags || [],
        addresses: data.addresses || [],
        created_at: nowIso,
        updated_at: nowIso,
      };
      state.customers.unshift(cust);
    } else {
      if (data.first_name) cust.first_name = data.first_name;
      if (data.last_name) cust.last_name = data.last_name;
      if (data.phone) cust.phone = data.phone;
      if (data.orders_count !== undefined) cust.orders_count = data.orders_count;
      if (data.total_spent_minor !== undefined) cust.total_spent_minor = data.total_spent_minor;
      if (data.tags) cust.tags = Array.from(new Set([...cust.tags, ...data.tags]));
      cust.updated_at = nowIso;
    }

    this.save();
    return cust;
  }

  public getCustomerById(organizationId: string, idOrEmail: string): StoredCustomer | null {
    const state = this.ensureLoaded();
    const clean = idOrEmail.trim().toLowerCase();
    return (
      state.customers.find(
        (c) =>
          c.organization_id === organizationId &&
          (c.id === idOrEmail || c.email.toLowerCase() === clean)
      ) || null
    );
  }

  public mergeCustomers(
    organizationId: string,
    primaryId: string,
    secondaryId: string
  ): { mergedPrimary: StoredCustomer; removedId: string } | null {
    const state = this.ensureLoaded();
    if (primaryId === secondaryId) return null;
    const primary = state.customers.find(
      (c) => c.organization_id === organizationId && c.id === primaryId
    );
    const secondary = state.customers.find(
      (c) => c.organization_id === organizationId && c.id === secondaryId
    );
    if (!primary || !secondary) return null;

    const nowIso = new Date().toISOString();
    primary.orders_count = (primary.orders_count || 0) + (secondary.orders_count || 0);
    primary.total_spent_minor =
      (primary.total_spent_minor || 0) + (secondary.total_spent_minor || 0);
    primary.tags = Array.from(
      new Set([...(primary.tags || []), ...(secondary.tags || []), "merged"])
    );
    if (!primary.phone && secondary.phone) primary.phone = secondary.phone;
    if (secondary.addresses?.length) {
      primary.addresses = [...(primary.addresses || []), ...secondary.addresses];
    }
    primary.updated_at = nowIso;

    // Reassign orders linked to secondary customer email/id
    for (const o of state.orders) {
      if (o.organization_id !== organizationId) continue;
      const bAddr = (o.billing_address || {}) as Record<string, string>;
      const sAddr = (o.shipping_address || {}) as Record<string, string>;
      if (
        o.customer_id === secondary.id ||
        bAddr.email?.toLowerCase() === secondary.email.toLowerCase() ||
        sAddr.email?.toLowerCase() === secondary.email.toLowerCase()
      ) {
        o.customer_id = primary.id;
      }
    }

    state.customers = state.customers.filter(
      (c) => !(c.organization_id === organizationId && c.id === secondary.id)
    );
    this.save();
    return { mergedPrimary: primary, removedId: secondary.id };
  }

  public updateCustomerMarketingOptOut(
    organizationId: string,
    customerId: string,
    marketingOptOut: boolean
  ): StoredCustomer | null {
    this.ensureLoaded();
    const cust = this.getCustomerById(organizationId, customerId);
    if (!cust) return null;
    cust.marketing_opt_out = marketingOptOut;
    cust.updated_at = new Date().toISOString();
    this.save();
    return cust;
  }

  public eraseCustomerPii(
    organizationId: string,
    customerIdOrEmail: string,
    _reason: string
  ): {
    erasedCustomerId: string;
    redactedOrders: number;
    redactedTickets: number;
    erasedAtIso: string;
  } | null {
    const state = this.ensureLoaded();
    const cust = this.getCustomerById(organizationId, customerIdOrEmail);
    if (!cust) return null;

    const origEmail = cust.email.toLowerCase();
    const nowIso = new Date().toISOString();
    const redactedToken = `redacted+${cust.id}@erased.invalid`;

    cust.email = redactedToken;
    cust.first_name = "[REDACTED]";
    cust.last_name = "[GDPR]";
    cust.phone = undefined;
    cust.addresses = [];
    cust.tags = ["gdpr_erased"];
    cust.marketing_opt_out = true;
    cust.updated_at = nowIso;

    let redactedOrders = 0;
    for (const o of state.orders) {
      if (o.organization_id !== organizationId) continue;
      const sAddr = (o.shipping_address || {}) as OrderAddressFields;
      const bAddr = (o.billing_address || {}) as OrderAddressFields;
      const matches =
        o.customer_id === cust.id ||
        String(sAddr.email || "").toLowerCase() === origEmail ||
        String(bAddr.email || "").toLowerCase() === origEmail;
      if (matches) {
        o.shipping_address = {
          city: sAddr.city || "Redacted",
          country: sAddr.country || "US",
          name: "[REDACTED]",
        };
        o.billing_address = { email: redactedToken, name: "[REDACTED]" };
        o.updated_at = nowIso;
        redactedOrders++;
      }
    }

    let redactedTickets = 0;
    for (const t of state.supportTickets || []) {
      if (t.organization_id !== organizationId) continue;
      if (t.customerEmail?.toLowerCase() === origEmail) {
        t.customerName = "[REDACTED]";
        t.customerEmail = redactedToken;
        redactedTickets++;
      }
    }

    this.save();
    return {
      erasedCustomerId: cust.id,
      redactedOrders,
      redactedTickets,
      erasedAtIso: nowIso,
    };
  }

  public getNotifications(
    organizationId: string,
    orgSlug: string
  ): Array<{
    id: string;
    category: "orders" | "inventory" | "fulfillment" | "system";
    title: string;
    message: string;
    timestamp: string;
    read: boolean;
    actionUrl: string;
  }> {
    const state = this.ensureLoaded();
    const readIds = new Set(state.readNotificationIds?.[organizationId] || []);
    const items: Array<{
      id: string;
      category: "orders" | "inventory" | "fulfillment" | "system";
      title: string;
      message: string;
      timestamp: string;
      read: boolean;
      actionUrl: string;
    }> = [];

    const orgOrders = state.orders.filter((o) => o.organization_id === organizationId);
    const waitingOrders = orgOrders.filter((o) =>
      ["paid", "ready_to_pack", "unfulfilled"].includes(o.status)
    );
    if (waitingOrders.length > 0) {
      const id = `notif-fulfill-${waitingOrders.length}`;
      items.push({
        id,
        category: "fulfillment",
        title: `${waitingOrders.length} Order${waitingOrders.length === 1 ? "" : "s"} Ready to Pack`,
        message: `Latest unfulfilled order ${waitingOrders[0].order_number} is waiting for warehouse dispatch.`,
        timestamp: waitingOrders[0].placed_at || "Recent",
        read: readIds.has(id),
        actionUrl: `/${orgSlug}/fulfillment`,
      });
    }

    const lowInv = state.inventory.filter(
      (i) => i.organization_id === organizationId && (i.status === "low" || i.status === "out")
    );
    for (const inv of lowInv.slice(0, 3)) {
      const id = `notif-inv-${inv.sku}-${inv.available}`;
      items.push({
        id,
        category: "inventory",
        title: `${inv.available === 0 ? "Stockout" : "Low Stock Alert"}: ${inv.sku}`,
        message: `${inv.title} has ${inv.available} unit(s) available (reorder point: ${inv.reorder_point}).`,
        timestamp: inv.updated_at || "Recent",
        read: readIds.has(id),
        actionUrl: `/${orgSlug}/inventory`,
      });
    }

    const highOrders = orgOrders.filter((o) => o.total_minor >= 20000).slice(0, 2);
    for (const ord of highOrders) {
      const id = `notif-ord-${ord.id}`;
      items.push({
        id,
        category: "orders",
        title: `Order Received: ${ord.order_number}`,
        message: `Order total ${(ord.total_minor / 100).toFixed(2)} ${ord.currency} (${ord.status.replace("_", " ")}).`,
        timestamp: ord.placed_at || "Recent",
        read: readIds.has(id),
        actionUrl: `/${orgSlug}/orders/${ord.id}`,
      });
    }

    const queuedSyncs = (state.stockSyncEvents || []).filter(
      (e) => e.organization_id === organizationId && e.status === "queued_retry"
    );
    if (queuedSyncs.length > 0) {
      const id = `notif-sync-queue-${queuedSyncs.length}`;
      items.push({
        id,
        category: "system",
        title: `${queuedSyncs.length} Buffered Stock Sync Update(s)`,
        message: `Channel stock pushes are queued for retry in Integrations.`,
        timestamp: queuedSyncs[0].created_at,
        read: readIds.has(id),
        actionUrl: `/${orgSlug}/integrations`,
      });
    }

    if (items.length === 0) {
      const id = "notif-sys-healthy";
      items.push({
        id,
        category: "system",
        title: "All Workspace Operations Healthy",
        message: "Zero low-stock alerts, queued retries, or overdue fulfillment holds.",
        timestamp: new Date().toISOString(),
        read: readIds.has(id),
        actionUrl: `/${orgSlug}/today`,
      });
    }

    return items;
  }

  public markNotificationsRead(
    organizationId: string,
    orgSlug: string,
    opts: { notificationId?: string; markAll?: boolean }
  ): void {
    const state = this.ensureLoaded();
    if (!state.readNotificationIds) state.readNotificationIds = {};
    const existing = new Set(state.readNotificationIds[organizationId] || []);

    if (opts.markAll) {
      const current = this.getNotifications(organizationId, orgSlug);
      for (const n of current) existing.add(n.id);
    } else if (opts.notificationId) {
      existing.add(opts.notificationId);
    }

    state.readNotificationIds[organizationId] = Array.from(existing);
    this.save();
  }

  public getUsageMetrics(organizationId: string): {
    monthlyOrdersUsed: number;
    activeSkusCount: number;
    teamSeatsUsed: number;
  } {
    const state = this.ensureLoaded();
    const ordersCount = state.orders.filter((o) => o.organization_id === organizationId).length;
    const skusCount = state.inventory.filter((i) => i.organization_id === organizationId).length;
    const seatsCount = state.users.filter((u) => u.organization_id === organizationId).length || 1;
    return {
      monthlyOrdersUsed: ordersCount,
      activeSkusCount: skusCount,
      teamSeatsUsed: seatsCount,
    };
  }

  // -------------------------------------------------------------
  // Rich Order Details, Transitions, Fulfillment & Closed-Loop Ops
  // -------------------------------------------------------------
  public getOrderMetadata(organizationId: string, order: Order): StoredOrderMetadata {
    const state = this.ensureLoaded();
    if (!state.orderDetails) state.orderDetails = {};

    const existing = state.orderDetails[order.id];
    if (existing && existing.organization_id === organizationId) {
      return existing;
    }

    const orgProducts = this.getProducts(organizationId);
    const primaryProd = orgProducts[0];
    const secondaryProd = orgProducts[1];
    const sAddr = (order.shipping_address || {}) as OrderAddressFields;

    const defaultLines: StoredOrderLineItem[] = primaryProd
      ? [
          {
            id: `line-${order.id}-1`,
            sku: primaryProd.sku,
            title: primaryProd.title,
            variantTitle: "Standard",
            quantity: 1,
            fulfilledQuantity: order.fulfillment_status === "fulfilled" ? 1 : 0,
            returnedQuantity: 0,
            unitPriceMinor: order.subtotal_minor || primaryProd.price_minor,
            totalPriceMinor: order.subtotal_minor || primaryProd.price_minor,
            costMinor: primaryProd.cost_minor,
            barcode: `890${primaryProd.sku.slice(0, 6)}`,
          },
        ]
      : secondaryProd
        ? [
            {
              id: `line-${order.id}-1`,
              sku: secondaryProd.sku,
              title: secondaryProd.title,
              quantity: 1,
              fulfilledQuantity: 0,
              returnedQuantity: 0,
              unitPriceMinor: order.subtotal_minor || secondaryProd.price_minor,
              totalPriceMinor: order.subtotal_minor || secondaryProd.price_minor,
              costMinor: secondaryProd.cost_minor,
            },
          ]
        : [];

    const estCogs = defaultLines.reduce(
      (sum, l) => sum + (l.costMinor ?? Math.round(l.unitPriceMinor * 0.35)) * l.quantity,
      0
    );

    const meta: StoredOrderMetadata = {
      order_id: order.id,
      organization_id: organizationId,
      channel: sAddr.channel || "Direct Storefront",
      location_name: "East Coast DC",
      payment_terms: "due_on_receipt",
      shipping_cost_minor: order.shipping_minor || 750,
      payment_fee_minor: Math.round(order.total_minor * 0.029) + 30,
      cogs_minor: estCogs,
      refunded_minor: 0,
      lines: defaultLines,
      timeline: [
        {
          id: `ev-${order.id}-1`,
          event: `Order ${order.order_number} created`,
          time: order.placed_at,
          user: "System",
        },
      ],
      internalNotes: [],
      shipments: [],
    };

    return meta;
  }

  public getOrderWithDetails(organizationId: string, idOrNumber: string) {
    const state = this.ensureLoaded();
    const order = state.orders.find(
      (o) =>
        o.organization_id === organizationId &&
        (o.id === idOrNumber || o.order_number.toLowerCase() === idOrNumber.toLowerCase())
    );
    if (!order) return null;

    const meta = this.getOrderMetadata(organizationId, order);
    const sAddr = (order.shipping_address || {}) as OrderAddressFields;
    const bAddr = (order.billing_address || {}) as OrderAddressFields;
    const cust = state.customers.find(
      (c) =>
        c.organization_id === organizationId &&
        (c.id === order.customer_id ||
          (bAddr.email && c.email.toLowerCase() === String(bAddr.email).toLowerCase()))
    );

    const custName = cust
      ? `${cust.first_name} ${cust.last_name}`.trim()
      : sAddr.name || `${sAddr.firstName || ""} ${sAddr.lastName || ""}`.trim() || "Guest Customer";

    return {
      order,
      meta,
      customer: {
        id: cust?.id || order.customer_id,
        name: custName,
        email: cust?.email || bAddr.email || sAddr.email || "customer@example.com",
        phone: cust?.phone || "+1 (555) 010-0000",
        totalSpentMinor: cust?.total_spent_minor ?? order.total_minor,
        ordersCount: cust?.orders_count ?? 1,
      },
    };
  }

  public saveOrderMetadata(
    organizationId: string,
    orderId: string,
    updater: (meta: StoredOrderMetadata, order: Order) => void
  ): { order: Order; meta: StoredOrderMetadata } | null {
    const state = this.ensureLoaded();
    const order = state.orders.find(
      (o) =>
        o.organization_id === organizationId &&
        (o.id === orderId || o.order_number.toLowerCase() === orderId.toLowerCase())
    );
    if (!order) return null;

    if (!state.orderDetails) state.orderDetails = {};
    const meta = this.getOrderMetadata(organizationId, order);
    updater(meta, order);
    order.updated_at = new Date().toISOString();
    state.orderDetails[order.id] = meta;
    this.save();
    return { order, meta };
  }

  public commitOrderInventoryAndLedger(
    organizationId: string,
    order: Order,
    lines: StoredOrderLineItem[],
    channel = "Direct Storefront",
    locationName = "East Coast DC",
    paymentTerms: "due_on_receipt" | "net_15" | "net_30" = "due_on_receipt"
  ) {
    const state = this.ensureLoaded();
    if (!state.orderDetails) state.orderDetails = {};
    if (!state.inventoryMovements) state.inventoryMovements = [];
    if (!state.ledgerTransactions) state.ledgerTransactions = [];

    let totalCogs = 0;
    const broadcastTargets: Array<{ sku: string; available: number }> = [];
    for (const line of lines) {
      // Expand bundle if SKU matches a configured bundle
      const bundle = (state.bundles || []).find(
        (b) => b.organization_id === organizationId && b.bundle_sku === line.sku
      );
      const skuTargets = bundle
        ? bundle.components.map((c) => ({ sku: c.sku, qty: c.qtyPerBundle * line.quantity }))
        : [{ sku: line.sku, qty: line.quantity }];

      for (const target of skuTargets) {
        const targetSkuUpper = target.sku.toUpperCase().trim();
        const inv = state.inventory.find(
          (i) => i.organization_id === organizationId && i.sku.toUpperCase() === targetSkuUpper
        );
        if (inv) {
          inv.committed += target.qty;
          inv.available = Math.max(0, inv.on_hand - inv.committed);
          inv.status =
            inv.available === 0 ? "out" : inv.available < inv.reorder_point ? "low" : "ok";
          inv.updated_at = new Date().toISOString();
          broadcastTargets.push({ sku: inv.sku, available: inv.available });
        }
        const prod = state.products.find(
          (p) => p.organization_id === organizationId && p.sku.toUpperCase() === targetSkuUpper
        );
        if (prod) {
          prod.committed += target.qty;
          prod.available = Math.max(0, prod.on_hand - prod.committed);
          totalCogs += prod.cost_minor * target.qty;
        }
      }
    }

    this.enqueueStockBroadcast(
      state,
      organizationId,
      broadcastTargets,
      `${channel} (${order.order_number})`
    );

    const paymentFee =
      paymentTerms === "due_on_receipt" ? Math.round(order.total_minor * 0.029) + 30 : 0;

    state.orderDetails[order.id] = {
      order_id: order.id,
      organization_id: organizationId,
      channel,
      location_name: locationName,
      payment_terms: paymentTerms,
      shipping_cost_minor: order.shipping_minor,
      payment_fee_minor: paymentFee,
      cogs_minor: totalCogs,
      refunded_minor: 0,
      lines,
      timeline: [
        {
          id: `ev-${Date.now()}-1`,
          event: `Order ${order.order_number} placed via ${channel}`,
          time: order.placed_at,
          user: "System",
        },
        {
          id: `ev-${Date.now()}-2`,
          event: `Inventory committed at ${locationName}`,
          time: new Date().toISOString(),
          user: "Inventory Engine",
        },
      ],
      internalNotes: [],
      shipments: [],
    };

    if (order.total_minor > 0) {
      state.ledgerTransactions.unshift({
        id: `tx-rev-${order.id}`,
        organization_id: organizationId,
        entryNumber: `JE-${order.order_number}`,
        occurredAtIso: new Date().toISOString(),
        description: `Order Revenue (${order.order_number} · ${channel})`,
        category: "revenue",
        lines: [
          {
            accountId: "101",
            accountName: "Stripe Settlement Account",
            debitMinor: order.total_minor,
            creditMinor: 0,
          },
          {
            accountId: "401",
            accountName: "Product Sales Revenue",
            debitMinor: 0,
            creditMinor: order.total_minor,
          },
        ],
      });
    }

    this.save();
  }

  public completeOrderShipment(
    organizationId: string,
    idOrNumber: string,
    shipment: {
      id: string;
      carrier: string;
      service: string;
      trackingNumber: string;
      labelUrl: string;
      costMinor: number;
      actorName?: string;
    }
  ) {
    const state = this.ensureLoaded();
    const order = state.orders.find(
      (o) =>
        o.organization_id === organizationId &&
        (o.id === idOrNumber || o.order_number.toLowerCase() === idOrNumber.toLowerCase())
    );
    if (!order) return null;

    if (!state.orderDetails) state.orderDetails = {};
    if (!state.inventoryMovements) state.inventoryMovements = [];
    if (!state.ledgerTransactions) state.ledgerTransactions = [];

    const meta = this.getOrderMetadata(organizationId, order);
    const nowIso = new Date().toISOString();

    // Mark order shipped & deduct committed + on_hand inventory
    order.status = "shipped";
    order.fulfillment_status = "fulfilled";
    order.updated_at = nowIso;

    meta.carrier = shipment.carrier;
    meta.service_name = shipment.service;
    meta.tracking_number = shipment.trackingNumber;
    meta.label_url = shipment.labelUrl;
    meta.shipping_cost_minor = shipment.costMinor;

    for (const line of meta.lines) {
      const remaining = Math.max(0, line.quantity - line.fulfilledQuantity);
      if (remaining > 0) {
        line.fulfilledQuantity += remaining;
        const bundle = (state.bundles || []).find(
          (b) => b.organization_id === organizationId && b.bundle_sku === line.sku
        );
        const skuTargets = bundle
          ? bundle.components.map((c) => ({ sku: c.sku, qty: c.qtyPerBundle * remaining }))
          : [{ sku: line.sku, qty: remaining }];

        for (const target of skuTargets) {
          const inv = state.inventory.find(
            (i) => i.organization_id === organizationId && i.sku === target.sku
          );
          if (inv) {
            inv.on_hand = Math.max(0, inv.on_hand - target.qty);
            inv.committed = Math.max(0, inv.committed - target.qty);
            inv.available = Math.max(0, inv.on_hand - inv.committed);
            inv.status =
              inv.available === 0 ? "out" : inv.available < inv.reorder_point ? "low" : "ok";
            inv.updated_at = nowIso;
          }
          const prod = state.products.find(
            (p) => p.organization_id === organizationId && p.sku === target.sku
          );
          if (prod) {
            prod.on_hand = Math.max(0, prod.on_hand - target.qty);
            prod.committed = Math.max(0, prod.committed - target.qty);
            prod.available = Math.max(0, prod.on_hand - prod.committed);
          }

          state.inventoryMovements.unshift({
            id: `mov_${randomBytes(6).toString("hex")}`,
            organization_id: organizationId,
            sku: target.sku,
            location_name: meta.location_name || "East Coast DC",
            quantity_delta: -target.qty,
            reason: "sale",
            reference_type: "order",
            reference_id: order.order_number,
            notes: `Shipped via ${shipment.carrier} (${shipment.trackingNumber})`,
            created_at: nowIso,
          });
        }
      }
    }

    meta.shipments.unshift({
      ...shipment,
      lines: meta.lines.map((l) => ({ sku: l.sku, quantity: l.quantity })),
      createdAt: nowIso,
    });
    meta.timeline.unshift({
      id: `ev-${Date.now()}`,
      event: `Shipped via ${shipment.carrier} ${shipment.service} (Tracking ${shipment.trackingNumber})`,
      time: "Just now",
      user: shipment.actorName || "Pack Station",
    });
    state.orderDetails[order.id] = meta;

    // Auto-record shipping label cost and COGS in accounting ledger
    state.ledgerTransactions.unshift({
      id: `tx-ship-${order.id}-${Date.now()}`,
      organization_id: organizationId,
      entryNumber: `JE-SHP-${order.order_number}`,
      occurredAtIso: nowIso,
      description: `Carrier Postage (${shipment.carrier} · ${order.order_number})`,
      category: "shipping",
      lines: [
        {
          accountId: "601",
          accountName: "Freight & Outbound Shipping Expense",
          debitMinor: shipment.costMinor,
          creditMinor: 0,
        },
        { accountId: "101", accountName: "Cash", debitMinor: 0, creditMinor: shipment.costMinor },
      ],
    });

    if (meta.cogs_minor > 0) {
      state.ledgerTransactions.unshift({
        id: `tx-cogs-${order.id}-${Date.now()}`,
        organization_id: organizationId,
        entryNumber: `JE-COGS-${order.order_number}`,
        occurredAtIso: nowIso,
        description: `COGS Recognized (${order.order_number})`,
        category: "cogs",
        lines: [
          {
            accountId: "501",
            accountName: "Cost of Goods Sold (COGS)",
            debitMinor: meta.cogs_minor,
            creditMinor: 0,
          },
          {
            accountId: "120",
            accountName: "Inventory Asset",
            debitMinor: 0,
            creditMinor: meta.cogs_minor,
          },
        ],
      });
    }

    this.save();
    return { order, meta };
  }

  public getPublicOrderTracking(orgSlug: string, orderNumber: string, email?: string) {
    const org = this.getOrganizationBySlug(orgSlug);
    if (!org) return null;
    const state = this.ensureLoaded();
    const order = state.orders.find(
      (o) =>
        o.organization_id === org.id &&
        o.order_number.toLowerCase() === orderNumber.trim().toLowerCase()
    );
    if (!order) return null;

    const meta = this.getOrderMetadata(org.id, order);
    const sAddr = (order.shipping_address || {}) as OrderAddressFields;
    const bAddr = (order.billing_address || {}) as OrderAddressFields;
    const custEmail = String(bAddr.email || sAddr.email || "").toLowerCase();

    if (email && custEmail && custEmail !== email.trim().toLowerCase()) {
      return null;
    }

    return {
      organizationName: org.name,
      orderNumber: order.order_number,
      status: order.status,
      fulfillmentStatus: order.fulfillment_status,
      placedAt: order.placed_at,
      destinationCity: sAddr.city || "Verified Destination",
      destinationCountry: sAddr.country || "US",
      carrier: meta.carrier || null,
      serviceName: meta.service_name || null,
      trackingNumber: meta.tracking_number || null,
      lines: meta.lines.map((l) => ({ sku: l.sku, title: l.title, quantity: l.quantity })),
      timeline: meta.timeline,
    };
  }

  // -------------------------------------------------------------
  // Warehouse Locations, Inventory Movements & Bundles
  // -------------------------------------------------------------
  public getLocations(organizationId: string): StoredWarehouseLocation[] {
    const state = this.ensureLoaded();
    if (!state.locations) state.locations = [];
    const existing = state.locations.filter((l) => l.organization_id === organizationId);
    if (existing.length === 0) {
      const def: StoredWarehouseLocation = {
        id: `loc-${randomBytes(4).toString("hex")}`,
        organization_id: organizationId,
        name: "Main Warehouse",
        code: "MAIN-DC1",
        city: "New York",
        state: "NY",
        country: "US",
        is_default: true,
        created_at: new Date().toISOString(),
      };
      state.locations.push(def);
      this.save();
      return [def];
    }
    return existing;
  }

  public createLocation(
    organizationId: string,
    data: { name: string; code: string; city: string; state: string; country: string }
  ): StoredWarehouseLocation {
    const state = this.ensureLoaded();
    if (!state.locations) state.locations = [];
    const loc: StoredWarehouseLocation = {
      id: `loc-${randomBytes(4).toString("hex")}`,
      organization_id: organizationId,
      name: data.name.trim(),
      code: data.code.trim().toUpperCase(),
      city: data.city.trim(),
      state: data.state.trim(),
      country: data.country.trim().toUpperCase(),
      is_default: false,
      created_at: new Date().toISOString(),
    };
    state.locations.push(loc);
    this.save();
    return loc;
  }

  public getInventoryMovements(organizationId: string, sku?: string): StoredInventoryMovement[] {
    const state = this.ensureLoaded();
    if (!state.inventoryMovements) state.inventoryMovements = [];
    return state.inventoryMovements.filter(
      (m) => m.organization_id === organizationId && (!sku || m.sku === sku)
    );
  }

  public recordInventoryMovement(
    organizationId: string,
    data: Omit<StoredInventoryMovement, "id" | "organization_id" | "created_at">
  ): StoredInventoryMovement {
    const state = this.ensureLoaded();
    if (!state.inventoryMovements) state.inventoryMovements = [];
    const mov: StoredInventoryMovement = {
      id: `mov_${randomBytes(6).toString("hex")}`,
      organization_id: organizationId,
      created_at: new Date().toISOString(),
      ...data,
    };
    state.inventoryMovements.unshift(mov);
    this.save();
    return mov;
  }

  public getBundles(organizationId: string) {
    const state = this.ensureLoaded();
    if (!state.bundles) state.bundles = [];
    const orgInv = this.getInventory(organizationId);

    return state.bundles
      .filter((b) => b.organization_id === organizationId)
      .map((bundle) => {
        let availableBundles = Infinity;
        for (const comp of bundle.components) {
          const normComp = comp.sku.trim().toUpperCase();
          const stock = orgInv.find((i) => i.sku.toUpperCase() === normComp)?.available ?? 0;
          const cap = Math.floor(stock / Math.max(1, comp.qtyPerBundle));
          if (cap < availableBundles) availableBundles = cap;
        }
        return {
          ...bundle,
          availableBundles: availableBundles === Infinity ? 0 : availableBundles,
        };
      });
  }

  public createBundle(
    organizationId: string,
    data: {
      bundleSku: string;
      title: string;
      priceMinor: number;
      components: Array<{ sku: string; qtyPerBundle: number }>;
    }
  ): StoredBundle {
    const state = this.ensureLoaded();
    if (!state.bundles) state.bundles = [];
    const bundle: StoredBundle = {
      id: `bnd-${randomBytes(5).toString("hex")}`,
      organization_id: organizationId,
      bundle_sku: data.bundleSku.trim().toUpperCase(),
      title: data.title.trim(),
      price_minor: data.priceMinor,
      components: data.components.map((c) => ({
        sku: c.sku.trim().toUpperCase(),
        qtyPerBundle: c.qtyPerBundle,
      })),
      created_at: new Date().toISOString(),
    };
    state.bundles.unshift(bundle);
    this.save();
    return bundle;
  }

  // -------------------------------------------------------------
  // Purchasing (Suppliers & Purchase Orders)
  // -------------------------------------------------------------
  public getSuppliers(organizationId: string): StoredSupplier[] {
    const state = this.ensureLoaded();
    if (!state.suppliers) state.suppliers = [];
    return state.suppliers.filter((s) => s.organization_id === organizationId);
  }

  public createSupplier(
    organizationId: string,
    data: Omit<StoredSupplier, "id" | "organization_id" | "scorecard">
  ): StoredSupplier {
    const state = this.ensureLoaded();
    if (!state.suppliers) state.suppliers = [];
    const supplier: StoredSupplier = {
      id: `sup-${randomBytes(4).toString("hex")}`,
      organization_id: organizationId,
      ...data,
      scorecard: {
        onTimeDeliveryRate: 100,
        qualityPassRate: 100,
        activePosCount: 0,
        totalSpendMinor: 0,
      },
    };
    state.suppliers.unshift(supplier);
    this.save();
    return supplier;
  }

  public getPurchaseOrders(organizationId: string): StoredPurchaseOrder[] {
    const state = this.ensureLoaded();
    if (!state.purchaseOrders) state.purchaseOrders = [];
    return state.purchaseOrders.filter((p) => p.organization_id === organizationId);
  }

  public createPurchaseOrder(
    organizationId: string,
    data: {
      supplierName: string;
      supplierCode: string;
      supplierEmail?: string;
      freightCostMinor: number;
      customsDutiesMinor: number;
      expectedDeliveryDate?: string;
      lines: Array<{ sku: string; title: string; quantityOrdered: number; unitCostMinor: number }>;
    }
  ): StoredPurchaseOrder {
    const state = this.ensureLoaded();
    if (!state.purchaseOrders) state.purchaseOrders = [];

    const totalGoodsMinor = data.lines.reduce((s, l) => s + l.quantityOrdered * l.unitCostMinor, 0);
    const itemsCount = data.lines.reduce((s, l) => s + l.quantityOrdered, 0);
    const nowIso = new Date().toISOString();

    const po: StoredPurchaseOrder = {
      id: `po-${randomBytes(5).toString("hex")}`,
      organization_id: organizationId,
      poNumber: `PO-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 899)}`,
      supplierName: data.supplierName,
      supplierCode: data.supplierCode,
      supplierEmail: data.supplierEmail,
      status: "sent",
      orderDate: nowIso,
      expectedDeliveryDate:
        data.expectedDeliveryDate || new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString(),
      itemsCount,
      totalGoodsMinor,
      freightCostMinor: data.freightCostMinor,
      customsDutiesMinor: data.customsDutiesMinor,
      totalLandedCostMinor: totalGoodsMinor + data.freightCostMinor + data.customsDutiesMinor,
      lines: data.lines.map((l, i) => ({
        id: `pol-${Date.now()}-${i}`,
        sku: l.sku,
        title: l.title,
        quantityOrdered: l.quantityOrdered,
        quantityReceived: 0,
        unitCostMinor: l.unitCostMinor,
      })),
    };

    // Increment incoming inventory on matching SKUs
    for (const line of po.lines) {
      const inv = state.inventory.find(
        (i) => i.organization_id === organizationId && i.sku === line.sku
      );
      if (inv) {
        inv.incoming += line.quantityOrdered;
        inv.updated_at = nowIso;
      }
    }

    state.purchaseOrders.unshift(po);
    this.save();
    return po;
  }

  public receivePurchaseOrder(
    organizationId: string,
    poId: string,
    receivedLines: Array<{
      sku: string;
      receivedQty: number;
      targetBin?: string;
      condition?: "passed" | "damaged" | "quarantine";
    }>
  ): StoredPurchaseOrder | null {
    const state = this.ensureLoaded();
    if (!state.purchaseOrders) return null;
    const po = state.purchaseOrders.find(
      (p) => p.organization_id === organizationId && (p.id === poId || p.poNumber === poId)
    );
    if (!po) return null;

    if (!state.inventoryMovements) state.inventoryMovements = [];
    const nowIso = new Date().toISOString();
    const receivedUpdates: Array<{ sku: string; available: number }> = [];

    for (const rLine of receivedLines) {
      const poLine = po.lines.find((l) => l.sku === rLine.sku);
      if (poLine) {
        poLine.quantityReceived += rLine.receivedQty;
      }
      if (
        rLine.receivedQty > 0 &&
        rLine.condition !== "damaged" &&
        rLine.condition !== "quarantine"
      ) {
        const inv = state.inventory.find(
          (i) => i.organization_id === organizationId && i.sku === rLine.sku
        );
        if (inv) {
          inv.on_hand += rLine.receivedQty;
          inv.incoming = Math.max(0, inv.incoming - rLine.receivedQty);
          if (rLine.targetBin) inv.bin_location = rLine.targetBin;
          inv.available = Math.max(0, inv.on_hand - inv.committed);
          inv.status =
            inv.available === 0 ? "out" : inv.available < inv.reorder_point ? "low" : "ok";
          inv.updated_at = nowIso;
          receivedUpdates.push({ sku: inv.sku, available: inv.available });
        }
        const prod = state.products.find(
          (p) => p.organization_id === organizationId && p.sku === rLine.sku
        );
        if (prod) {
          prod.on_hand += rLine.receivedQty;
          prod.available = Math.max(0, prod.on_hand - prod.committed);
        }
        state.inventoryMovements.unshift({
          id: `mov_${randomBytes(6).toString("hex")}`,
          organization_id: organizationId,
          sku: rLine.sku,
          location_name: inv?.location_name || "East Coast DC",
          quantity_delta: rLine.receivedQty,
          reason: "po_receipt",
          reference_type: "purchase_order",
          reference_id: po.poNumber,
          notes: `Received into bin ${rLine.targetBin || "A-01-01"}`,
          created_at: nowIso,
        });
      }
    }

    const allReceived = po.lines.every((l) => l.quantityReceived >= l.quantityOrdered);
    po.status = allReceived ? "received" : "partially_received";
    this.enqueueStockBroadcast(state, organizationId, receivedUpdates, `PO ${po.poNumber} Receipt`);
    this.save();
    return po;
  }

  // -------------------------------------------------------------
  // Returns & Exchanges
  // -------------------------------------------------------------
  public getReturns(organizationId: string): StoredReturnRecord[] {
    const state = this.ensureLoaded();
    if (!state.returns) state.returns = [];
    return state.returns.filter((r) => r.organization_id === organizationId);
  }

  public createReturn(
    organizationId: string,
    data: Omit<
      StoredReturnRecord,
      "id" | "organization_id" | "rmaNumber" | "status" | "conditionGrade" | "createdAt"
    >
  ): StoredReturnRecord {
    const state = this.ensureLoaded();
    if (!state.returns) state.returns = [];

    const record: StoredReturnRecord = {
      id: `ret-${randomBytes(5).toString("hex")}`,
      organization_id: organizationId,
      rmaNumber: `RMA-${Math.floor(10000 + Math.random() * 89999)}`,
      status: "requested",
      conditionGrade: null,
      createdAt: new Date().toISOString(),
      ...data,
    };
    state.returns.unshift(record);
    this.save();
    return record;
  }

  public gradeReturn(
    organizationId: string,
    returnId: string,
    grade: "restock" | "quarantine" | "dispose",
    targetBin = "R-01-A"
  ): StoredReturnRecord | null {
    const state = this.ensureLoaded();
    if (!state.returns) return null;
    const ret = state.returns.find(
      (r) => r.organization_id === organizationId && (r.id === returnId || r.rmaNumber === returnId)
    );
    if (!ret) return null;

    ret.status = "graded";
    ret.conditionGrade = grade;
    ret.targetBin = targetBin;

    if (grade === "restock") {
      this.adjustInventory(organizationId, ret.sku, ret.quantity, "return");
      this.recordInventoryMovement(organizationId, {
        sku: ret.sku,
        location_name: "East Coast DC",
        quantity_delta: ret.quantity,
        reason: "return",
        reference_type: "return",
        reference_id: ret.rmaNumber,
        notes: `Graded RESTOCK into bin ${targetBin}`,
      });
    }

    if (!state.ledgerTransactions) state.ledgerTransactions = [];
    state.ledgerTransactions.unshift({
      id: `tx-ret-${ret.id}-${Date.now()}`,
      organization_id: organizationId,
      entryNumber: `JE-${ret.rmaNumber}`,
      occurredAtIso: new Date().toISOString(),
      description: `Return ${ret.rmaNumber} (${ret.resolution})`,
      category: "refund",
      lines: [
        {
          accountId: "403",
          accountName: "Returns & Allowances",
          debitMinor: ret.refundAmountMinor,
          creditMinor: 0,
        },
        {
          accountId: "101",
          accountName: "Stripe Settlement Account",
          debitMinor: 0,
          creditMinor: ret.refundAmountMinor,
        },
      ],
    });

    this.save();
    return ret;
  }

  // -------------------------------------------------------------
  // Support Tickets
  // -------------------------------------------------------------
  public getSupportTickets(organizationId: string): StoredSupportTicket[] {
    const state = this.ensureLoaded();
    if (!state.supportTickets) state.supportTickets = [];
    return state.supportTickets.filter((t) => t.organization_id === organizationId);
  }

  public replySupportTicket(
    organizationId: string,
    ticketId: string,
    content: string,
    authorName: string,
    role: "agent" | "system" = "agent",
    newStatus?: StoredSupportTicket["status"]
  ): StoredSupportTicket | null {
    const state = this.ensureLoaded();
    if (!state.supportTickets) return null;
    const tkt = state.supportTickets.find(
      (t) =>
        t.organization_id === organizationId && (t.id === ticketId || t.ticketNumber === ticketId)
    );
    if (!tkt) return null;

    tkt.messages.push({
      id: `msg-${Date.now()}`,
      author: authorName,
      role,
      content,
      timestamp: new Date().toISOString(),
    });
    if (newStatus) tkt.status = newStatus;
    this.save();
    return tkt;
  }

  // -------------------------------------------------------------
  // Finance Ledger, Tasks, Marketing & Automations
  // -------------------------------------------------------------
  public getLedgerTransactions(organizationId: string): StoredLedgerTransaction[] {
    const state = this.ensureLoaded();
    if (!state.ledgerTransactions) state.ledgerTransactions = [];
    return state.ledgerTransactions.filter((t) => t.organization_id === organizationId);
  }

  public recordLedgerTransaction(
    organizationId: string,
    tx: Omit<StoredLedgerTransaction, "id" | "organization_id">
  ): StoredLedgerTransaction {
    const state = this.ensureLoaded();
    if (!state.ledgerTransactions) state.ledgerTransactions = [];
    const entry: StoredLedgerTransaction = {
      id: `tx-${randomBytes(5).toString("hex")}`,
      organization_id: organizationId,
      ...tx,
    };
    state.ledgerTransactions.unshift(entry);
    this.save();
    return entry;
  }

  public createTask(
    organizationId: string,
    data: {
      title: string;
      description: string;
      priority: "low" | "medium" | "high";
      team: string;
      status?: Task["status"];
    }
  ): Task {
    const state = this.ensureLoaded();
    const nowIso = new Date().toISOString();
    const task: Task = {
      id: `task-${randomBytes(5).toString("hex")}`,
      organization_id: organizationId,
      title: data.title,
      description: data.description,
      priority: data.priority,
      team: data.team,
      status: data.status || "todo",
      created_at: nowIso,
      updated_at: nowIso,
    };
    state.tasks.unshift(task);
    this.save();
    return task;
  }

  public getCampaigns(organizationId: string): StoredCampaign[] {
    const state = this.ensureLoaded();
    if (!state.campaigns) state.campaigns = [];
    return state.campaigns.filter((c) => c.organization_id === organizationId);
  }

  public createCampaign(
    organizationId: string,
    data: Omit<StoredCampaign, "id" | "organization_id">
  ): StoredCampaign {
    const state = this.ensureLoaded();
    if (!state.campaigns) state.campaigns = [];
    const campaign: StoredCampaign = {
      id: `cmp-${randomBytes(5).toString("hex")}`,
      organization_id: organizationId,
      ...data,
    };
    state.campaigns.unshift(campaign);
    this.save();
    return campaign;
  }

  public getMarketingChannels(organizationId: string): StoredMarketingChannel[] {
    const state = this.ensureLoaded();
    if (!state.marketingChannels) state.marketingChannels = [];
    return state.marketingChannels.filter((c) => c.organization_id === organizationId);
  }

  public connectMarketingChannel(
    organizationId: string,
    data: {
      platform: string;
      name: string;
      accountId: string;
      trackingMode?: string;
      apiToken?: string;
      utmSource: string;
      utmMedium: string;
    }
  ): StoredMarketingChannel {
    const state = this.ensureLoaded();
    if (!state.marketingChannels) state.marketingChannels = [];
    const channel: StoredMarketingChannel = {
      id: `mch-${randomBytes(6).toString("hex")}`,
      organization_id: organizationId,
      platform: data.platform,
      name: data.name,
      account_id: data.accountId,
      tracking_mode: data.trackingMode,
      api_token: data.apiToken,
      utm_source: data.utmSource,
      utm_medium: data.utmMedium,
      status: "connected",
      ad_spend_synced_minor: 0,
      attributed_revenue_minor: 0,
      campaigns_count: 0,
      last_sync_at: "Just now",
      created_at: new Date().toISOString(),
    };
    state.marketingChannels.unshift(channel);
    this.save();
    return channel;
  }

  public recordMarketingChannelSync(
    organizationId: string,
    channelId: string,
    delta: {
      adSpendMinor: number;
      attributedRevenueMinor: number;
      newCustomersCount: number;
      campaignName: string;
      channelLabel: string;
    }
  ): { channel: StoredMarketingChannel; campaign: StoredCampaign } | null {
    const state = this.ensureLoaded();
    if (!state.marketingChannels) return null;
    const channel = state.marketingChannels.find(
      (c) => c.id === channelId && c.organization_id === organizationId
    );
    if (!channel) return null;

    const today = new Date().toISOString().split("T")[0];
    if (!state.campaigns) state.campaigns = [];
    const campaign: StoredCampaign = {
      id: `cmp-${randomBytes(5).toString("hex")}`,
      organization_id: organizationId,
      name: delta.campaignName,
      channel: delta.channelLabel,
      channelPlatform: channel.platform,
      status: "active",
      startDate: today,
      endDate: today,
      adSpendMinor: delta.adSpendMinor,
      attributedRevenueMinor: delta.attributedRevenueMinor,
      newCustomersCount: delta.newCustomersCount,
    };
    state.campaigns.unshift(campaign);

    channel.ad_spend_synced_minor += delta.adSpendMinor;
    channel.attributed_revenue_minor += delta.attributedRevenueMinor;
    channel.campaigns_count += 1;
    channel.last_sync_at = "Just now";
    this.save();
    return { channel, campaign };
  }

  public disconnectMarketingChannel(organizationId: string, channelId: string): boolean {
    const state = this.ensureLoaded();
    if (!state.marketingChannels) return false;
    const before = state.marketingChannels.length;
    state.marketingChannels = state.marketingChannels.filter(
      (c) => !(c.id === channelId && c.organization_id === organizationId)
    );
    if (state.marketingChannels.length !== before) {
      this.save();
      return true;
    }
    return false;
  }

  public getDiscounts(organizationId: string): StoredDiscount[] {
    const state = this.ensureLoaded();
    if (!state.discounts) state.discounts = [];
    return state.discounts.filter((d) => d.organization_id === organizationId);
  }

  public createDiscount(
    organizationId: string,
    data: Omit<StoredDiscount, "id" | "organization_id" | "usageCount" | "status">
  ): StoredDiscount {
    const state = this.ensureLoaded();
    if (!state.discounts) state.discounts = [];
    const disc: StoredDiscount = {
      id: `disc-${randomBytes(5).toString("hex")}`,
      organization_id: organizationId,
      usageCount: 0,
      status: "active",
      ...data,
    };
    state.discounts.unshift(disc);
    this.save();
    return disc;
  }

  public getAutomationState(organizationId: string): StoredAutomationState {
    const state = this.ensureLoaded();
    if (!state.automationStates) state.automationStates = {};
    if (!state.automationStates[organizationId]) {
      state.automationStates[organizationId] = {
        organization_id: organizationId,
        installedRuleIds: ["recipe-1", "recipe-2", "recipe-3"],
        customRules: [],
        logs: [],
      };
    }
    return state.automationStates[organizationId];
  }

  public saveAutomationState(
    organizationId: string,
    updater: (auto: StoredAutomationState) => void
  ) {
    const auto = this.getAutomationState(organizationId);
    updater(auto);
    this.save();
    return auto;
  }

  // -------------------------------------------------------------
  // Onboarding Sample Data Loader / Clearer
  // -------------------------------------------------------------
  public seedSampleWorkspace(organizationId: string): { seeded: boolean } {
    const state = this.ensureLoaded();
    const seed = this.buildInitialSeed();
    const defaultOrgId = "00000000-0000-0000-0000-000000000001";

    const existingProdSkus = new Set(this.getProducts(organizationId).map((p) => p.sku));
    for (const p of seed.products.filter((sp) => sp.organization_id === defaultOrgId).slice(0, 6)) {
      if (!existingProdSkus.has(p.sku)) {
        state.products.push({
          ...p,
          id: `prod-${randomBytes(4).toString("hex")}`,
          organization_id: organizationId,
        });
      }
    }

    const existingInvSkus = new Set(this.getInventory(organizationId).map((i) => i.sku));
    for (const inv of seed.inventory
      .filter((si) => si.organization_id === defaultOrgId)
      .slice(0, 6)) {
      if (!existingInvSkus.has(inv.sku)) {
        state.inventory.push({
          ...inv,
          id: `inv-${randomBytes(4).toString("hex")}`,
          organization_id: organizationId,
        });
      }
    }

    if (this.getOrders(organizationId, 10).length === 0) {
      for (const ord of seed.orders
        .filter((so) => so.organization_id === defaultOrgId)
        .slice(0, 5)) {
        state.orders.push({
          ...ord,
          id: `ord-${randomBytes(5).toString("hex")}`,
          organization_id: organizationId,
        });
      }
    }

    if (this.getCustomers(organizationId).length === 0) {
      for (const c of seed.customers.filter((sc) => sc.organization_id === defaultOrgId)) {
        state.customers.push({
          ...c,
          id: `cust-${randomBytes(4).toString("hex")}`,
          organization_id: organizationId,
        });
      }
    }

    if (this.getSuppliers(organizationId).length === 0 && seed.suppliers) {
      for (const s of seed.suppliers.filter((ss) => ss.organization_id === defaultOrgId)) {
        state.suppliers?.push({
          ...s,
          id: `sup-${randomBytes(4).toString("hex")}`,
          organization_id: organizationId,
        });
      }
    }

    this.save();
    return { seeded: true };
  }

  public clearWorkspaceOperationalData(organizationId: string): { cleared: boolean } {
    const state = this.ensureLoaded();
    state.orders = state.orders.filter((o) => o.organization_id !== organizationId);
    state.products = state.products.filter((p) => p.organization_id !== organizationId);
    state.inventory = state.inventory.filter((i) => i.organization_id !== organizationId);
    state.customers = state.customers.filter((c) => c.organization_id !== organizationId);
    if (state.suppliers)
      state.suppliers = state.suppliers.filter((s) => s.organization_id !== organizationId);
    if (state.purchaseOrders)
      state.purchaseOrders = state.purchaseOrders.filter(
        (p) => p.organization_id !== organizationId
      );
    if (state.returns)
      state.returns = state.returns.filter((r) => r.organization_id !== organizationId);
    if (state.ledgerTransactions) {
      state.ledgerTransactions = state.ledgerTransactions.filter(
        (t) => t.organization_id !== organizationId
      );
    }
    this.save();
    return { cleared: true };
  }

  // -------------------------------------------------------------
  // Live Supabase PostgreSQL Persistence & Snapshot Write-Through
  // -------------------------------------------------------------
  private pgSnapshotSynced = false;
  private pgSnapshotUpdatedMs = 0;
  private pgSnapshotVersion = 0;
  private pendingPgSync: Promise<void> = Promise.resolve();
  private hasUnflushedPgChanges = false;
  private snapshotTableReady = false;

  private mergeSnapshotStates(remote: DatabaseState, local: DatabaseState): DatabaseState {
    const mergeById = <T extends { id: string }>(a: T[] = [], b: T[] = []): T[] => {
      const map = new Map<string, T>();
      for (const item of a) map.set(item.id, item);
      for (const item of b) map.set(item.id, item);
      return Array.from(map.values());
    };
    const mergeTokenMap = (
      a: Record<string, number> = {},
      b: Record<string, number> = {}
    ): Record<string, number> => {
      const merged = { ...a, ...b };
      this.pruneExpiringMap(merged, Date.now());
      return merged;
    };
    return this.applySchemaEvolution({
      ...remote,
      organizations: mergeById(remote.organizations, local.organizations),
      users: mergeById(remote.users, local.users),
      orders: mergeById(remote.orders, local.orders),
      returns: mergeById(remote.returns, local.returns),
      ledgerTransactions: mergeById(remote.ledgerTransactions, local.ledgerTransactions),
      stockSyncEvents: mergeById(remote.stockSyncEvents, local.stockSyncEvents),
      stores: mergeById(remote.stores, local.stores),
      revokedTokens: mergeTokenMap(remote.revokedTokens, local.revokedTokens),
      consumedOAuthNonces: mergeTokenMap(remote.consumedOAuthNonces, local.consumedOAuthNonces),
    });
  }

  private async ensureSnapshotTableAsync(): Promise<void> {
    if (this.snapshotTableReady) return;
    await PostgresClient.query(`
      CREATE TABLE IF NOT EXISTS storefront_state_snapshots (
        id TEXT PRIMARY KEY,
        state_json JSONB NOT NULL,
        version BIGINT NOT NULL DEFAULT 1,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await PostgresClient.query(
      `
      ALTER TABLE storefront_state_snapshots
      ADD COLUMN IF NOT EXISTS version BIGINT NOT NULL DEFAULT 1
    `
    ).catch(() => {});
    this.snapshotTableReady = true;
  }

  public async syncSnapshotToPostgresAsync(): Promise<void> {
    if (!this.isPostgresConfigured() || !this.state) return;
    this.pendingPgSync = this.pendingPgSync.then(async () => {
      try {
        await this.ensureSnapshotTableAsync();
        const payloadJson = JSON.stringify(this.state);
        let rows: Array<{ ts_ms: number; version: string | number }> = [];

        if (this.pgSnapshotVersion > 0) {
          rows = await PostgresClient.query<{ ts_ms: number; version: string | number }>(
            `UPDATE storefront_state_snapshots
             SET state_json = $1::jsonb,
                 version = version + 1,
                 updated_at = NOW()
             WHERE id = 'primary' AND version = $2
             RETURNING version, (EXTRACT(EPOCH FROM updated_at) * 1000)::double precision AS ts_ms`,
            [payloadJson, this.pgSnapshotVersion]
          );

          if (rows.length === 0) {
            const latest = await PostgresClient.query<{
              state_json: DatabaseState;
              version: string | number;
              ts_ms: number;
            }>(
              `SELECT state_json, version, (EXTRACT(EPOCH FROM updated_at) * 1000)::double precision AS ts_ms
               FROM storefront_state_snapshots
               WHERE id = 'primary'
               LIMIT 1`
            );
            if (latest?.[0]?.state_json && this.state) {
              console.warn(
                "⚠️ [PersistenceEngine] Optimistic version conflict detected; merging remote PostgreSQL state before retry."
              );
              this.state = this.mergeSnapshotStates(latest[0].state_json, this.state);
              const mergedJson = JSON.stringify(this.state);
              rows = await PostgresClient.query<{ ts_ms: number; version: string | number }>(
                `UPDATE storefront_state_snapshots
                 SET state_json = $1::jsonb,
                     version = version + 1,
                     updated_at = NOW()
                 WHERE id = 'primary' AND version = $2
                 RETURNING version, (EXTRACT(EPOCH FROM updated_at) * 1000)::double precision AS ts_ms`,
                [mergedJson, Number(latest[0].version || 1)]
              );
            }
          }
        } else {
          rows = await PostgresClient.query<{ ts_ms: number; version: string | number }>(
            `INSERT INTO storefront_state_snapshots (id, state_json, version, updated_at)
             VALUES ('primary', $1::jsonb, 1, NOW())
             ON CONFLICT (id) DO UPDATE SET
               state_json = EXCLUDED.state_json,
               version = COALESCE(storefront_state_snapshots.version, 1) + 1,
               updated_at = NOW()
             RETURNING version, (EXTRACT(EPOCH FROM updated_at) * 1000)::double precision AS ts_ms`,
            [payloadJson]
          );
        }

        if (rows?.[0]) {
          if (rows[0].ts_ms) this.pgSnapshotUpdatedMs = rows[0].ts_ms;
          if (rows[0].version !== undefined) this.pgSnapshotVersion = Number(rows[0].version);
        }
        this.pgSnapshotSynced = true;
        this.hasUnflushedPgChanges = false;
      } catch (err) {
        console.warn(
          "⚠️ [PersistenceEngine] Async PostgreSQL snapshot sync skipped:",
          (err as Error).message
        );
      }
    });
    return this.pendingPgSync;
  }

  public async flushAsync(): Promise<void> {
    if (!this.isPostgresConfigured()) return;
    if (this.hasUnflushedPgChanges) {
      await this.syncSnapshotToPostgresAsync();
    } else {
      await this.pendingPgSync;
    }
  }

  public async hydrateFromPostgresAsync(forceRefresh = false): Promise<boolean> {
    if (!this.isPostgresConfigured()) return false;
    try {
      await this.pendingPgSync;
      await this.ensureSnapshotTableAsync();

      if (!forceRefresh && this.pgSnapshotSynced) {
        const meta = await PostgresClient.query<{ ts_ms: number; version: string | number }>(
          `SELECT version, (EXTRACT(EPOCH FROM updated_at) * 1000)::double precision AS ts_ms
           FROM storefront_state_snapshots
           WHERE id = 'primary'
           LIMIT 1`
        );
        if (
          meta?.[0]?.ts_ms &&
          meta[0].ts_ms <= this.pgSnapshotUpdatedMs &&
          Number(meta[0].version || 0) <= this.pgSnapshotVersion
        ) {
          return true;
        }
      }

      const rows = await PostgresClient.query<{
        state_json: DatabaseState;
        version: string | number;
        ts_ms: number;
      }>(
        `SELECT state_json, version, (EXTRACT(EPOCH FROM updated_at) * 1000)::double precision AS ts_ms
         FROM storefront_state_snapshots
         WHERE id = 'primary'
         LIMIT 1`
      );
      if (rows?.[0]?.state_json && Array.isArray(rows[0].state_json.organizations)) {
        this.state = this.applySchemaEvolution(rows[0].state_json);
        this.pgSnapshotUpdatedMs = rows[0].ts_ms || Date.now();
        this.pgSnapshotVersion = Number(rows[0].version || 1);
        this.pgSnapshotSynced = true;
        this.hasUnflushedPgChanges = false;
        try {
          this.writeLocalFileSnapshot();
        } catch {}
        return true;
      }

      this.ensureLoaded();
      await this.syncSnapshotToPostgresAsync();
      return true;
    } catch (err) {
      console.warn(
        "⚠️ [PersistenceEngine] PostgreSQL hydration fallback to local store:",
        (err as Error).message
      );
      return false;
    }
  }
  public getPostgresClient(): typeof PostgresClient {
    return PostgresClient;
  }

  public isPostgresConfigured(): boolean {
    return PostgresClient.isConfigured();
  }

  public async testPostgresConnection(): Promise<{
    connected: boolean;
    latencyMs?: number;
    error?: string;
  }> {
    return PostgresClient.testConnection();
  }

  public async queryPostgres<T = unknown>(sql: string, params: unknown[] = []): Promise<T[]> {
    return PostgresClient.query<T>(sql, params);
  }

  public async getOrdersAsync(organizationId: string, limit = 50): Promise<Order[]> {
    if (this.isPostgresConfigured()) {
      try {
        const rows = await PostgresClient.query<Order>(
          `SELECT id, organization_id, customer_id, order_number, status, currency,
                  subtotal_minor, discount_minor, shipping_minor, tax_minor, total_minor,
                  payment_status, fulfillment_status, risk_level, shipping_address, billing_address,
                  tags, placed_at, created_at, updated_at
           FROM orders
           WHERE organization_id = $1
           ORDER BY placed_at DESC
           LIMIT $2`,
          [organizationId, limit]
        );
        if (rows && rows.length > 0) {
          return rows as Order[];
        }
      } catch (err) {
        console.warn(
          "⚠️ [PersistenceEngine] Failed to query PostgreSQL orders, falling back to local store:",
          (err as Error).message
        );
      }
    }
    return this.getOrders(organizationId, limit);
  }

  public async createOrderAsync(organizationId: string, orderData: Partial<Order>): Promise<Order> {
    const order = this.createOrder(organizationId, orderData);

    if (this.isPostgresConfigured()) {
      try {
        await PostgresClient.query(
          `INSERT INTO orders (
            id, organization_id, customer_id, order_number, status, currency,
            subtotal_minor, discount_minor, shipping_minor, tax_minor, total_minor,
            payment_status, fulfillment_status, risk_level, shipping_address, billing_address,
            tags, placed_at, created_at, updated_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)
          ON CONFLICT (id) DO UPDATE SET
            status = EXCLUDED.status,
            payment_status = EXCLUDED.payment_status,
            fulfillment_status = EXCLUDED.fulfillment_status,
            updated_at = EXCLUDED.updated_at`,
          [
            order.id,
            order.organization_id,
            order.customer_id,
            order.order_number,
            order.status,
            order.currency,
            order.subtotal_minor,
            order.discount_minor,
            order.shipping_minor,
            order.tax_minor,
            order.total_minor,
            order.payment_status,
            order.fulfillment_status,
            order.risk_level,
            JSON.stringify(order.shipping_address),
            JSON.stringify(order.billing_address),
            order.tags,
            order.placed_at,
            order.created_at,
            order.updated_at,
          ]
        );
      } catch (err) {
        console.warn(
          "⚠️ [PersistenceEngine] Failed to persist order to PostgreSQL:",
          (err as Error).message
        );
      }
    }

    return order;
  }

  private pruneExpiringMap(map: Record<string, number>, nowMs: number, maxEntries = 10000): void {
    for (const [key, expMs] of Object.entries(map)) {
      if (!Number.isFinite(expMs) || expMs <= nowMs) {
        delete map[key];
      }
    }
    const keys = Object.keys(map);
    if (keys.length > maxEntries) {
      const overflow = keys.length - maxEntries;
      for (let i = 0; i < overflow; i++) {
        delete map[keys[i]];
      }
    }
  }

  public revokeTokenJti(jti: string, expiresAtMs: number): void {
    if (!jti) return;
    const state = this.ensureLoaded();
    const nowMs = Date.now();
    if (!state.revokedTokens) state.revokedTokens = {};
    this.pruneExpiringMap(state.revokedTokens, nowMs);
    state.revokedTokens[jti] = expiresAtMs;
    this.save();
  }

  public isTokenJtiRevoked(jti: string): boolean {
    if (!jti) return false;
    const state = this.ensureLoaded();
    const map = state.revokedTokens;
    if (!map) return false;
    const expMs = map[jti];
    if (typeof expMs !== "number") return false;
    return expMs > Date.now();
  }

  public consumeOAuthNonce(nonce: string, expiresAtMs: number): boolean {
    if (!nonce) return false;
    const state = this.ensureLoaded();
    const nowMs = Date.now();
    if (!state.consumedOAuthNonces) state.consumedOAuthNonces = {};
    this.pruneExpiringMap(state.consumedOAuthNonces, nowMs);
    const existing = state.consumedOAuthNonces[nonce];
    if (typeof existing === "number" && existing > nowMs) {
      return false;
    }
    state.consumedOAuthNonces[nonce] = expiresAtMs;
    this.save();
    return true;
  }

  public async revokeTokenJtiAsync(jti: string, expiresAtMs: number): Promise<void> {
    this.revokeTokenJti(jti, expiresAtMs);
    if (!jti || !this.isPostgresConfigured()) return;
    try {
      await PostgresClient.query(
        `INSERT INTO revoked_tokens (jti, expires_at)
         VALUES ($1, TO_TIMESTAMP($2::double precision / 1000.0))
         ON CONFLICT (jti) DO UPDATE SET expires_at = EXCLUDED.expires_at`,
        [jti, expiresAtMs]
      );
    } catch {
      // Fallback safely to snapshot / file store
    }
  }

  public async isTokenJtiRevokedAsync(jti: string): Promise<boolean> {
    if (!jti) return false;
    if (this.isTokenJtiRevoked(jti)) return true;
    if (!this.isPostgresConfigured()) return false;
    try {
      const rows = await PostgresClient.query<{ jti: string }>(
        `SELECT jti FROM revoked_tokens WHERE jti = $1 AND expires_at > NOW() LIMIT 1`,
        [jti]
      );
      if (rows.length > 0) {
        return true;
      }
    } catch {
      // Fallback safely to snapshot / file store
    }
    return false;
  }

  public async consumeOAuthNonceAsync(nonce: string, expiresAtMs: number): Promise<boolean> {
    if (!nonce) return false;
    if (!this.consumeOAuthNonce(nonce, expiresAtMs)) {
      return false;
    }
    if (!this.isPostgresConfigured()) return true;
    try {
      const rows = await PostgresClient.query<{ nonce: string }>(
        `INSERT INTO consumed_oauth_nonces (nonce, expires_at)
         VALUES ($1, TO_TIMESTAMP($2::double precision / 1000.0))
         ON CONFLICT (nonce) DO NOTHING
         RETURNING nonce`,
        [nonce, expiresAtMs]
      );
      return rows.length > 0;
    } catch {
      return true;
    }
  }

  public async consumePostgresQuotaAsync(
    bucketKey: string,
    maxRequests: number,
    windowSeconds: number
  ): Promise<{ allowed: boolean; remaining: number; retryAfterSeconds: number } | null> {
    if (!bucketKey || !this.isPostgresConfigured()) return null;
    try {
      const rows = await PostgresClient.query<{ hit_count: number; retry_after_sec: number }>(
        `INSERT INTO auth_rate_limits (bucket_key, hit_count, reset_at)
         VALUES ($1, 1, NOW() + ($2::text || ' seconds')::interval)
         ON CONFLICT (bucket_key) DO UPDATE SET
           hit_count = CASE
             WHEN auth_rate_limits.reset_at <= NOW() THEN 1
             ELSE auth_rate_limits.hit_count + 1
           END,
           reset_at = CASE
             WHEN auth_rate_limits.reset_at <= NOW()
               THEN NOW() + ($2::text || ' seconds')::interval
             ELSE auth_rate_limits.reset_at
           END
         RETURNING hit_count,
                   GREATEST(1, CEIL(EXTRACT(EPOCH FROM (reset_at - NOW())))::int) AS retry_after_sec`,
        [bucketKey, windowSeconds]
      );
      const row = rows[0];
      if (!row) return null;
      const count = Number(row.hit_count);
      const retryAfterSeconds = Number(row.retry_after_sec) || windowSeconds;
      if (count > maxRequests) {
        return { allowed: false, remaining: 0, retryAfterSeconds };
      }
      return {
        allowed: true,
        remaining: Math.max(0, maxRequests - count),
        retryAfterSeconds,
      };
    } catch {
      return null;
    }
  }

  public async checkPostgresLockAsync(
    lockKey: string
  ): Promise<{ locked: boolean; remainingMinutes: number } | null> {
    if (!lockKey || !this.isPostgresConfigured()) return null;
    try {
      const rows = await PostgresClient.query<{ remaining_min: number }>(
        `SELECT CEIL(EXTRACT(EPOCH FROM (locked_until - NOW())) / 60.0)::int AS remaining_min
         FROM auth_rate_limits
         WHERE bucket_key = $1 AND locked_until IS NOT NULL AND locked_until > NOW()
         LIMIT 1`,
        [lockKey]
      );
      if (rows.length > 0) {
        return { locked: true, remainingMinutes: Math.max(1, Number(rows[0].remaining_min)) };
      }
      return { locked: false, remainingMinutes: 0 };
    } catch {
      return null;
    }
  }

  public async recordPostgresLockFailureAsync(
    lockKey: string,
    maxAttempts: number,
    windowSeconds: number,
    lockoutSeconds: number
  ): Promise<{ locked: boolean; remainingAttempts: number; remainingMinutes: number } | null> {
    if (!lockKey || !this.isPostgresConfigured()) return null;
    try {
      const rows = await PostgresClient.query<{ hit_count: number; is_locked: boolean }>(
        `INSERT INTO auth_rate_limits (bucket_key, hit_count, reset_at, locked_until)
         VALUES (
           $1,
           1,
           NOW() + ($2::text || ' seconds')::interval,
           CASE WHEN 1 >= $4 THEN NOW() + ($3::text || ' seconds')::interval ELSE NULL END
         )
         ON CONFLICT (bucket_key) DO UPDATE SET
           hit_count = CASE
             WHEN auth_rate_limits.reset_at <= NOW() THEN 1
             ELSE auth_rate_limits.hit_count + 1
           END,
           reset_at = CASE
             WHEN auth_rate_limits.reset_at <= NOW()
               THEN NOW() + ($2::text || ' seconds')::interval
             ELSE auth_rate_limits.reset_at
           END,
           locked_until = CASE
             WHEN (CASE WHEN auth_rate_limits.reset_at <= NOW() THEN 1 ELSE auth_rate_limits.hit_count + 1 END) >= $4
               THEN NOW() + ($3::text || ' seconds')::interval
             ELSE NULL
           END
         RETURNING hit_count, (locked_until IS NOT NULL AND locked_until > NOW()) AS is_locked`,
        [lockKey, windowSeconds, lockoutSeconds, maxAttempts]
      );
      const row = rows[0];
      if (!row) return null;
      const count = Number(row.hit_count);
      if (row.is_locked) {
        return {
          locked: true,
          remainingAttempts: 0,
          remainingMinutes: Math.ceil(lockoutSeconds / 60),
        };
      }
      return {
        locked: false,
        remainingAttempts: Math.max(0, maxAttempts - count),
        remainingMinutes: 0,
      };
    } catch {
      return null;
    }
  }

  public async resetPostgresLockAsync(lockKey: string): Promise<void> {
    if (!lockKey || !this.isPostgresConfigured()) return;
    try {
      await PostgresClient.query(`DELETE FROM auth_rate_limits WHERE bucket_key = $1`, [lockKey]);
    } catch {
      // Ignore cleanup errors
    }
  }
}

// Global Singleton for the process
export const db = new PersistenceEngine();
