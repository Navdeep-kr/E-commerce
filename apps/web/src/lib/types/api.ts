export function getErrorMessage(error: unknown, fallback = "Unexpected error"): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  if (typeof error === "string" && error.length > 0) {
    return error;
  }
  return fallback;
}

export interface AddressRecord {
  name?: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  address1?: string;
  city?: string;
  province?: string;
  postalCode?: string;
  zip?: string;
  country?: string;
  [key: string]: unknown;
}

export interface OrderSummaryDto {
  id: string;
  orderNumber: string;
  customerName: string;
  customerEmail?: string;
  channel?: string;
  status: string;
  paymentStatus?: string;
  fulfillmentStatus?: string;
  totalMinor: number;
  itemsCount?: number;
  riskLevel?: string;
  shippingMethod?: string;
  placedAt: string;
}

export interface OrderLineDto {
  id: string;
  sku: string;
  title: string;
  variantTitle?: string;
  barcode?: string;
  quantity: number;
  unitPriceMinor: number;
  totalMinor?: number;
  fulfilledQuantity?: number;
}

export interface OrderTimelineEventDto {
  id: string;
  type?: string;
  title?: string;
  description?: string;
  message?: string;
  timestamp: string;
  actor?: string;
}

export interface OrderDetailDto {
  id: string;
  orderNumber: string;
  status: string;
  paymentStatus: string;
  fulfillmentStatus: string;
  channel?: string;
  currency?: string;
  riskLevel?: string;
  totalMinor: number;
  subtotalMinor: number;
  shippingMinor: number;
  taxMinor: number;
  discountMinor: number;
  refundedMinor?: number;
  placedAt: string;
  trackingNumber?: string;
  carrier?: string;
  shippingAddress?: AddressRecord;
  billingAddress?: AddressRecord;
  customer?: {
    id?: string;
    name?: string;
    email?: string;
  };
  lines: OrderLineDto[];
  timeline: OrderTimelineEventDto[];
  internalNotes?: Array<{ id: string; author: string; text: string; createdAt: string }>;
}

export interface InventoryRowDto {
  id: string;
  sku: string;
  title: string;
  productTitle?: string;
  variantTitle?: string;
  binLocation: string;
  locationCode?: string;
  onHand: number;
  committed: number;
  available: number;
  reorderPoint?: number;
  status: "healthy" | "low" | "out";
  unitCostMinor?: number;
  updatedAt?: string;
}

export interface CustomerRowDto {
  id: string;
  email: string;
  firstName?: string;
  lastName?: string;
  name?: string;
  phone?: string;
  ordersCount: number;
  totalSpentMinor: number;
  tags?: string[];
  marketingOptOut?: boolean;
}

export interface IntegrationConnectionDto {
  id: string;
  platform: string;
  name: string;
  shopDomain?: string;
  storeUrl?: string;
  sellerId?: string;
  marketplaceRegion?: string;
  status: "connected" | "disconnected" | "error";
  ordersSyncedCount?: number;
  stockSyncEnabled?: boolean;
  safetyBuffer?: number;
  lastSyncAt?: string;
}

export interface DlqItemDto {
  id: string;
  eventId: string;
  integrationName: string;
  errorMessage: string;
  retryCount: number;
}

export interface StockSyncEventDto {
  id: string;
  sku: string;
  store_name: string;
  protocol: string;
  trigger_source: string;
  warehouse_available: number;
  pushed_quantity: number;
  safety_buffer: number;
  status: string;
  synced_at?: string;
  created_at: string;
}

export interface PurchaseOrderLineDto {
  id?: string;
  sku: string;
  title: string;
  quantityOrdered: number;
  quantityReceived: number;
  unitCostMinor: number;
}

export interface PurchaseOrderDto {
  id: string;
  poNumber: string;
  supplierName: string;
  supplierCode?: string;
  supplierEmail?: string;
  status: string;
  orderDate: string;
  expectedDeliveryDate: string;
  itemsCount: number;
  totalGoodsMinor: number;
  freightCostMinor: number;
  customsDutiesMinor: number;
  totalLandedCostMinor: number;
  lines: PurchaseOrderLineDto[];
}

export interface SupplierDto {
  id: string;
  name: string;
  code: string;
  email: string;
  leadTimeDays: number;
  moqUnits?: number;
  paymentTerms?: string;
}

export interface PayoutRowDto {
  payoutId: string;
  bankDepositMinor: number;
  grossSalesMinor: number;
  refundsMinor: number;
  processorFeesMinor: number;
  adjustmentsMinor: number;
  expectedDepositMinor?: number;
  varianceMinor?: number;
  isReconciled?: boolean;
  reconciled?: boolean;
  status?: string;
}

export interface WebhookRowDto {
  id: string;
  url: string;
  events: string[];
  active?: boolean;
  secretPrefix?: string;
  createdAt?: string;
  lastDeliveredAt?: string;
}

export interface TeamMemberDto {
  id: string;
  email: string;
  name?: string;
  fullName?: string;
  full_name?: string;
  role: string;
  status?: string;
  createdAt?: string;
}

export interface InvitationDto {
  id: string;
  email: string;
  role: string;
  status?: string;
  expiresAt?: string;
  expires_at?: string;
}
