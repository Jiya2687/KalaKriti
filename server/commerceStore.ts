import crypto from "crypto";

export interface CatalogItemRecord {
  id: string;
  productCode: string;
  name: string;
  category: string;
  pricePaise: number;
  quantity: number;
  reservedQuantity: number;
  madeToOrder: boolean;
  estimatedPrepHours: number;
  allowAutoAccept: boolean;
  status: "published" | "draft";
  artisanId: string;
  artisanName: string;
  emoji?: string;
  image?: string | null;
}

export interface ArtisanAutomationSettings {
  artisanId: string;
  autoAcceptOrders: boolean;
  ordersPaused: boolean;
  artisanAvailable: boolean;
  productionCapacity: number;
  defaultPrepHours: number;
  updatedAt: number;
}

export type PaymentStatus =
  | "Initiated"
  | "Pending"
  | "Pending Verification"
  | "Under Review"
  | "Successful"
  | "Failed"
  | "Cancelled"
  | "Refund Pending"
  | "Refunded"
  | "Pending (On Delivery)";

export interface ServerOrderItem {
  productId: string;
  productCode: string;
  name: string;
  price: number;
  unitPricePaise: number;
  lineTotalPaise: number;
  qty: number;
  emoji: string;
  image?: string | null;
  category: string;
  artisanId: string;
  artisanName: string;
  madeToOrder?: boolean;
}

export interface ServerOrderRecord {
  id: string;
  orderCode: string;
  trackingId: string;
  idempotencyKey: string;
  customerId: string;
  items: ServerOrderItem[];
  subtotal: number;
  shippingFee: number;
  totalAmount: number;
  subtotalPaise: number;
  shippingFeePaise: number;
  totalPaise: number;
  shippingDetails: any;
  paymentMethod: string;
  paymentStatus: PaymentStatus;
  paymentId: string;
  gatewayOrderId?: string;
  gatewayPaymentId?: string;
  transactionId?: string;
  upiTransactionId?: string;
  refundStatus?: "Initiated" | "Refund Pending" | "Refunded" | "Not Applicable";
  refundId?: string;
  status: string;
  courierPartner: string;
  courierAutoAssigned?: boolean;
  courierAssignedAt?: number;
  courierHub?: string;
  liveCourierEnabled: boolean;
  estimatedDelivery: string;
  trackingTimeline: any[];
  aiFulfillmentMeta?: any;
  availabilityStatus?: "pending" | "verified_in_stock" | "verified_made_to_order" | "capacity_exceeded" | "unavailable";
  autoAccepted?: boolean;
  autoAcceptedAt?: number;
  reservationId?: string;
  reservationStatus?: "RESERVED" | "RELEASED" | "FULFILLED" | "EXPIRED" | "NONE";
  reservationExpiresAt?: number;
  availabilityChecks?: any[];
  expectedPrepHours?: number;
  expectedPrepText?: string;
  aiAvailabilityNote?: string;
  isB2B?: boolean;
  b2bCompanyName?: string;
  b2bRequirementNote?: string;
  artisanRejectionReason?: string;
  createdAt: number;
  updatedAt: number;
}

export interface ServerPaymentRecord {
  id: string;
  orderId: string;
  orderCode: string;
  idempotencyKey: string;
  gateway: "razorpay" | "upi_manual" | "cod";
  gatewayOrderId?: string;
  gatewayPaymentId?: string;
  gatewaySignatureVerified: boolean;
  utrNumber?: string;
  amountPaise: number;
  currency: "INR";
  status: PaymentStatus;
  verificationNote?: string;
  customerName?: string;
  duplicateUtrFlag?: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface PaymentAttemptRecord {
  id: string;
  paymentId: string;
  attemptNumber: number;
  gateway: "razorpay" | "upi_manual" | "cod";
  status: string;
  errorCode?: string;
  errorDescription?: string;
  createdAt: number;
}

export interface RefundRecord {
  id: string;
  orderId: string;
  orderCode: string;
  paymentId: string;
  gatewayRefundId?: string;
  amountPaise: number;
  reason: string;
  status: "Initiated" | "Refund Pending" | "Refunded" | "Failed" | "Not Applicable";
  createdAt: number;
  updatedAt: number;
}

export interface InventoryReservationRecord {
  id: string;
  orderId: string;
  orderCode: string;
  status: "RESERVED" | "RELEASED" | "FULFILLED" | "EXPIRED";
  items: { productId: string; qty: number; madeToOrder: boolean }[];
  expiresAt?: number;
  createdAt: number;
  updatedAt: number;
}

export interface InventoryMovementRecord {
  id: string;
  productId: string;
  productCode?: string;
  orderId?: string;
  orderCode?: string;
  movementType: "RESERVE" | "RELEASE" | "FULFILL" | "RESTOCK" | "ADJUSTMENT";
  quantityDelta: number;
  stockBefore: number;
  stockAfter: number;
  reservedBefore: number;
  reservedAfter: number;
  reason: string;
  createdAt: number;
}

export interface AuditLogEntry {
  id: string;
  orderId?: string;
  paymentId?: string;
  actor: string;
  action: string;
  details: Record<string, any>;
  createdAt: number;
}

// In-memory server-authoritative state (persists for server lifetime; synced with Supabase if configured)
export const catalogStore = new Map<string, CatalogItemRecord>();
export const artisanSettingsStore = new Map<string, ArtisanAutomationSettings>();
export const orderStore = new Map<string, ServerOrderRecord>();
export const orderCodeToId = new Map<string, string>();
export const idempotencyStore = new Map<string, string>(); // idempotencyKey -> orderId
export const paymentStore = new Map<string, ServerPaymentRecord>();
export const paymentAttemptsStore: PaymentAttemptRecord[] = [];
export const webhookEventsProcessed = new Set<string>();
export const utrRegistry = new Map<string, string[]>(); // utr -> orderIds[]
export const refundStore = new Map<string, RefundRecord>();
export const inventoryReservations = new Map<string, InventoryReservationRecord>(); // orderId -> reservation
export const inventoryMovements: InventoryMovementRecord[] = [];
export const automationFailures: {
  id: string;
  orderId?: string;
  orderCode?: string;
  reason: string;
  details: Record<string, any>;
  createdAt: number;
}[] = [];
export const auditLogs: AuditLogEntry[] = [];
export const adminSessions = new Map<string, number>(); // token -> expiresAtMs

export const RESERVATION_TTL_MS = 15 * 60 * 1000; // 15 minutes for pending prepaid checkout

export const VALID_ORDER_TRANSITIONS: Record<string, string[]> = {
  "Availability Check Pending": [
    "Confirmed",
    "Production Confirmed",
    "Artisan Confirmation Required",
    "Availability Issue",
    "Payment Pending",
    "Cancelled",
  ],
  Confirmed: ["Payment Pending", "Preparing", "Ready for Dispatch", "Shipped", "Packed & Dispatched", "Cancelled"],
  "Production Confirmed": ["Payment Pending", "Preparing", "Ready for Dispatch", "Shipped", "Packed & Dispatched", "Cancelled"],
  "Artisan Confirmation Required": ["Production Confirmed", "Confirmed", "Accepted by Artisan", "Preparing", "Availability Issue", "Rejected by Artisan", "Cancelled"],
  "Availability Issue": ["Confirmed", "Production Confirmed", "Artisan Confirmation Required", "Rejected by Artisan", "Cancelled"],
  "Payment Pending": ["Confirmed", "Production Confirmed", "Preparing", "Artisan Confirmation Required", "Rejected by Artisan", "Cancelled"],
  "Order Placed": ["Confirmed", "Accepted by Artisan", "Preparing", "Ready for Dispatch", "Shipped", "Packed & Dispatched", "Rejected by Artisan", "Cancelled"],
  "Accepted by Artisan": ["Preparing", "Ready for Dispatch", "Shipped", "Packed & Dispatched", "Cancelled"],
  Preparing: ["Ready for Dispatch", "Shipped", "Packed & Dispatched", "Cancelled"],
  "Ready for Dispatch": ["Shipped", "Packed & Dispatched", "Out for Delivery", "Cancelled"],
  Shipped: ["In Transit", "Out for Delivery", "Delivered", "Cancelled"],
  "Packed & Dispatched": ["Shipped", "In Transit", "Out for Delivery", "Delivered", "Cancelled"],
  "In Transit": ["Out for Delivery", "Delivered"],
  "Out for Delivery": ["Delivered"],
  Delivered: ["Return Requested", "Exchange Requested"],
  "Return Requested": ["Return In Transit", "Returned & Refunded"],
  "Return In Transit": ["Returned & Refunded"],
  "Exchange Requested": ["Exchange In Progress", "Exchanged"],
  "Exchange In Progress": ["Exchanged"],
  Cancelled: [],
  "Rejected by Artisan": [],
  "Returned & Refunded": [],
  Exchanged: [],
};

export function isValidStatusTransition(fromStatus: string, toStatus: string): boolean {
  if (!fromStatus || fromStatus === toStatus) return true;
  const allowed = VALID_ORDER_TRANSITIONS[fromStatus];
  if (!allowed) return false;
  return allowed.includes(toStatus);
}

export function recordAudit(
  actor: string,
  action: string,
  details: Record<string, any>,
  orderId?: string,
  paymentId?: string
) {
  auditLogs.unshift({
    id: `aud_${crypto.randomBytes(6).toString("hex")}`,
    orderId,
    paymentId,
    actor,
    action,
    details,
    createdAt: Date.now(),
  });
  if (auditLogs.length > 500) {
    auditLogs.length = 500;
  }
}

export function recordAutomationFailure(
  reason: string,
  details: Record<string, any>,
  orderId?: string,
  orderCode?: string
) {
  automationFailures.unshift({
    id: `autofail_${crypto.randomBytes(5).toString("hex")}`,
    orderId,
    orderCode,
    reason,
    details,
    createdAt: Date.now(),
  });
  if (automationFailures.length > 200) {
    automationFailures.length = 200;
  }
}

export function getArtisanSettings(artisanId: string): ArtisanAutomationSettings {
  const existing = artisanSettingsStore.get(artisanId);
  if (existing) return existing;
  const defaults: ArtisanAutomationSettings = {
    artisanId,
    autoAcceptOrders: true,
    ordersPaused: false,
    artisanAvailable: true,
    productionCapacity: 5,
    defaultPrepHours: 36,
    updatedAt: Date.now(),
  };
  artisanSettingsStore.set(artisanId, defaults);
  return defaults;
}

export function setArtisanSettings(
  artisanId: string,
  patch: Partial<Omit<ArtisanAutomationSettings, "artisanId" | "updatedAt">>
): ArtisanAutomationSettings {
  const current = getArtisanSettings(artisanId);
  const updated: ArtisanAutomationSettings = {
    ...current,
    autoAcceptOrders:
      typeof patch.autoAcceptOrders === "boolean" ? patch.autoAcceptOrders : current.autoAcceptOrders,
    ordersPaused: typeof patch.ordersPaused === "boolean" ? patch.ordersPaused : current.ordersPaused,
    artisanAvailable:
      typeof patch.artisanAvailable === "boolean" ? patch.artisanAvailable : current.artisanAvailable,
    productionCapacity:
      typeof patch.productionCapacity === "number" && patch.productionCapacity >= 0
        ? Math.floor(patch.productionCapacity)
        : current.productionCapacity,
    defaultPrepHours:
      typeof patch.defaultPrepHours === "number" && patch.defaultPrepHours > 0
        ? Math.floor(patch.defaultPrepHours)
        : current.defaultPrepHours,
    updatedAt: Date.now(),
  };
  artisanSettingsStore.set(artisanId, updated);
  return updated;
}

export function countPendingProductionOrders(artisanId: string, excludeOrderId?: string): number {
  let count = 0;
  for (const order of orderStore.values()) {
    if (excludeOrderId && order.id === excludeOrderId) continue;
    if (
      !["Production Confirmed", "Preparing", "Artisan Confirmation Required", "Payment Pending"].includes(
        order.status
      )
    ) {
      continue;
    }
    const hasArtisanMadeToOrder = order.items.some(
      (i) => i.artisanId === artisanId && Boolean(i.madeToOrder || catalogStore.get(i.productId)?.madeToOrder)
    );
    if (hasArtisanMadeToOrder) count += 1;
  }
  return count;
}

export function findAlternativeProducts(
  excludeProductId: string,
  category: string,
  requiredQty: number
) {
  const sameCategory: any[] = [];
  const otherCategory: any[] = [];
  for (const item of catalogStore.values()) {
    if (item.id === excludeProductId || item.status !== "published") continue;
    const artisanCfg = getArtisanSettings(item.artisanId);
    if (artisanCfg.ordersPaused || !artisanCfg.artisanAvailable) continue;
    const avail = Math.max(0, item.quantity - item.reservedQuantity);
    if (!item.madeToOrder && avail < requiredQty) continue;
    const entry = {
      id: item.id,
      productCode: item.productCode,
      name: item.name,
      price: Math.round(item.pricePaise / 100),
      quantity: item.quantity,
      availableQuantity: item.madeToOrder ? 99 : avail,
      category: item.category,
      artisanName: item.artisanName,
      image: item.image || null,
      emoji: item.emoji || "🏺",
    };
    if (item.category === category) sameCategory.push(entry);
    else otherCategory.push(entry);
  }
  return [...sameCategory, ...otherCategory].slice(0, 3);
}

/**
 * Deterministic availability & capacity evaluator.
 * Never fabricates stock or availability; relies strictly on catalogStore, artisanSettingsStore & active orders.
 */
export function evaluateOrderAvailabilityDeterministic(
  order: ServerOrderRecord
): {
  finalStatus:
    | "Confirmed"
    | "Production Confirmed"
    | "Artisan Confirmation Required"
    | "Availability Issue";
  availabilityStatus: "verified_in_stock" | "verified_made_to_order" | "capacity_exceeded" | "unavailable";
  autoAccepted: boolean;
  needsReservation: boolean;
  expectedPrepHours: number;
  expectedPrepText: string;
  checks: any[];
} {
  const checks: any[] = [];
  let hasUnavailable = false;
  let needsArtisanConfirmation = false;
  let hasCapacityExceeded = false;
  let hasMadeToOrder = false;
  let maxPrepHours = 24;

  // Track cumulative requested quantities per product within same order
  const qtyByProduct = new Map<string, number>();
  for (const item of order.items) {
    qtyByProduct.set(item.productId, (qtyByProduct.get(item.productId) || 0) + item.qty);
  }

  for (const item of order.items) {
    const cat = catalogStore.get(item.productId);
    const totalReqForProduct = qtyByProduct.get(item.productId) || item.qty;

    if (!cat || cat.status !== "published") {
      hasUnavailable = true;
      checks.push({
        productId: item.productId,
        productCode: item.productCode,
        name: item.name,
        requestedQty: item.qty,
        stockQuantity: cat?.quantity || 0,
        reservedQuantity: cat?.reservedQuantity || 0,
        availableQty: 0,
        madeToOrder: Boolean(cat?.madeToOrder),
        eligible: false,
        outcome: "AVAILABILITY_ISSUE",
        reason: !cat
          ? "Product listing is no longer in the verified catalog."
          : "Product listing is currently unpublished / draft.",
        estimatedPrepHours: 0,
        alternatives: findAlternativeProducts(item.productId, item.category, item.qty),
      });
      continue;
    }

    const artisanCfg = getArtisanSettings(cat.artisanId);
    const availableQty = Math.max(0, cat.quantity - cat.reservedQuantity);
    const itemPrepHours = cat.estimatedPrepHours || artisanCfg.defaultPrepHours || 24;
    if (itemPrepHours > maxPrepHours) maxPrepHours = itemPrepHours;

    if (cat.madeToOrder) {
      hasMadeToOrder = true;
      const pendingProd = countPendingProductionOrders(cat.artisanId, order.id);
      const capacityOk = pendingProd < artisanCfg.productionCapacity;
      const artisanOpen = artisanCfg.artisanAvailable && !artisanCfg.ordersPaused;

      if (!artisanOpen || !artisanCfg.autoAcceptOrders || !cat.allowAutoAccept || !capacityOk) {
        needsArtisanConfirmation = true;
        if (!capacityOk) hasCapacityExceeded = true;
        const reason = !artisanOpen
          ? `${cat.artisanName} has temporarily paused new orders.`
          : !capacityOk
          ? `Production queue at capacity (${pendingProd}/${artisanCfg.productionCapacity} active made-to-order pieces). Artisan confirmation required.`
          : `${cat.artisanName} requires manual confirmation for this crafted piece.`;
        checks.push({
          productId: cat.id,
          productCode: cat.productCode,
          name: cat.name,
          requestedQty: item.qty,
          stockQuantity: cat.quantity,
          reservedQuantity: cat.reservedQuantity,
          availableQty,
          madeToOrder: true,
          pendingProductionOrders: pendingProd,
          productionCapacity: artisanCfg.productionCapacity,
          eligible: true,
          outcome: "ARTISAN_CONFIRMATION_REQUIRED",
          reason,
          estimatedPrepHours: Math.max(48, itemPrepHours * item.qty),
        });
        maxPrepHours = Math.max(maxPrepHours, 48, itemPrepHours * item.qty);
      } else {
        const prepH = Math.max(48, itemPrepHours);
        maxPrepHours = Math.max(maxPrepHours, prepH);
        checks.push({
          productId: cat.id,
          productCode: cat.productCode,
          name: cat.name,
          requestedQty: item.qty,
          stockQuantity: cat.quantity,
          reservedQuantity: cat.reservedQuantity,
          availableQty,
          madeToOrder: true,
          pendingProductionOrders: pendingProd,
          productionCapacity: artisanCfg.productionCapacity,
          eligible: true,
          outcome: "PRODUCTION_CONFIRMED",
          reason: `Made-to-order slot available (${pendingProd}/${artisanCfg.productionCapacity} queued). Estimated ${Math.round(prepH / 24)} days crafting time.`,
          estimatedPrepHours: prepH,
        });
      }
      continue;
    }

    // Standard ready-stock item
    if (availableQty < totalReqForProduct) {
      hasUnavailable = true;
      const reason =
        cat.quantity <= 0
          ? `"${cat.name}" is currently out of stock (0 units remaining).`
          : availableQty <= 0
          ? `"${cat.name}" has ${cat.quantity} unit(s), all currently reserved in active orders.`
          : `Only ${availableQty} unit(s) available for "${cat.name}" (${cat.reservedQuantity} reserved out of ${cat.quantity}); requested ${totalReqForProduct}.`;
      checks.push({
        productId: cat.id,
        productCode: cat.productCode,
        name: cat.name,
        requestedQty: item.qty,
        stockQuantity: cat.quantity,
        reservedQuantity: cat.reservedQuantity,
        availableQty,
        madeToOrder: false,
        eligible: false,
        outcome: "AVAILABILITY_ISSUE",
        reason,
        estimatedPrepHours: 0,
        alternatives: findAlternativeProducts(cat.id, cat.category, item.qty),
      });
      continue;
    }

    const artisanOpen = artisanCfg.artisanAvailable && !artisanCfg.ordersPaused;
    if (!artisanOpen || !artisanCfg.autoAcceptOrders || !cat.allowAutoAccept) {
      needsArtisanConfirmation = true;
      checks.push({
        productId: cat.id,
        productCode: cat.productCode,
        name: cat.name,
        requestedQty: item.qty,
        stockQuantity: cat.quantity,
        reservedQuantity: cat.reservedQuantity,
        availableQty,
        madeToOrder: false,
        eligible: true,
        outcome: "ARTISAN_CONFIRMATION_REQUIRED",
        reason: !artisanOpen
          ? `${cat.artisanName} has temporarily paused new orders — awaiting artisan confirmation.`
          : `Stock verified (${availableQty} available), awaiting ${cat.artisanName}'s manual approval.`,
        estimatedPrepHours: itemPrepHours,
      });
    } else {
      checks.push({
        productId: cat.id,
        productCode: cat.productCode,
        name: cat.name,
        requestedQty: item.qty,
        stockQuantity: cat.quantity,
        reservedQuantity: cat.reservedQuantity,
        availableQty,
        madeToOrder: false,
        eligible: true,
        outcome: "CONFIRMED",
        reason: `In stock (${availableQty} available). Ready for immediate reservation and dispatch prep.`,
        estimatedPrepHours: itemPrepHours,
      });
    }
  }

  const expectedPrepText =
    maxPrepHours >= 48
      ? `${Math.ceil(maxPrepHours / 24)} days (${hasMadeToOrder ? "artisan made-to-order crafting" : "careful craft packaging"})`
      : `${maxPrepHours} hrs prep before dispatch`;

  if (hasUnavailable) {
    return {
      finalStatus: "Availability Issue",
      availabilityStatus: "unavailable",
      autoAccepted: false,
      needsReservation: false,
      expectedPrepHours: 0,
      expectedPrepText: "Unavailable",
      checks,
    };
  }

  if (needsArtisanConfirmation) {
    return {
      finalStatus: "Artisan Confirmation Required",
      availabilityStatus: hasCapacityExceeded ? "capacity_exceeded" : hasMadeToOrder ? "verified_made_to_order" : "verified_in_stock",
      autoAccepted: false,
      needsReservation: true,
      expectedPrepHours: maxPrepHours,
      expectedPrepText,
      checks,
    };
  }

  if (hasMadeToOrder) {
    return {
      finalStatus: "Production Confirmed",
      availabilityStatus: "verified_made_to_order",
      autoAccepted: true,
      needsReservation: true,
      expectedPrepHours: maxPrepHours,
      expectedPrepText,
      checks,
    };
  }

  return {
    finalStatus: "Confirmed",
    availabilityStatus: "verified_in_stock",
    autoAccepted: true,
    needsReservation: true,
    expectedPrepHours: maxPrepHours,
    expectedPrepText,
    checks,
  };
}

/**
 * Atomic in-memory reservation lock (single-threaded commit with full pre-check + rollback safety).
 * Prevents negative inventory, overselling on concurrent checkouts, and duplicate reservations.
 */
export function reserveOrderInventoryAtomic(
  orderId: string,
  orderCode: string,
  items: ServerOrderItem[],
  expiresAt?: number
): { ok: boolean; deduplicated?: boolean; reservation?: InventoryReservationRecord; error?: string } {
  const existing = inventoryReservations.get(orderId);
  if (existing && existing.status === "RESERVED") {
    return { ok: true, deduplicated: true, reservation: existing };
  }

  // Aggregate requested stock quantities per productId so multi-line duplicates can't bypass checks
  const stockTotals = new Map<string, number>();
  const reservationItems: { productId: string; qty: number; madeToOrder: boolean }[] = [];

  for (const item of items) {
    const cat = catalogStore.get(item.productId);
    if (!cat || cat.status !== "published") {
      return { ok: false, error: `"${item.name}" is no longer available.` };
    }
    reservationItems.push({ productId: cat.id, qty: item.qty, madeToOrder: cat.madeToOrder });
    if (!cat.madeToOrder) {
      stockTotals.set(cat.id, (stockTotals.get(cat.id) || 0) + item.qty);
    }
  }

  // Pre-verify ALL stock lines before mutating ANY record (all-or-nothing atomicity)
  for (const [productId, reqQty] of stockTotals.entries()) {
    const cat = catalogStore.get(productId)!;
    const available = Math.max(0, cat.quantity - cat.reservedQuantity);
    if (available < reqQty) {
      return {
        ok: false,
        error: `Insufficient available inventory for "${cat.name}" (available: ${available}, requested: ${reqQty}).`,
      };
    }
  }

  const now = Date.now();
  // Commit reservations atomically
  for (const [productId, reqQty] of stockTotals.entries()) {
    const cat = catalogStore.get(productId)!;
    const reservedBefore = cat.reservedQuantity;
    const reservedAfter = Math.min(cat.quantity, reservedBefore + reqQty);
    cat.reservedQuantity = reservedAfter;

    inventoryMovements.unshift({
      id: `mov_${now}_${crypto.randomBytes(3).toString("hex")}`,
      productId: cat.id,
      productCode: cat.productCode,
      orderId,
      orderCode,
      movementType: "RESERVE",
      quantityDelta: -reqQty,
      stockBefore: cat.quantity,
      stockAfter: cat.quantity,
      reservedBefore,
      reservedAfter,
      reason: `Reserved ${reqQty} unit(s) for Order ${orderCode}`,
      createdAt: now,
    });
  }

  const reservation: InventoryReservationRecord = {
    id: `res_${now}_${crypto.randomBytes(3).toString("hex")}`,
    orderId,
    orderCode,
    status: "RESERVED",
    items: reservationItems,
    expiresAt,
    createdAt: now,
    updatedAt: now,
  };
  inventoryReservations.set(orderId, reservation);

  if (inventoryMovements.length > 500) inventoryMovements.length = 500;
  return { ok: true, deduplicated: false, reservation };
}

export function releaseOrderInventoryAtomic(
  orderId: string,
  reason: string,
  nextReservationStatus: "RELEASED" | "EXPIRED" = "RELEASED"
): { released: boolean; reservation?: InventoryReservationRecord } {
  const reservation = inventoryReservations.get(orderId);
  if (!reservation || reservation.status !== "RESERVED") {
    return { released: false, reservation };
  }

  const now = Date.now();
  for (const item of reservation.items) {
    if (item.madeToOrder) continue;
    const cat = catalogStore.get(item.productId);
    if (!cat) continue;
    const reservedBefore = cat.reservedQuantity;
    const reservedAfter = Math.max(0, reservedBefore - item.qty);
    cat.reservedQuantity = reservedAfter;

    inventoryMovements.unshift({
      id: `mov_${now}_${crypto.randomBytes(3).toString("hex")}`,
      productId: cat.id,
      productCode: cat.productCode,
      orderId,
      orderCode: reservation.orderCode,
      movementType: "RELEASE",
      quantityDelta: item.qty,
      stockBefore: cat.quantity,
      stockAfter: cat.quantity,
      reservedBefore,
      reservedAfter,
      reason,
      createdAt: now,
    });
  }

  reservation.status = nextReservationStatus;
  reservation.updatedAt = now;
  const order = orderStore.get(orderId);
  if (order) {
    order.reservationStatus = nextReservationStatus;
    order.updatedAt = now;
  }

  return { released: true, reservation };
}

export function fulfillOrderInventoryAtomic(orderId: string, reason: string): { fulfilled: boolean } {
  const reservation = inventoryReservations.get(orderId);
  if (!reservation || reservation.status !== "RESERVED") {
    return { fulfilled: false };
  }

  const now = Date.now();
  for (const item of reservation.items) {
    if (item.madeToOrder) continue;
    const cat = catalogStore.get(item.productId);
    if (!cat) continue;
    const stockBefore = cat.quantity;
    const reservedBefore = cat.reservedQuantity;
    const deduct = Math.min(stockBefore, item.qty);
    cat.quantity = Math.max(0, stockBefore - deduct);
    cat.reservedQuantity = Math.max(0, reservedBefore - deduct);

    inventoryMovements.unshift({
      id: `mov_${now}_${crypto.randomBytes(3).toString("hex")}`,
      productId: cat.id,
      productCode: cat.productCode,
      orderId,
      orderCode: reservation.orderCode,
      movementType: "FULFILL",
      quantityDelta: -deduct,
      stockBefore,
      stockAfter: cat.quantity,
      reservedBefore,
      reservedAfter: cat.reservedQuantity,
      reason,
      createdAt: now,
    });
  }

  reservation.status = "FULFILLED";
  reservation.updatedAt = now;
  const order = orderStore.get(orderId);
  if (order) {
    order.reservationStatus = "FULFILLED";
    order.updatedAt = now;
  }
  return { fulfilled: true };
}

export function buildCatalogSnapshot() {
  return Array.from(catalogStore.values()).map((item) => ({
    id: item.id,
    productCode: item.productCode,
    quantity: item.quantity,
    reservedQuantity: item.reservedQuantity,
    availableQuantity: item.madeToOrder ? 99 : Math.max(0, item.quantity - item.reservedQuantity),
    madeToOrder: item.madeToOrder,
    estimatedPrepHours: item.estimatedPrepHours,
  }));
}

export function createUniqueOrderCode(): string {
  const year = new Date().getFullYear();
  for (let i = 0; i < 100; i++) {
    const num = Math.floor(100000 + Math.random() * 900000);
    const code = `KK-${year}-${num}`;
    if (!orderCodeToId.has(code)) return code;
  }
  return `KK-${year}-${Date.now().toString().slice(-6)}`;
}

export function createUniqueProductCode(): string {
  const existing = new Set(Array.from(catalogStore.values()).map((c) => c.productCode));
  for (let i = 0; i < 100; i++) {
    const num = Math.floor(100000 + Math.random() * 900000);
    const code = `KK-ART-${num}`;
    if (!existing.has(code)) return code;
  }
  return `KK-ART-${Date.now().toString().slice(-6)}`;
}

export function issueAdminSessionToken(): string {
  const token = `kk_adm_${crypto.randomBytes(24).toString("hex")}`;
  const expiresAt = Date.now() + 24 * 60 * 60 * 1000;
  adminSessions.set(token, expiresAt);
  return token;
}

export function isValidAdminToken(token: string | undefined): boolean {
  if (!token) return false;
  const expiresAt = adminSessions.get(token);
  if (!expiresAt) return false;
  if (Date.now() > expiresAt) {
    adminSessions.delete(token);
    return false;
  }
  return true;
}

export function verifyHmacSha256(payload: string, signature: string, secret: string): boolean {
  if (!payload || !signature || !secret) return false;
  const expected = crypto.createHmac("sha256", secret).update(payload).digest("hex");
  const sigBuf = Buffer.from(signature, "utf8");
  const expBuf = Buffer.from(expected, "utf8");
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

export function isLiveCourierConfigured(): boolean {
  return Boolean(process.env.COURIER_API_KEY && process.env.COURIER_API_KEY.trim().length > 0);
}

/**
 * Automatically assigns deterministic courier partner, waybill/tracking reference,
 * and regional dispatch route hub without fabricating live third-party courier API state.
 */
export function assignAutoCourierDetails(
  order: ServerOrderRecord,
  overrideCourier?: string,
  overrideTrackingId?: string
): {
  courierPartner: string;
  trackingId: string;
  courierHub: string;
  courierAutoAssigned: boolean;
  liveCourierEnabled: boolean;
} {
  const liveCourier = isLiveCourierConfigured();
  const city = String(order.shippingDetails?.city || "Destination").trim();
  const state = String(order.shippingDetails?.state || "").trim();
  const pincode = String(order.shippingDetails?.pincode || "").replace(/\D/g, "");
  const orderDigits = (order.orderCode || order.id).replace(/\D/g, "").slice(-6).padStart(6, "1");
  const courierHub = `Artisan Dispatch Hub → ${city}${state ? `, ${state}` : ""}`;

  // If artisan explicitly supplied a custom courier override that differs from the generic placeholder
  if (
    overrideCourier &&
    overrideCourier.trim() &&
    overrideCourier !== "Manual Artisan Dispatch" &&
    overrideCourier !== order.courierPartner
  ) {
    order.courierPartner = overrideCourier.trim();
    if (overrideTrackingId && overrideTrackingId.trim()) {
      order.trackingId = overrideTrackingId.trim();
    }
    order.courierAutoAssigned = false;
    order.courierAssignedAt = Date.now();
    order.courierHub = courierHub;
    order.liveCourierEnabled = liveCourier;
    return {
      courierPartner: order.courierPartner,
      trackingId: order.trackingId,
      courierHub,
      courierAutoAssigned: false,
      liveCourierEnabled: liveCourier,
    };
  }

  // Keep existing auto-assigned courier details if already assigned (unless overrideTrackingId specified)
  if (order.courierAutoAssigned && order.courierPartner && !overrideTrackingId) {
    return {
      courierPartner: order.courierPartner,
      trackingId: order.trackingId,
      courierHub: order.courierHub || courierHub,
      courierAutoAssigned: true,
      liveCourierEnabled: liveCourier,
    };
  }

  let partnerName = "India Post Speed Post";
  let prefix = "IND";

  if (liveCourier) {
    partnerName = "BlueDart Live API";
    prefix = "BLD";
  } else {
    const pinPrefix2 = pincode.slice(0, 2);
    const metroPins = new Set(["11", "40", "56", "60", "70", "50", "38", "41", "30"]);
    const remotePins = new Set(["17", "18", "19", "78", "79", "37"]);

    if (remotePins.has(pinPrefix2)) {
      partnerName = "India Post Speed Post (Auto-Assigned · Manual Tracking)";
      prefix = "IND";
    } else if (order.totalPaise >= 250000 || metroPins.has(pinPrefix2)) {
      partnerName = "BlueDart Express (Auto-Assigned · Manual Tracking)";
      prefix = "BLD";
    } else if (order.items.some((i) => i.category?.toLowerCase().includes("pottery") || i.category?.toLowerCase().includes("ceramic"))) {
      partnerName = "Delhivery Surface (Auto-Assigned · Manual Tracking)";
      prefix = "DLV";
    } else {
      partnerName = "DTDC Courier (Auto-Assigned · Manual Tracking)";
      prefix = "DTD";
    }
  }

  const autoTrackingId = (overrideTrackingId && overrideTrackingId.trim()) || `KK${prefix}${orderDigits}`;

  order.courierPartner = partnerName;
  order.trackingId = autoTrackingId;
  order.courierAutoAssigned = !overrideTrackingId;
  order.courierAssignedAt = Date.now();
  order.courierHub = courierHub;
  order.liveCourierEnabled = liveCourier;

  return {
    courierPartner: partnerName,
    trackingId: autoTrackingId,
    courierHub,
    courierAutoAssigned: order.courierAutoAssigned,
    liveCourierEnabled: liveCourier,
  };
}

export function isRazorpayConfigured(): boolean {
  return Boolean(
    process.env.RAZORPAY_KEY_ID &&
      process.env.RAZORPAY_KEY_ID.trim().length > 0 &&
      process.env.RAZORPAY_KEY_SECRET &&
      process.env.RAZORPAY_KEY_SECRET.trim().length > 0
  );
}
