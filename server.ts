import express from "express";
import path from "path";
import crypto from "crypto";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";
import {
  catalogStore,
  artisanSettingsStore,
  orderStore,
  orderCodeToId,
  idempotencyStore,
  paymentStore,
  paymentAttemptsStore,
  webhookEventsProcessed,
  utrRegistry,
  refundStore,
  inventoryReservations,
  inventoryMovements,
  automationFailures,
  auditLogs,
  RESERVATION_TTL_MS,
  isValidStatusTransition,
  recordAudit,
  recordAutomationFailure,
  getArtisanSettings,
  setArtisanSettings,
  countPendingProductionOrders,
  evaluateOrderAvailabilityDeterministic,
  reserveOrderInventoryAtomic,
  releaseOrderInventoryAtomic,
  fulfillOrderInventoryAtomic,
  buildCatalogSnapshot,
  createUniqueOrderCode,
  createUniqueProductCode,
  issueAdminSessionToken,
  isValidAdminToken,
  verifyHmacSha256,
  isLiveCourierConfigured,
  assignAutoCourierDetails,
  isRazorpayConfigured,
  CatalogItemRecord,
  ServerOrderRecord,
  ServerPaymentRecord,
} from "./server/commerceStore";

dotenv.config();

let aiClient: GoogleGenAI | null = null;
function getGemini(): GoogleGenAI {
  if (!aiClient) {
    aiClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY || "",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return aiClient;
}

// Dedicated v1beta audio client for gemini-3.5-transcribe & gemini-3.8-flash-lite-tts
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY || "",
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

const GEMINI_TEXT_MODELS = ["gemini-helium", "gemini-3.5-flash-lite"] as const;
const modelCooldownUntil = new Map<string, number>();
const orderIntelligenceCache = new Map<string, { meta: any; expiresAt: number }>();
const ORDER_INTELLIGENCE_TTL_MS = 15 * 60 * 1000;

function parseRateLimitInfo(err: unknown): { isRateLimit: boolean; retryMs: number; message: string } {
  const errObj = err as any;
  const rawMsg = String(errObj?.message || errObj || "");
  const status = Number(errObj?.status || errObj?.code || 0);
  const isRateLimit =
    status === 429 ||
    rawMsg.includes("429") ||
    rawMsg.includes("RESOURCE_EXHAUSTED") ||
    rawMsg.toLowerCase().includes("quota exceeded");

  let retryMs = 30000;
  const secMatch = rawMsg.match(/retry(?:\s+in|Delay["']?\s*:\s*["']?)\s*([0-9]+(?:\.[0-9]+)?)s/i);
  if (secMatch) {
    const parsedSec = Math.ceil(Number(secMatch[1]) * 1000);
    if (Number.isFinite(parsedSec) && parsedSec > 0) {
      retryMs = Math.min(Math.max(parsedSec, 3000), 120000);
    }
  }
  return { isRateLimit, retryMs, message: rawMsg };
}

async function runGeminiInteraction(options: {
  input: any;
  systemInstruction?: string;
  jsonSchema?: Record<string, unknown>;
  models?: readonly string[];
  timeoutMs?: number;
}): Promise<string> {
  const ai = getGemini();
  const candidates = options.models || GEMINI_TEXT_MODELS;
  const now = Date.now();
  let lastErr: unknown = null;

  for (const model of candidates) {
    const coolUntil = modelCooldownUntil.get(model) || 0;
    if (coolUntil > now) {
      continue;
    }

    try {
      const payload: any = {
        model,
        input: options.input,
        store: false,
      };
      if (options.systemInstruction) {
        payload.system_instruction = options.systemInstruction;
      }
      if (options.jsonSchema) {
        payload.response_format = {
          type: "text",
          mime_type: "application/json",
          schema: options.jsonSchema,
        };
      }

      let timeoutId: ReturnType<typeof setTimeout> | undefined;
      const interaction = await (options.timeoutMs
        ? Promise.race([
            ai.interactions.create(payload),
            new Promise<never>((_, reject) => {
              timeoutId = setTimeout(() => {
                const timeoutErr: any = new Error("AI request timed out");
                timeoutErr.status = 504;
                reject(timeoutErr);
              }, options.timeoutMs);
            }),
          ]).finally(() => {
            if (timeoutId) clearTimeout(timeoutId);
          })
        : ai.interactions.create(payload));

      return String(interaction.output_text || "").trim();
    } catch (err) {
      lastErr = err;
      const rl = parseRateLimitInfo(err);
      if (rl.isRateLimit) {
        modelCooldownUntil.set(model, Date.now() + rl.retryMs);
        continue;
      }
      throw err;
    }
  }

  if (lastErr) throw lastErr;
  const minCooldownLeft = Math.max(
    1,
    Math.ceil(
      (Math.min(...candidates.map((m) => modelCooldownUntil.get(m) || now + 10000)) - now) / 1000
    )
  );
  const quotaErr: any = new Error(
    `AI quota limit reached temporarily. Please retry in ${minCooldownLeft}s.`
  );
  quotaErr.status = 429;
  throw quotaErr;
}

function mapGeminiErrorHttp(err: unknown, fallbackMessage: string): { status: number; message: string } {
  const rl = parseRateLimitInfo(err);
  if (rl.isRateLimit) {
    const secs = Math.max(1, Math.ceil(rl.retryMs / 1000));
    return {
      status: 429,
      message: `AI rate limit temporarily reached. Please retry in ${secs}s.`,
    };
  }
  const msg = String((err as any)?.message || fallbackMessage);
  if (msg.includes("403") || msg.includes("PERMISSION_DENIED") || msg.includes("API_KEY_INVALID")) {
    return { status: 403, message: msg };
  }
  return { status: 500, message: msg || fallbackMessage };
}

const CANONICAL_VOICE_LANG_MAP: Record<string, string> = {
  "hi-in": "hi-IN",
  hi: "hi-IN",
  hindi: "hi-IN",
  "en-in": "en-IN",
  "en-us": "en-IN",
  "en-gb": "en-IN",
  en: "en-IN",
  english: "en-IN",
  "gu-in": "gu-IN",
  gu: "gu-IN",
  gujarati: "gu-IN",
  "mr-in": "mr-IN",
  mr: "mr-IN",
  marathi: "mr-IN",
  "bn-in": "bn-IN",
  bn: "bn-IN",
  bengali: "bn-IN",
  "ta-in": "ta-IN",
  ta: "ta-IN",
  tamil: "ta-IN",
  "te-in": "te-IN",
  te: "te-IN",
  telugu: "te-IN",
};

const LANGUAGE_LABEL_MAP: Record<string, string> = {
  "hi-IN": "Hindi",
  "en-IN": "English",
  "gu-IN": "Gujarati",
  "mr-IN": "Marathi",
  "bn-IN": "Bengali",
  "ta-IN": "Tamil",
  "te-IN": "Telugu",
};

const VOICE_SCRIPT_REGEX_MAP: Record<string, RegExp> = {
  "hi-IN": /[\u0900-\u097F]/,
  "mr-IN": /[\u0900-\u097F]/,
  "gu-IN": /[\u0A80-\u0AFF]/,
  "bn-IN": /[\u0980-\u09FF]/,
  "ta-IN": /[\u0B80-\u0BFF]/,
  "te-IN": /[\u0C00-\u0C7F]/,
  "en-IN": /[A-Za-z]/,
};

function resolveSupportedVoiceLang(rawCode?: string): string | null {
  if (!rawCode || typeof rawCode !== "string") return null;
  const normalized = rawCode.trim().toLowerCase();
  return CANONICAL_VOICE_LANG_MAP[normalized] || null;
}

function stripJsonCodeFence(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith("```")) {
    return trimmed.replace(/^```(?:json)?\s*/i, "").replace(/```$/i, "").trim();
  }
  return trimmed;
}

function computeAiFulfillmentHeuristic(order: ServerOrderRecord) {
  const totalQty = order.items.reduce((s, i) => s + i.qty, 0);
  const categories = order.items.map((i) => (i.category || "").toLowerCase());
  const hasHeavyCraft = categories.some(
    (c) => c.includes("textile") || c.includes("painting") || c.includes("wood")
  );
  const estimatedPrepHours = hasHeavyCraft ? 36 + totalQty * 6 : 24 + totalQty * 4;
  const state = (order.shippingDetails?.state || "").toLowerCase();
  const isRemote =
    state.includes("assam") ||
    state.includes("manipur") ||
    state.includes("meghalaya") ||
    state.includes("ladakh") ||
    state.includes("andaman") ||
    state.includes("sikkim");

  const delayRisk: "Low" | "Medium" | "High" =
    isRemote ? "High" : totalQty >= 4 || hasHeavyCraft ? "Medium" : "Low";
  const delayReason = isRemote
    ? "Long-distance regional corridor; allow +2 transit days."
    : totalQty >= 4
    ? "Multi-piece hand-finishing & protective artisan packaging needed."
    : "Standard domestic dispatch window on track.";

  const priorityScore =
    (order.paymentStatus === "Successful" ? 40 : 15) +
    (order.totalPaise >= 500000 ? 30 : order.totalPaise >= 200000 ? 15 : 5) +
    (delayRisk === "High" ? 25 : delayRisk === "Medium" ? 10 : 0);

  const priority: "Urgent" | "High" | "Normal" =
    priorityScore >= 70 ? "Urgent" : priorityScore >= 45 ? "High" : "Normal";

  return {
    estimatedPrepHours,
    estimatedPrepText:
      estimatedPrepHours >= 48
        ? `${Math.round(estimatedPrepHours / 24)} days (handmade craft curing & packing)`
        : `${estimatedPrepHours} hrs prep before dispatch`,
    delayRisk,
    delayReason,
    priority,
    priorityScore,
    generatedAt: Date.now(),
  };
}

function getAdminTokenFromReq(req: express.Request): string | undefined {
  const headerToken = req.headers["x-admin-token"];
  if (typeof headerToken === "string" && headerToken) return headerToken;
  const auth = req.headers["authorization"];
  if (typeof auth === "string" && auth.startsWith("Bearer ")) {
    return auth.slice(7).trim();
  }
  return undefined;
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(
    express.json({
      limit: "50mb",
      verify: (req: any, _res, buf) => {
        req.rawBody = buf.toString("utf8");
      },
    })
  );
  app.use(express.urlencoded({ extended: true, limit: "50mb" }));

  // API Health
  app.get("/api/health", (_req, res) => {
    res.json({
      status: "ok",
      app: "KalaKriti",
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
      razorpayConfigured: isRazorpayConfigured(),
      liveCourierConfigured: isLiveCourierConfigured(),
      timestamp: new Date().toISOString(),
    });
  });

  function runExpiredReservationSweep() {
    const now = Date.now();
    for (const [orderId, reservation] of inventoryReservations.entries()) {
      if (reservation.status !== "RESERVED") continue;
      if (!reservation.expiresAt || reservation.expiresAt > now) continue;

      const order = orderStore.get(orderId);
      const payment = order ? paymentStore.get(order.paymentId) : undefined;
      // Never release if payment was verified or manual UTR was submitted for verification
      if (
        payment &&
        (payment.status === "Successful" ||
          payment.gatewaySignatureVerified ||
          payment.status === "Pending Verification" ||
          payment.status === "Under Review" ||
          payment.gateway === "cod")
      ) {
        continue;
      }

      releaseOrderInventoryAtomic(orderId, "Prepaid reservation period expired", "EXPIRED");
      if (order && order.status !== "Delivered" && order.status !== "Cancelled") {
        order.status = "Cancelled";
        order.paymentStatus = "Cancelled";
        order.refundStatus = "Not Applicable";
        order.updatedAt = now;
        order.trackingTimeline = [
          ...(order.trackingTimeline || []),
          {
            date: new Date(now).toLocaleDateString("en-IN", {
              day: "numeric",
              month: "short",
              hour: "2-digit",
              minute: "2-digit",
            }),
            location: "System Automation",
            title: "Reservation Expired — Inventory Released",
            description: "Payment was not completed within the reservation window; reserved stock has been safely released.",
            completed: true,
            current: true,
          },
        ];
        recordAudit("system", "RESERVATION_EXPIRED_RELEASED", { orderCode: order.orderCode }, order.id, order.paymentId);
      }
    }
  }

  // ============================================================================
  // CATALOG SYNC & ARTISAN AUTOMATION SETTINGS
  // ============================================================================
  app.post("/api/catalog/sync", (req, res) => {
    try {
      const { products, artisanSettings, resetStock } = req.body;
      if (!Array.isArray(products)) {
        return res.status(400).json({ error: "products array is required" });
      }
      if (Array.isArray(artisanSettings)) {
        for (const cfg of artisanSettings) {
          if (cfg && cfg.artisanId) {
            setArtisanSettings(String(cfg.artisanId), cfg);
          }
        }
      } else if (artisanSettings && artisanSettings.artisanId) {
        setArtisanSettings(String(artisanSettings.artisanId), artisanSettings);
      }
      const syncedCodes: Record<string, string> = {};
      for (const p of products) {
        if (!p || !p.id) continue;
        const existing = catalogStore.get(p.id);
        const productCode = existing?.productCode || p.productCode || createUniqueProductCode();
        const pricePaise = Math.max(0, Math.round((Number(p.price) || 0) * 100));
        const incomingQty = Math.max(0, Math.floor(Number(p.quantity) || 0));
        // Preserve active server reservations unless explicitly resetting or new item
        const preservedReserved =
          resetStock || !existing
            ? Math.min(incomingQty, Math.max(0, Math.floor(Number(p.reservedQuantity) || 0)))
            : Math.min(incomingQty, existing.reservedQuantity);

        const record: CatalogItemRecord = {
          id: String(p.id),
          productCode,
          name: String(p.name || "Handcrafted Item"),
          category: String(p.category || "Home Decor"),
          pricePaise,
          quantity: incomingQty,
          reservedQuantity: preservedReserved,
          madeToOrder: Boolean(p.madeToOrder),
          estimatedPrepHours: Math.max(4, Math.floor(Number(p.estimatedPrepHours) || 24)),
          allowAutoAccept: p.allowAutoAccept !== false,
          status: p.status === "draft" ? "draft" : "published",
          artisanId: String(p.artisanId || "artisan_1"),
          artisanName: String(p.artisanName || "Master Artisan"),
          emoji: p.emoji || "🏺",
          image: p.imageEnhanced || p.imageOriginal || null,
        };
        catalogStore.set(record.id, record);
        syncedCodes[record.id] = productCode;
      }
      return res.json({
        synced: Object.keys(syncedCodes).length,
        productCodes: syncedCodes,
        catalogSnapshot: buildCatalogSnapshot(),
      });
    } catch (err: any) {
      return res.status(500).json({ error: err.message || "Catalog sync failed" });
    }
  });

  app.get("/api/catalog/snapshot", (_req, res) => {
    runExpiredReservationSweep();
    return res.json({ catalogSnapshot: buildCatalogSnapshot() });
  });

  app.get("/api/artisan/automation-settings/:artisanId", (req, res) => {
    const artisanId = String(req.params.artisanId || "artisan_1");
    const settings = getArtisanSettings(artisanId);
    const pendingProductionOrders = countPendingProductionOrders(artisanId);
    return res.json({ settings, pendingProductionOrders, catalogSnapshot: buildCatalogSnapshot() });
  });

  app.post("/api/artisan/automation-settings", (req, res) => {
    const { artisanId, autoAcceptOrders, ordersPaused, artisanAvailable, productionCapacity, defaultPrepHours } =
      req.body;
    const targetId = String(artisanId || "artisan_1");
    const settings = setArtisanSettings(targetId, {
      autoAcceptOrders,
      ordersPaused,
      artisanAvailable,
      productionCapacity: productionCapacity !== undefined ? Number(productionCapacity) : undefined,
      defaultPrepHours: defaultPrepHours !== undefined ? Number(defaultPrepHours) : undefined,
    });
    recordAudit(targetId, "ARTISAN_AUTOMATION_SETTINGS_UPDATED", settings);
    return res.json({ settings, pendingProductionOrders: countPendingProductionOrders(targetId) });
  });

  // ============================================================================
  // SERVER-AUTHORITATIVE ORDER INITIATION, AUTOMATIC AVAILABILITY CHECK & RESERVATION
  // ============================================================================
  app.post("/api/orders/checkout", async (req, res) => {
    try {
      runExpiredReservationSweep();

      const {
        idempotencyKey,
        customerId,
        items,
        shippingDetails,
        paymentMethod,
        clientTotalPaise,
      } = req.body;

      if (!idempotencyKey || typeof idempotencyKey !== "string") {
        return res.status(400).json({ error: "idempotencyKey is required to prevent duplicate orders" });
      }

      // Return existing order & payment if this idempotencyKey already created an order
      const existingOrderId = idempotencyStore.get(idempotencyKey);
      if (existingOrderId && orderStore.has(existingOrderId)) {
        const existingOrder = orderStore.get(existingOrderId)!;
        const existingPayment = paymentStore.get(existingOrder.paymentId) || null;
        return res.json({
          deduplicated: true,
          availabilityIssue: existingOrder.status === "Availability Issue",
          order: existingOrder,
          payment: existingPayment,
          catalogSnapshot: buildCatalogSnapshot(),
        });
      }

      if (!Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ error: "Cart items cannot be empty" });
      }

      if (
        !shippingDetails?.fullName?.trim() ||
        !shippingDetails?.phone?.trim() ||
        !shippingDetails?.addressLine1?.trim() ||
        !shippingDetails?.city?.trim() ||
        !shippingDetails?.pincode?.trim()
      ) {
        return res.status(400).json({ error: "Complete shipping address fields are required" });
      }

      const resolvedItems: ServerOrderRecord["items"] = [];
      let subtotalPaise = 0;

      for (const reqItem of items) {
        const prodId = String(reqItem?.productId || "");
        const qty = Math.floor(Number(reqItem?.qty) || 0);
        if (!prodId || qty <= 0 || qty > 500) {
          return res.status(400).json({ error: "Invalid product or quantity in cart" });
        }

        const catalogItem = catalogStore.get(prodId);
        if (!catalogItem) {
          return res.status(400).json({
            error: `Product ${prodId} is not present in verified server catalog. Please refresh catalog.`,
          });
        }
        if (catalogItem.pricePaise <= 0) {
          return res.status(400).json({ error: `"${catalogItem.name}" has an invalid price.` });
        }

        // Tamper detection if client supplied unitPrice
        if (reqItem.clientPrice !== undefined) {
          const clientUnitPaise = Math.round(Number(reqItem.clientPrice) * 100);
          if (Math.abs(clientUnitPaise - catalogItem.pricePaise) > 1) {
            recordAudit("customer", "PRICE_TAMPER_REJECTED", {
              productId: prodId,
              clientUnitPaise,
              serverUnitPaise: catalogItem.pricePaise,
            });
            return res.status(400).json({
              error: "Price verification failed against catalog price. Please refresh your cart.",
            });
          }
        }

        const lineTotalPaise = catalogItem.pricePaise * qty;
        subtotalPaise += lineTotalPaise;
        resolvedItems.push({
          productId: catalogItem.id,
          productCode: catalogItem.productCode,
          name: catalogItem.name,
          price: Math.round(catalogItem.pricePaise / 100),
          unitPricePaise: catalogItem.pricePaise,
          lineTotalPaise,
          qty,
          emoji: catalogItem.emoji || "🏺",
          image: catalogItem.image || null,
          category: catalogItem.category,
          artisanId: catalogItem.artisanId,
          artisanName: catalogItem.artisanName,
          madeToOrder: catalogItem.madeToOrder,
        });
      }

      // Shipping rule: free over ₹1999 (199900 paise), else ₹99 (9900 paise)
      const shippingFeePaise = subtotalPaise > 199900 || subtotalPaise === 0 ? 0 : 9900;
      const totalPaise = subtotalPaise + shippingFeePaise;

      if (clientTotalPaise !== undefined && Math.abs(Number(clientTotalPaise) - totalPaise) > 1) {
        recordAudit("customer", "ORDER_TOTAL_TAMPER_REJECTED", {
          clientTotalPaise,
          serverTotalPaise: totalPaise,
        });
        return res.status(400).json({
          error: "Order total verification failed. Server catalog pricing enforced.",
        });
      }

      const now = Date.now();
      const orderId = `order_${now}_${crypto.randomBytes(3).toString("hex")}`;
      const orderCode = createUniqueOrderCode();
      const trackingId = `KKTRK${orderCode.replace(/\D/g, "").slice(-6)}`;
      const paymentId = `pay_${now}_${crypto.randomBytes(3).toString("hex")}`;

      const gateway: "razorpay" | "upi_manual" | "cod" =
        paymentMethod === "RAZORPAY"
          ? "razorpay"
          : paymentMethod === "COD"
          ? "cod"
          : "upi_manual";

      const paymentStatus = gateway === "cod" ? "Pending (On Delivery)" : "Initiated";
      const liveCourier = isLiveCourierConfigured();

      const timeStr = new Date(now).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      });

      // Step 1-2: Save Order initially as "Availability Check Pending"
      const orderRecord: ServerOrderRecord = {
        id: orderId,
        orderCode,
        trackingId,
        idempotencyKey,
        customerId: String(customerId || "cust_current"),
        items: resolvedItems,
        subtotal: Math.round(subtotalPaise / 100),
        shippingFee: Math.round(shippingFeePaise / 100),
        totalAmount: Math.round(totalPaise / 100),
        subtotalPaise,
        shippingFeePaise,
        totalPaise,
        shippingDetails,
        paymentMethod:
          gateway === "razorpay"
            ? "Razorpay"
            : gateway === "cod"
            ? "Cash on Delivery"
            : "UPI QR Manual",
        paymentStatus,
        paymentId,
        transactionId: gateway === "cod" ? "COD_PENDING" : undefined,
        status: "Availability Check Pending",
        availabilityStatus: "pending",
        autoAccepted: false,
        reservationStatus: "NONE",
        courierPartner: liveCourier
          ? "BlueDart Live API"
          : "Manual Artisan Dispatch (Live Courier API Not Enabled)",
        liveCourierEnabled: liveCourier,
        estimatedDelivery: "Calculating...",
        trackingTimeline: [
          {
            date: timeStr,
            location: `${shippingDetails.city || "Central"} Hub`,
            title: "Order Initiated — Availability Check Pending",
            description: `Unique Order ${orderCode} created. Verifying inventory & artisan production capacity...`,
            completed: true,
            current: false,
          },
        ],
        createdAt: now,
        updatedAt: now,
      };

      const paymentRecord: ServerPaymentRecord = {
        id: paymentId,
        orderId,
        orderCode,
        idempotencyKey,
        gateway,
        gatewaySignatureVerified: false,
        amountPaise: totalPaise,
        currency: "INR",
        status: paymentStatus,
        customerName: shippingDetails.fullName,
        createdAt: now,
        updatedAt: now,
      };

      // Step 3-6: Run deterministic evaluation & atomic reservation SYNCHRONOUSLY before any await
      // so concurrent buyers racing for the last units are strictly serialized!
      const evalResult = evaluateOrderAvailabilityDeterministic(orderRecord);
      orderRecord.availabilityChecks = evalResult.checks;
      orderRecord.expectedPrepHours = evalResult.expectedPrepHours;
      orderRecord.expectedPrepText = evalResult.expectedPrepText;

      const deliveryDays = Math.max(3, Math.ceil((evalResult.expectedPrepHours || 24) / 24) + 3);
      orderRecord.estimatedDelivery =
        evalResult.finalStatus === "Availability Issue"
          ? "On Hold — Availability Issue"
          : new Date(now + deliveryDays * 24 * 60 * 60 * 1000).toLocaleDateString("en-IN", {
              day: "numeric",
              month: "short",
              year: "numeric",
            });

      if (evalResult.needsReservation) {
        const expiresAt = gateway === "cod" ? undefined : now + RESERVATION_TTL_MS;
        const resAttempt = reserveOrderInventoryAtomic(orderId, orderCode, resolvedItems, expiresAt);
        if (!resAttempt.ok) {
          // Concurrent reservation exhausted stock
          orderRecord.status = "Availability Issue";
          orderRecord.availabilityStatus = "unavailable";
          orderRecord.autoAccepted = false;
          orderRecord.reservationStatus = "NONE";
          orderRecord.trackingTimeline.push({
            date: timeStr,
            location: "Inventory Lock Engine",
            title: "Availability Issue — Insufficient Stock",
            description: resAttempt.error || "Inventory was reserved by an earlier order.",
            completed: true,
            current: true,
          });
          recordAutomationFailure("ATOMIC_RESERVATION_FAILED", { error: resAttempt.error }, orderId, orderCode);
        } else {
          orderRecord.status = evalResult.finalStatus;
          orderRecord.availabilityStatus = evalResult.availabilityStatus;
          orderRecord.autoAccepted = evalResult.autoAccepted;
          orderRecord.autoAcceptedAt = evalResult.autoAccepted ? now : undefined;
          orderRecord.reservationId = resAttempt.reservation?.id;
          orderRecord.reservationStatus = "RESERVED";
          orderRecord.reservationExpiresAt = expiresAt;
          const courierMeta = assignAutoCourierDetails(orderRecord);
          orderRecord.trackingTimeline.push({
            date: timeStr,
            location: "KalaKriti Automated Fulfillment",
            title:
              evalResult.finalStatus === "Confirmed"
                ? "AI Auto-Accepted, Inventory Reserved & Courier Assigned"
                : evalResult.finalStatus === "Production Confirmed"
                ? "Production Confirmed & Courier Scheduled"
                : "Artisan Confirmation Required",
            description:
              evalResult.finalStatus === "Confirmed"
                ? `All items verified in stock and reserved atomically. Prep: ${evalResult.expectedPrepText}. Auto-assigned courier: ${courierMeta.courierPartner} (Tracking: ${courierMeta.trackingId}).`
                : evalResult.finalStatus === "Production Confirmed"
                ? `Artisan production capacity verified (${evalResult.expectedPrepText}). Auto-assigned courier: ${courierMeta.courierPartner} (Tracking: ${courierMeta.trackingId}).`
                : evalResult.checks.map((c: any) => c.reason).join(" "),
            completed: true,
            current: true,
          });
        }
      } else {
        orderRecord.status = "Availability Issue";
        orderRecord.availabilityStatus = "unavailable";
        orderRecord.autoAccepted = false;
        orderRecord.reservationStatus = "NONE";
        orderRecord.courierPartner = "Pending Availability Resolution";
        const issueReasons = evalResult.checks
          .filter((c: any) => !c.eligible)
          .map((c: any) => c.reason)
          .join(" ");
        orderRecord.trackingTimeline.push({
          date: timeStr,
          location: "Availability Engine",
          title: "Availability Issue Detected",
          description: issueReasons || "One or more requested items lack sufficient stock.",
          completed: true,
          current: true,
        });
        recordAutomationFailure("AVAILABILITY_ISSUE", { reasons: issueReasons }, orderId, orderCode);
      }

      orderRecord.aiFulfillmentMeta = {
        ...computeAiFulfillmentHeuristic(orderRecord),
        estimatedPrepHours: evalResult.expectedPrepHours || 24,
        estimatedPrepText: evalResult.expectedPrepText || "24 hrs prep",
      };

      // Commit to authoritative stores synchronously before any async Gemini enrichment
      orderStore.set(orderId, orderRecord);
      orderCodeToId.set(orderCode, orderId);
      idempotencyStore.set(idempotencyKey, orderId);
      paymentStore.set(paymentId, paymentRecord);
      paymentAttemptsStore.push({
        id: `att_${crypto.randomBytes(4).toString("hex")}`,
        paymentId,
        attemptNumber: 1,
        gateway,
        status: paymentStatus,
        createdAt: now,
      });

      // Optional Gemini AI availability interpretation note (strictly advisory, never alters stock or final status)
      if (process.env.GEMINI_API_KEY) {
        try {
          const summaryText = await runGeminiInteraction({
            input: `Summarize this handicraft order availability decision in 1 concise, helpful sentence for the customer/artisan without changing any stock numbers or order status.
Status: ${orderRecord.status}
Prep Estimate: ${orderRecord.expectedPrepText}
Checks: ${JSON.stringify(
              evalResult.checks.map((c: any) => ({
                name: c.name,
                requested: c.requestedQty,
                available: c.availableQty,
                madeToOrder: c.madeToOrder,
                outcome: c.outcome,
                reason: c.reason,
              }))
            )}`,
          });
          if (summaryText) {
            orderRecord.aiAvailabilityNote = summaryText;
          }
        } catch {
          // Non-fatal advisory note
        }
      }

      recordAudit(
        orderRecord.customerId,
        "ORDER_CHECKOUT_INITIATED",
        {
          orderCode,
          status: orderRecord.status,
          autoAccepted: orderRecord.autoAccepted,
          reservationId: orderRecord.reservationId,
          totalPaise,
          gateway,
        },
        orderId,
        paymentId
      );

      return res.json({
        deduplicated: false,
        availabilityIssue: orderRecord.status === "Availability Issue",
        order: orderRecord,
        payment: paymentRecord,
        catalogSnapshot: buildCatalogSnapshot(),
      });
    } catch (err: any) {
      console.error("Checkout error:", err);
      recordAutomationFailure("CHECKOUT_EXCEPTION", { error: err?.message });
      return res.status(500).json({ error: err.message || "Checkout failed" });
    }
  });

  // ============================================================================
  // B2B WHOLESALE ORDER PLACEMENT (Requires Explicit Artisan Accept / Reject)
  // ============================================================================
  app.post("/api/orders/b2b", (req, res) => {
    try {
      const {
        idempotencyKey,
        customerId,
        productId,
        quantity,
        buyerName,
        companyName,
        phone,
        email,
        requirementNote,
        shippingDetails,
        productFallback,
      } = req.body;

      const qty = Math.floor(Number(quantity) || 0);
      if (!productId || qty <= 0) {
        return res.status(400).json({ error: "Valid product and bulk quantity are required" });
      }
      if (!buyerName?.trim() || !companyName?.trim() || !phone?.trim()) {
        return res.status(400).json({ error: "Buyer name, company name, and phone number are required" });
      }

      if (idempotencyKey && idempotencyStore.has(idempotencyKey)) {
        const existingId = idempotencyStore.get(idempotencyKey)!;
        if (orderStore.has(existingId)) {
          return res.json({
            deduplicated: true,
            order: orderStore.get(existingId),
            catalogSnapshot: buildCatalogSnapshot(),
          });
        }
      }

      let catalogItem = catalogStore.get(String(productId));
      if (!catalogItem && productFallback && productFallback.id) {
        const pricePaise = Math.max(100, Math.round((Number(productFallback.price) || 500) * 100));
        const fallbackRecord: CatalogItemRecord = {
          id: String(productFallback.id),
          productCode: productFallback.productCode || createUniqueProductCode(),
          name: String(productFallback.name || "Handcrafted Item"),
          category: String(productFallback.category || "Home Decor"),
          pricePaise,
          quantity: Math.max(0, Math.floor(Number(productFallback.quantity) || 1)),
          reservedQuantity: 0,
          madeToOrder: true,
          estimatedPrepHours: Math.max(24, Math.floor(Number(productFallback.estimatedPrepHours) || 72)),
          allowAutoAccept: false,
          status: "published",
          artisanId: String(productFallback.artisanId || "artisan_1"),
          artisanName: String(productFallback.artisanName || "Master Artisan"),
          emoji: productFallback.emoji || "🏺",
          image: productFallback.imageEnhanced || productFallback.imageOriginal || null,
        };
        catalogStore.set(fallbackRecord.id, fallbackRecord);
        catalogItem = fallbackRecord;
      }

      if (!catalogItem) {
        return res.status(404).json({ error: "Selected product was not found in catalog" });
      }

      const unitPrice = Math.max(1, Math.round(catalogItem.pricePaise / 100));
      const subtotalPaise = catalogItem.pricePaise * qty;
      const shippingFeePaise = 0; // Bulk B2B wholesale freight included / coordinated with artisan
      const totalPaise = subtotalPaise + shippingFeePaise;

      const now = Date.now();
      const orderId = `order_b2b_${now}_${crypto.randomBytes(3).toString("hex")}`;
      const orderCode = createUniqueOrderCode();
      const trackingId = `KKTRK${orderCode.replace(/\D/g, "").slice(-6)}`;
      const paymentId = `pay_b2b_${now}_${crypto.randomBytes(3).toString("hex")}`;
      const liveCourier = isLiveCourierConfigured();

      const timeStr = new Date(now).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      });

      const resolvedShipping = {
        fullName: `${buyerName.trim()} (${companyName.trim()})`,
        phone: phone.trim(),
        email: email?.trim() || "",
        addressLine1: shippingDetails?.addressLine1?.trim() || `${companyName.trim()} Corporate Receiving`,
        addressLine2: shippingDetails?.addressLine2?.trim() || "",
        city: shippingDetails?.city?.trim() || "Mumbai",
        state: shippingDetails?.state?.trim() || "Maharashtra",
        pincode: shippingDetails?.pincode?.trim() || "400001",
        landmark: shippingDetails?.landmark?.trim() || "",
        deliveryNotes: requirementNote?.trim()
          ? `B2B Order (${companyName.trim()}): ${requirementNote.trim()}`
          : `B2B Wholesale Order for ${companyName.trim()}`,
      };

      const expectedPrepHours = Math.max(72, Math.min(24 * 21, qty * 2));
      const expectedPrepText = `${Math.ceil(expectedPrepHours / 24)} days bulk crafting & QA`;
      const deliveryDays = Math.ceil(expectedPrepHours / 24) + 4;

      const orderRecord: ServerOrderRecord = {
        id: orderId,
        orderCode,
        trackingId,
        idempotencyKey: idempotencyKey || orderId,
        customerId: String(customerId || `b2b_${now}`),
        items: [
          {
            productId: catalogItem.id,
            productCode: catalogItem.productCode,
            name: catalogItem.name,
            price: unitPrice,
            unitPricePaise: catalogItem.pricePaise,
            lineTotalPaise: subtotalPaise,
            qty,
            emoji: catalogItem.emoji || "🏺",
            image: catalogItem.image || null,
            category: catalogItem.category,
            artisanId: catalogItem.artisanId,
            artisanName: catalogItem.artisanName,
            madeToOrder: true,
          },
        ],
        subtotal: Math.round(subtotalPaise / 100),
        shippingFee: 0,
        totalAmount: Math.round(totalPaise / 100),
        subtotalPaise,
        shippingFeePaise,
        totalPaise,
        shippingDetails: resolvedShipping,
        paymentMethod: "B2B Wholesale Invoice",
        paymentStatus: "Pending (On Delivery)",
        paymentId,
        status: "Artisan Confirmation Required",
        availabilityStatus: "verified_made_to_order",
        autoAccepted: false,
        reservationStatus: "NONE",
        courierPartner: liveCourier
          ? "BlueDart Live API"
          : "Manual Artisan Dispatch (Live Courier API Not Enabled)",
        liveCourierEnabled: liveCourier,
        estimatedDelivery: new Date(now + deliveryDays * 24 * 60 * 60 * 1000).toLocaleDateString("en-IN", {
          day: "numeric",
          month: "short",
          year: "numeric",
        }),
        expectedPrepHours,
        expectedPrepText,
        isB2B: true,
        b2bCompanyName: companyName.trim(),
        b2bRequirementNote: requirementNote?.trim() || "",
        trackingTimeline: [
          {
            date: timeStr,
            location: `${resolvedShipping.city} B2B Desk`,
            title: "B2B Wholesale Order Placed — Awaiting Artisan Acceptance",
            description: `${companyName.trim()} placed a bulk order for ${qty} × ${catalogItem.name}. Sent to ${catalogItem.artisanName} to accept or reject.`,
            completed: true,
            current: true,
          },
        ],
        createdAt: now,
        updatedAt: now,
      };

      assignAutoCourierDetails(orderRecord);
      orderRecord.aiFulfillmentMeta = {
        ...computeAiFulfillmentHeuristic(orderRecord),
        estimatedPrepHours: expectedPrepHours,
        estimatedPrepText: expectedPrepText,
        priority: "High",
        priorityScore: 80,
      };

      orderStore.set(orderId, orderRecord);
      orderCodeToId.set(orderCode, orderId);
      if (idempotencyKey) idempotencyStore.set(idempotencyKey, orderId);
      paymentStore.set(paymentId, {
        id: paymentId,
        orderId,
        orderCode,
        idempotencyKey: idempotencyKey || orderId,
        gateway: "cod",
        gatewaySignatureVerified: false,
        amountPaise: totalPaise,
        currency: "INR",
        status: "Pending (On Delivery)",
        customerName: resolvedShipping.fullName,
        createdAt: now,
        updatedAt: now,
      });

      recordAudit(
        orderRecord.customerId,
        "B2B_ORDER_PLACED",
        { orderCode, companyName: orderRecord.b2bCompanyName, qty, productId: catalogItem.id },
        orderId,
        paymentId
      );

      return res.json({
        deduplicated: false,
        order: orderRecord,
        catalogSnapshot: buildCatalogSnapshot(),
      });
    } catch (err: any) {
      return res.status(500).json({ error: err.message || "Failed to place B2B order" });
    }
  });

  // ============================================================================
  // CUSTOMER ORDER MODIFICATION FOR AVAILABILITY ISSUES (Swap alternative / Adjust Qty)
  // ============================================================================
  app.post("/api/orders/:orderId/modify", (req, res) => {
    try {
      const { orderId } = req.params;
      const { items } = req.body;
      const order = orderStore.get(orderId);
      if (!order) {
        return res.status(404).json({ error: "Order not found" });
      }
      if (order.status !== "Availability Issue" && order.status !== "Artisan Confirmation Required") {
        return res.status(400).json({ error: `Cannot modify items when order status is "${order.status}"` });
      }
      if (!Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ error: "Updated items array cannot be empty" });
      }

      const resolvedItems: ServerOrderRecord["items"] = [];
      let subtotalPaise = 0;
      for (const reqItem of items) {
        const cat = catalogStore.get(String(reqItem?.productId || ""));
        const qty = Math.floor(Number(reqItem?.qty) || 0);
        if (!cat || qty <= 0) {
          return res.status(400).json({ error: "Invalid replacement product or quantity" });
        }
        const lineTotalPaise = cat.pricePaise * qty;
        subtotalPaise += lineTotalPaise;
        resolvedItems.push({
          productId: cat.id,
          productCode: cat.productCode,
          name: cat.name,
          price: Math.round(cat.pricePaise / 100),
          unitPricePaise: cat.pricePaise,
          lineTotalPaise,
          qty,
          emoji: cat.emoji || "🏺",
          image: cat.image || null,
          category: cat.category,
          artisanId: cat.artisanId,
          artisanName: cat.artisanName,
          madeToOrder: cat.madeToOrder,
        });
      }

      const shippingFeePaise = subtotalPaise > 199900 || subtotalPaise === 0 ? 0 : 9900;
      const totalPaise = subtotalPaise + shippingFeePaise;
      order.items = resolvedItems;
      order.subtotalPaise = subtotalPaise;
      order.shippingFeePaise = shippingFeePaise;
      order.totalPaise = totalPaise;
      order.subtotal = Math.round(subtotalPaise / 100);
      order.shippingFee = Math.round(shippingFeePaise / 100);
      order.totalAmount = Math.round(totalPaise / 100);

      const payment = paymentStore.get(order.paymentId);
      if (payment && payment.status !== "Successful") {
        payment.amountPaise = totalPaise;
        payment.updatedAt = Date.now();
      }

      // Release any previous partial reservation before re-evaluating
      releaseOrderInventoryAtomic(order.id, "Order modified by customer");
      const evalResult = evaluateOrderAvailabilityDeterministic(order);
      order.availabilityChecks = evalResult.checks;
      order.expectedPrepHours = evalResult.expectedPrepHours;
      order.expectedPrepText = evalResult.expectedPrepText;

      const now = Date.now();
      const timeStr = new Date(now).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      });

      if (evalResult.needsReservation) {
        const expiresAt = payment?.gateway === "cod" ? undefined : now + RESERVATION_TTL_MS;
        const resAttempt = reserveOrderInventoryAtomic(order.id, order.orderCode, resolvedItems, expiresAt);
        if (resAttempt.ok) {
          order.status = evalResult.finalStatus;
          order.availabilityStatus = evalResult.availabilityStatus;
          order.autoAccepted = evalResult.autoAccepted;
          order.autoAcceptedAt = evalResult.autoAccepted ? now : undefined;
          order.reservationId = resAttempt.reservation?.id;
          order.reservationStatus = "RESERVED";
          order.reservationExpiresAt = expiresAt;
          const courierMeta = assignAutoCourierDetails(order);
          order.trackingTimeline.push({
            date: timeStr,
            location: "Availability Engine",
            title: `Order Modified → ${evalResult.finalStatus}`,
            description: `Updated selection verified and inventory reserved. Auto-assigned courier: ${courierMeta.courierPartner} (Tracking: ${courierMeta.trackingId}).`,
            completed: true,
            current: true,
          });
        } else {
          order.status = "Availability Issue";
          order.availabilityStatus = "unavailable";
        }
      } else {
        order.status = "Availability Issue";
        order.availabilityStatus = "unavailable";
      }

      order.updatedAt = now;
      return res.json({
        availabilityIssue: order.status === "Availability Issue",
        order,
        payment,
        catalogSnapshot: buildCatalogSnapshot(),
      });
    } catch (err: any) {
      return res.status(500).json({ error: err.message || "Failed to modify order" });
    }
  });

  // ============================================================================
  // RAZORPAY ORDER CREATION & HMAC VERIFICATION
  // ============================================================================
  app.post("/api/payments/razorpay/create-order", async (req, res) => {
    try {
      const { orderId } = req.body;
      const order = orderStore.get(String(orderId || ""));
      if (!order) {
        return res.status(404).json({ error: "Order not found" });
      }
      if (order.status === "Availability Issue" || order.status === "Cancelled") {
        return res.status(409).json({
          error: `Cannot pay for order ${order.orderCode} because status is "${order.status}".`,
        });
      }
      const payment = paymentStore.get(order.paymentId);
      if (!payment) {
        return res.status(404).json({ error: "Payment record not found" });
      }

      // Already paid check
      if (payment.status === "Successful") {
        return res.json({
          configured: isRazorpayConfigured(),
          alreadyPaid: true,
          order,
          payment,
        });
      }

      if (!isRazorpayConfigured()) {
        return res.status(503).json({
          configured: false,
          mode: "unconfigured",
          error:
            "Razorpay gateway keys (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET) are not configured on the server. Use Manual UPI QR (with verification) or Cash on Delivery.",
        });
      }

      // Reuse existing gatewayOrderId if already created (prevents double charge)
      if (payment.gatewayOrderId) {
        return res.json({
          configured: true,
          razorpayOrderId: payment.gatewayOrderId,
          amountPaise: payment.amountPaise,
          currency: "INR",
          keyId: process.env.RAZORPAY_KEY_ID,
          order,
          payment,
        });
      }

      const authHeader = Buffer.from(
        `${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`
      ).toString("base64");

      const rpRes = await fetch("https://api.razorpay.com/v1/orders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Basic ${authHeader}`,
        },
        body: JSON.stringify({
          amount: payment.amountPaise,
          currency: "INR",
          receipt: order.orderCode,
          notes: {
            order_id: order.id,
            order_code: order.orderCode,
          },
        }),
      });

      const rpData: any = await rpRes.json();
      if (!rpRes.ok || !rpData?.id) {
        paymentAttemptsStore.push({
          id: `att_${crypto.randomBytes(4).toString("hex")}`,
          paymentId: payment.id,
          attemptNumber: paymentAttemptsStore.filter((a) => a.paymentId === payment.id).length + 1,
          gateway: "razorpay",
          status: "Failed",
          errorCode: rpData?.error?.code || "RAZORPAY_CREATE_FAILED",
          errorDescription: rpData?.error?.description || "Unable to create Razorpay order",
          createdAt: Date.now(),
        });
        return res.status(502).json({
          configured: true,
          error: rpData?.error?.description || "Failed to initialize Razorpay order",
        });
      }

      payment.gatewayOrderId = rpData.id;
      payment.status = "Pending";
      payment.updatedAt = Date.now();
      order.gatewayOrderId = rpData.id;
      order.paymentStatus = "Pending";
      order.updatedAt = Date.now();

      recordAudit(
        order.customerId,
        "RAZORPAY_ORDER_CREATED",
        { gatewayOrderId: rpData.id, amountPaise: payment.amountPaise },
        order.id,
        payment.id
      );

      return res.json({
        configured: true,
        razorpayOrderId: rpData.id,
        amountPaise: payment.amountPaise,
        currency: "INR",
        keyId: process.env.RAZORPAY_KEY_ID,
        order,
        payment,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err.message || "Razorpay order creation failed" });
    }
  });

  app.post("/api/payments/razorpay/verify", (req, res) => {
    try {
      const { orderId, razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;
      const order = orderStore.get(String(orderId || ""));
      if (!order) {
        return res.status(404).json({ error: "Order not found" });
      }
      const payment = paymentStore.get(order.paymentId);
      if (!payment) {
        return res.status(404).json({ error: "Payment record not found" });
      }

      if (!process.env.RAZORPAY_KEY_SECRET) {
        return res.status(503).json({
          error: "RAZORPAY_KEY_SECRET is not configured; cannot verify signature.",
        });
      }

      if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
        return res.status(400).json({ error: "Missing Razorpay payment signature fields" });
      }

      if (payment.gatewayOrderId && payment.gatewayOrderId !== razorpay_order_id) {
        recordAudit(
          order.customerId,
          "RAZORPAY_ORDER_ID_MISMATCH",
          { expected: payment.gatewayOrderId, received: razorpay_order_id },
          order.id,
          payment.id
        );
        return res.status(400).json({ error: "Gateway order ID mismatch" });
      }

      const valid = verifyHmacSha256(
        `${razorpay_order_id}|${razorpay_payment_id}`,
        razorpay_signature,
        process.env.RAZORPAY_KEY_SECRET
      );

      if (!valid) {
        payment.status = "Failed";
        payment.updatedAt = Date.now();
        order.paymentStatus = "Failed";
        order.updatedAt = Date.now();
        paymentAttemptsStore.push({
          id: `att_${crypto.randomBytes(4).toString("hex")}`,
          paymentId: payment.id,
          attemptNumber: paymentAttemptsStore.filter((a) => a.paymentId === payment.id).length + 1,
          gateway: "razorpay",
          status: "Failed",
          errorCode: "INVALID_SIGNATURE",
          errorDescription: "HMAC SHA-256 signature verification failed",
          createdAt: Date.now(),
        });
        recordAudit(order.customerId, "RAZORPAY_SIGNATURE_INVALID", { razorpay_payment_id }, order.id, payment.id);
        return res.status(400).json({ error: "Invalid payment signature. Verification failed." });
      }

      payment.gatewayPaymentId = razorpay_payment_id;
      payment.gatewaySignatureVerified = true;
      payment.status = "Successful";
      payment.verificationNote = "Verified via Razorpay HMAC SHA-256 signature";
      payment.updatedAt = Date.now();

      order.gatewayPaymentId = razorpay_payment_id;
      order.transactionId = razorpay_payment_id;
      order.paymentStatus = "Successful";
      order.reservationExpiresAt = undefined;
      const resRec = inventoryReservations.get(order.id);
      if (resRec) resRec.expiresAt = undefined;
      if (order.status === "Payment Pending") {
        order.status = order.items.some((i) => i.madeToOrder) ? "Production Confirmed" : "Confirmed";
      }
      order.aiFulfillmentMeta = computeAiFulfillmentHeuristic(order);
      order.updatedAt = Date.now();

      paymentAttemptsStore.push({
        id: `att_${crypto.randomBytes(4).toString("hex")}`,
        paymentId: payment.id,
        attemptNumber: paymentAttemptsStore.filter((a) => a.paymentId === payment.id).length + 1,
        gateway: "razorpay",
        status: "Successful",
        createdAt: Date.now(),
      });

      recordAudit(
        order.customerId,
        "RAZORPAY_PAYMENT_VERIFIED",
        { razorpay_order_id, razorpay_payment_id },
        order.id,
        payment.id
      );

      return res.json({ verified: true, order, payment, catalogSnapshot: buildCatalogSnapshot() });
    } catch (err: any) {
      return res.status(500).json({ error: err.message || "Payment verification error" });
    }
  });

  // ============================================================================
  // MANUAL UPI QR SUBMISSION (Explicit Pending Verification / Under Review — NEVER auto-settled)
  // ============================================================================
  app.post("/api/payments/upi-manual", (req, res) => {
    try {
      const { orderId, utrNumber } = req.body;
      const order = orderStore.get(String(orderId || ""));
      if (!order) {
        return res.status(404).json({ error: "Order not found" });
      }
      if (order.status === "Availability Issue" || order.status === "Cancelled") {
        return res.status(409).json({
          error: `Cannot record UPI payment while order status is "${order.status}".`,
        });
      }
      const payment = paymentStore.get(order.paymentId);
      if (!payment) {
        return res.status(404).json({ error: "Payment record not found" });
      }

      const cleanUtr = String(utrNumber || "").replace(/\D/g, "");
      if (cleanUtr.length !== 12) {
        return res.status(400).json({ error: "A strictly 12-digit numeric UPI UTR is required" });
      }

      // Duplicate payment check if already verified or already submitted same UTR for same order
      if (payment.status === "Successful") {
        return res.json({ deduplicated: true, order, payment });
      }

      const existingOrdersForUtr = utrRegistry.get(cleanUtr) || [];
      const reusedAcrossOrder = existingOrdersForUtr.some((oid) => oid !== order.id);

      if (!existingOrdersForUtr.includes(order.id)) {
        utrRegistry.set(cleanUtr, [...existingOrdersForUtr, order.id]);
      }

      const newStatus = reusedAcrossOrder ? "Under Review" : "Pending Verification";
      payment.gateway = "upi_manual";
      payment.utrNumber = cleanUtr;
      payment.gatewaySignatureVerified = false;
      payment.duplicateUtrFlag = reusedAcrossOrder;
      payment.status = newStatus;
      payment.verificationNote = reusedAcrossOrder
        ? "Duplicate UTR detected across multiple orders — flagged for admin review."
        : "Manual UPI UTR submitted by customer. Pending artisan/admin settlement verification.";
      payment.updatedAt = Date.now();

      order.paymentMethod = "UPI QR Manual";
      order.paymentStatus = newStatus;
      order.upiTransactionId = cleanUtr;
      order.transactionId = cleanUtr;
      order.updatedAt = Date.now();

      paymentAttemptsStore.push({
        id: `att_${crypto.randomBytes(4).toString("hex")}`,
        paymentId: payment.id,
        attemptNumber: paymentAttemptsStore.filter((a) => a.paymentId === payment.id).length + 1,
        gateway: "upi_manual",
        status: newStatus,
        errorCode: reusedAcrossOrder ? "DUPLICATE_UTR_DETECTED" : undefined,
        errorDescription: payment.verificationNote,
        createdAt: Date.now(),
      });

      recordAudit(
        order.customerId,
        reusedAcrossOrder ? "UPI_MANUAL_DUPLICATE_UTR_FLAGGED" : "UPI_MANUAL_UTR_SUBMITTED",
        { utr: cleanUtr, status: newStatus },
        order.id,
        payment.id
      );

      return res.json({
        order,
        payment,
        warning: reusedAcrossOrder
          ? "This UTR was previously used on another order and has been placed Under Review."
          : undefined,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err.message || "Failed to record manual UPI UTR" });
    }
  });

  // ============================================================================
  // COD CONFIRMATION & PAYMENT RECONCILIATION / FAILURE / CANCEL
  // ============================================================================
  app.post("/api/payments/cod", (req, res) => {
    const { orderId } = req.body;
    const order = orderStore.get(String(orderId || ""));
    if (!order) return res.status(404).json({ error: "Order not found" });
    if (order.status === "Availability Issue" || order.status === "Cancelled") {
      return res.status(409).json({
        error: `Cannot confirm Cash on Delivery while order status is "${order.status}".`,
      });
    }
    const payment = paymentStore.get(order.paymentId);
    if (payment) {
      payment.gateway = "cod";
      payment.status = "Pending (On Delivery)";
      payment.updatedAt = Date.now();
    }
    order.paymentMethod = "Cash on Delivery";
    order.paymentStatus = "Pending (On Delivery)";
    order.transactionId = "COD_PENDING";
    order.reservationExpiresAt = undefined;
    const resRec = inventoryReservations.get(order.id);
    if (resRec) resRec.expiresAt = undefined;
    order.updatedAt = Date.now();
    return res.json({ order, payment, catalogSnapshot: buildCatalogSnapshot() });
  });

  app.post("/api/orders/:orderId/check-expiry", (req, res) => {
    const { orderId } = req.params;
    const { forceExpireForTest } = req.body || {};
    const order = orderStore.get(orderId);
    if (!order) return res.status(404).json({ error: "Order not found" });
    const resRec = inventoryReservations.get(orderId);
    if (forceExpireForTest && resRec && resRec.status === "RESERVED") {
      resRec.expiresAt = Date.now() - 1000;
    }
    runExpiredReservationSweep();
    return res.json({
      order: orderStore.get(orderId),
      reservation: inventoryReservations.get(orderId) || null,
      catalogSnapshot: buildCatalogSnapshot(),
    });
  });

  app.post("/api/payments/reconcile", (req, res) => {
    runExpiredReservationSweep();
    const { idempotencyKey, orderCode, orderId } = req.body;
    const resolvedOrderId =
      (orderId && String(orderId)) ||
      (idempotencyKey && idempotencyStore.get(String(idempotencyKey))) ||
      (orderCode && orderCodeToId.get(String(orderCode)));

    if (!resolvedOrderId || !orderStore.has(resolvedOrderId)) {
      return res.status(404).json({ found: false, error: "No pending order found to reconcile" });
    }
    const order = orderStore.get(resolvedOrderId)!;
    const payment = paymentStore.get(order.paymentId) || null;
    return res.json({ found: true, order, payment, catalogSnapshot: buildCatalogSnapshot() });
  });

  app.post("/api/payments/:paymentId/status", (req, res) => {
    const { paymentId } = req.params;
    const { status, errorCode, errorDescription } = req.body;
    const payment = paymentStore.get(paymentId);
    if (!payment) return res.status(404).json({ error: "Payment not found" });
    if (!["Failed", "Cancelled", "Pending"].includes(status)) {
      return res.status(400).json({ error: "Invalid client transition status" });
    }
    if (payment.status === "Successful" || payment.gatewaySignatureVerified) {
      return res.status(409).json({ error: "Cannot downgrade a verified successful payment" });
    }
    payment.status = status;
    payment.updatedAt = Date.now();
    const order = orderStore.get(payment.orderId);
    if (order) {
      order.paymentStatus = status;
      order.updatedAt = Date.now();
      if (status === "Failed" || status === "Cancelled") {
        releaseOrderInventoryAtomic(payment.orderId, `Prepaid payment ${status}: ${errorDescription || ""}`);
        if (order.status !== "Delivered") {
          order.status = "Cancelled";
          order.refundStatus = "Not Applicable";
        }
      }
    }
    paymentAttemptsStore.push({
      id: `att_${crypto.randomBytes(4).toString("hex")}`,
      paymentId: payment.id,
      attemptNumber: paymentAttemptsStore.filter((a) => a.paymentId === payment.id).length + 1,
      gateway: payment.gateway,
      status,
      errorCode,
      errorDescription,
      createdAt: Date.now(),
    });
    recordAudit("customer", `PAYMENT_${status.toUpperCase()}`, { errorCode, errorDescription }, payment.orderId, payment.id);
    return res.json({ order, payment, catalogSnapshot: buildCatalogSnapshot() });
  });

  // ============================================================================
  // RAZORPAY WEBHOOK (HMAC SHA-256 + event_id deduplication)
  // ============================================================================
  app.post("/api/webhooks/razorpay", (req: any, res) => {
    try {
      const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
      if (!secret) {
        return res.status(503).json({ error: "RAZORPAY_WEBHOOK_SECRET is not configured" });
      }
      const signature = req.headers["x-razorpay-signature"];
      if (typeof signature !== "string" || !verifyHmacSha256(req.rawBody || JSON.stringify(req.body), signature, secret)) {
        return res.status(401).json({ error: "Invalid webhook signature" });
      }

      const eventId =
        (typeof req.headers["x-razorpay-event-id"] === "string" && req.headers["x-razorpay-event-id"]) ||
        req.body?.id ||
        `${req.body?.event}_${req.body?.payload?.payment?.entity?.id || Date.now()}`;

      if (webhookEventsProcessed.has(eventId)) {
        return res.json({ status: "duplicate_ignored", eventId });
      }
      webhookEventsProcessed.add(eventId);

      const eventType = req.body?.event;
      const entity = req.body?.payload?.payment?.entity;
      const refundEntity = req.body?.payload?.refund?.entity;

      if (entity?.order_id) {
        const payment = Array.from(paymentStore.values()).find(
          (p) => p.gatewayOrderId === entity.order_id
        );
        if (payment) {
          const order = orderStore.get(payment.orderId);
          if (eventType === "payment.captured") {
            payment.gatewayPaymentId = entity.id;
            payment.gatewaySignatureVerified = true;
            payment.status = "Successful";
            payment.verificationNote = "Confirmed by Razorpay webhook";
            payment.updatedAt = Date.now();
            if (order) {
              order.paymentStatus = "Successful";
              order.gatewayPaymentId = entity.id;
              order.transactionId = entity.id;
              order.reservationExpiresAt = undefined;
              const resRec = inventoryReservations.get(order.id);
              if (resRec) resRec.expiresAt = undefined;
              if (order.status === "Payment Pending") {
                order.status = order.items.some((i) => i.madeToOrder) ? "Production Confirmed" : "Confirmed";
              }
              order.updatedAt = Date.now();
            }
          } else if (eventType === "payment.failed") {
            if (payment.status !== "Successful") {
              payment.status = "Failed";
              payment.verificationNote = entity.error_description || "Payment failed at gateway";
              payment.updatedAt = Date.now();
              if (order) {
                order.paymentStatus = "Failed";
                order.updatedAt = Date.now();
              }
            }
          }
          recordAudit("razorpay_webhook", `WEBHOOK_${eventType}`, { eventId, entityId: entity.id }, payment.orderId, payment.id);
        }
      }

      if (refundEntity?.payment_id && (eventType === "refund.processed" || eventType === "refund.failed")) {
        const refund = Array.from(refundStore.values()).find((r) => {
          const p = paymentStore.get(r.paymentId);
          return p?.gatewayPaymentId === refundEntity.payment_id;
        });
        if (refund) {
          refund.status = eventType === "refund.processed" ? "Refunded" : "Failed";
          refund.gatewayRefundId = refundEntity.id;
          refund.updatedAt = Date.now();
          const payment = paymentStore.get(refund.paymentId);
          const order = orderStore.get(refund.orderId);
          if (payment && refund.status === "Refunded") {
            payment.status = "Refunded";
            payment.updatedAt = Date.now();
          }
          if (order && refund.status === "Refunded") {
            order.paymentStatus = "Refunded";
            order.refundStatus = "Refunded";
            order.updatedAt = Date.now();
          }
        }
      }

      return res.json({ status: "processed", eventId });
    } catch (err: any) {
      return res.status(500).json({ error: err.message || "Webhook processing failed" });
    }
  });

  // ============================================================================
  // ORDER STATUS AUTOMATION, VALIDATED TRANSITIONS & CANCELLATION / REFUNDS
  // ============================================================================
  app.post("/api/orders/:orderId/status", (req, res) => {
    const { orderId } = req.params;
    const { status, courierPartner, trackingId, note } = req.body;
    const order = orderStore.get(orderId);
    if (!order) {
      return res.status(404).json({ error: "Order not found on server" });
    }

    if (status && !isValidStatusTransition(order.status, status)) {
      recordAutomationFailure(
        "INVALID_STATUS_TRANSITION",
        { from: order.status, to: status },
        order.id,
        order.orderCode
      );
      return res.status(400).json({
        error: `Invalid order status transition from "${order.status}" to "${status}".`,
      });
    }

    const nextStatus = status || order.status;
    // If transitioning retail order from Artisan Confirmation Required -> Confirmed / Production Confirmed / Preparing, ensure stock reserved
    // B2B bulk orders are batch-crafted upon artisan acceptance and are not blocked by retail shelf counts
    if (
      !order.isB2B &&
      ["Confirmed", "Production Confirmed", "Preparing"].includes(nextStatus) &&
      order.reservationStatus !== "RESERVED" &&
      order.reservationStatus !== "FULFILLED"
    ) {
      const resAttempt = reserveOrderInventoryAtomic(order.id, order.orderCode, order.items);
      if (!resAttempt.ok) {
        return res.status(409).json({
          error: resAttempt.error || "Cannot confirm order due to insufficient inventory.",
        });
      }
      order.reservationId = resAttempt.reservation?.id;
      order.reservationStatus = "RESERVED";
    }

    // Release reserved stock if moved to Availability Issue, Rejected by Artisan, or Cancelled
    if (
      ["Availability Issue", "Rejected by Artisan", "Cancelled"].includes(nextStatus) &&
      order.reservationStatus === "RESERVED"
    ) {
      releaseOrderInventoryAtomic(order.id, `Order transitioned to ${nextStatus}`);
      order.reservationStatus = "RELEASED";
      order.reservationExpiresAt = undefined;
    }

    if (nextStatus === "Rejected by Artisan") {
      order.artisanRejectionReason = note || "Order declined by artisan workshop.";
      if (order.paymentStatus === "Initiated" || order.paymentStatus === "Pending (On Delivery)") {
        order.paymentStatus = "Cancelled";
      }
    }

    // Finalize reserved stock into physical deduction on Shipped / Packed & Dispatched / Delivered
    if (
      ["Shipped", "Packed & Dispatched", "Out for Delivery", "Delivered"].includes(nextStatus) &&
      order.reservationStatus === "RESERVED"
    ) {
      fulfillOrderInventoryAtomic(order.id, `Order transitioned to ${nextStatus}`);
    }

    order.status = nextStatus;
    if (
      ["Confirmed", "Production Confirmed", "Preparing", "Ready for Dispatch", "Shipped", "Packed & Dispatched"].includes(
        nextStatus
      ) ||
      courierPartner ||
      trackingId
    ) {
      assignAutoCourierDetails(order, courierPartner, trackingId);
    }
    order.updatedAt = Date.now();
    const isDispatchStep = ["Ready for Dispatch", "Shipped", "Packed & Dispatched"].includes(order.status);
    order.trackingTimeline = [
      ...(order.trackingTimeline || []),
      {
        date: new Date().toLocaleDateString("en-IN", {
          day: "numeric",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
        }),
        location: order.courierHub || `${order.shippingDetails?.city || "Artisan"} Hub`,
        title: `Status: ${order.status}`,
        description:
          note ||
          (isDispatchStep
            ? `Courier: ${order.courierPartner} (Waybill: ${order.trackingId}).`
            : `Updated to ${order.status}`),
        completed: true,
        current: true,
      },
    ];
    recordAudit(
      "artisan",
      "ORDER_STATUS_UPDATED",
      { status: order.status, courierPartner: order.courierPartner, trackingId: order.trackingId },
      order.id,
      order.paymentId
    );
    return res.json({ order, catalogSnapshot: buildCatalogSnapshot() });
  });

  app.post("/api/orders/:orderId/cancel", async (req, res) => {
    try {
      const { orderId } = req.params;
      const { reason, comments } = req.body;
      const order = orderStore.get(orderId);
      if (!order) {
        return res.status(404).json({ error: "Order not found" });
      }

      if (order.status === "Delivered" || order.status === "Cancelled") {
        return res.status(400).json({ error: `Order cannot be cancelled when status is "${order.status}"` });
      }

      const payment = paymentStore.get(order.paymentId);
      const now = Date.now();

      // Release reserved inventory (or restock if already fulfilled before delivery)
      const rel = releaseOrderInventoryAtomic(order.id, `Order cancelled: ${reason || "Cancelled"}`, "RELEASED");
      if (!rel.released && order.reservationStatus === "FULFILLED") {
        for (const item of order.items) {
          if (item.madeToOrder) continue;
          const cat = catalogStore.get(item.productId);
          if (cat) {
            const before = cat.quantity;
            cat.quantity += item.qty;
            inventoryMovements.unshift({
              id: `mov_${now}_${crypto.randomBytes(3).toString("hex")}`,
              productId: cat.id,
              productCode: cat.productCode,
              orderId: order.id,
              orderCode: order.orderCode,
              movementType: "RESTOCK",
              quantityDelta: item.qty,
              stockBefore: before,
              stockAfter: cat.quantity,
              reservedBefore: cat.reservedQuantity,
              reservedAfter: cat.reservedQuantity,
              reason: `Restocked from cancelled order ${order.orderCode}`,
              createdAt: now,
            });
          }
        }
        order.reservationStatus = "RELEASED";
      }

      order.status = "Cancelled";
      order.updatedAt = now;

      let refundRecord = null;
      if (payment && payment.status === "Successful") {
        const refundId = `ref_${now}_${crypto.randomBytes(3).toString("hex")}`;
        let refundStatus: "Refund Pending" | "Refunded" | "Failed" = "Refund Pending";
        let gatewayRefundId: string | undefined;

        if (payment.gateway === "razorpay" && payment.gatewayPaymentId && isRazorpayConfigured()) {
          try {
            const authHeader = Buffer.from(
              `${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`
            ).toString("base64");
            const rRes = await fetch(
              `https://api.razorpay.com/v1/payments/${payment.gatewayPaymentId}/refund`,
              {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  Authorization: `Basic ${authHeader}`,
                },
                body: JSON.stringify({ amount: payment.amountPaise, notes: { reason: reason || "Cancelled" } }),
              }
            );
            const rData: any = await rRes.json();
            if (rRes.ok && rData?.id) {
              gatewayRefundId = rData.id;
              refundStatus = rData.status === "processed" ? "Refunded" : "Refund Pending";
            }
          } catch (rpErr) {
            console.warn("Razorpay refund API call warning:", rpErr);
          }
        }

        refundRecord = {
          id: refundId,
          orderId: order.id,
          orderCode: order.orderCode,
          paymentId: payment.id,
          gatewayRefundId,
          amountPaise: payment.amountPaise,
          reason: reason || "Customer cancelled order",
          status: refundStatus,
          createdAt: now,
          updatedAt: now,
        };
        refundStore.set(refundId, refundRecord);
        payment.status = refundStatus;
        payment.updatedAt = now;
        order.paymentStatus = refundStatus;
        order.refundStatus = refundStatus;
        order.refundId = refundId;
      } else if (payment) {
        if (payment.status !== "Under Review") {
          payment.status = "Cancelled";
        }
        payment.updatedAt = now;
        order.paymentStatus = payment.status;
        order.refundStatus = "Not Applicable";
      }

      recordAudit(
        order.customerId,
        "ORDER_CANCELLED",
        { reason, comments, refundStatus: order.refundStatus, refundId: order.refundId, inventoryReleased: rel.released },
        order.id,
        order.paymentId
      );

      return res.json({ order, payment, refund: refundRecord, catalogSnapshot: buildCatalogSnapshot() });
    } catch (err: any) {
      return res.status(500).json({ error: err.message || "Cancellation failed" });
    }
  });

  // ============================================================================
  // AI ORDER INTELLIGENCE (Prep time, Delay risk, Prioritization)
  // ============================================================================
  app.post("/api/gemini/order-intelligence", async (req, res) => {
    try {
      const { orders: clientOrders } = req.body;
      if (!Array.isArray(clientOrders)) {
        return res.status(400).json({ error: "orders array is required" });
      }

      const now = Date.now();
      const estimates: Record<string, any> = {};
      const ordersNeedingAi: any[] = [];

      for (const o of clientOrders) {
        const serverOrder = orderStore.get(o.id);
        const baseline =
          serverOrder?.aiFulfillmentMeta ||
          computeAiFulfillmentHeuristic({
            ...o,
            totalPaise: o.totalPaise || Math.round((Number(o.totalAmount) || 0) * 100),
            items: (o.items || []).map((i: any) => ({ ...i, qty: Number(i.qty) || 1 })),
          });
        estimates[o.id] = baseline;

        const cacheKey = `${o.id}:${o.status || ""}:${o.updatedAt || o.createdAt || 0}`;
        const cached = orderIntelligenceCache.get(cacheKey);
        if (cached && cached.expiresAt > now) {
          estimates[o.id] = cached.meta;
          continue;
        }

        if (o.status !== "Delivered" && o.status !== "Cancelled") {
          ordersNeedingAi.push({ order: o, cacheKey });
        }
      }

      if (process.env.GEMINI_API_KEY && ordersNeedingAi.length > 0 && ordersNeedingAi.length <= 15) {
        try {
          const compact = ordersNeedingAi.map(({ order: o }) => ({
            id: o.id,
            orderCode: o.orderCode,
            city: o.shippingDetails?.city,
            state: o.shippingDetails?.state,
            paymentStatus: o.paymentStatus,
            totalAmount: o.totalAmount,
            items: (o.items || []).map((i: any) => ({ name: i.name, category: i.category, qty: i.qty })),
          }));

          const rawJson = await runGeminiInteraction({
            input: `Estimate artisan preparation time, shipping delay risk, and dispatch priority for these handicraft orders. Return JSON object with "orders" array.\n${JSON.stringify(compact)}`,
            jsonSchema: {
              type: "object",
              properties: {
                orders: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      id: { type: "string" },
                      estimatedPrepHours: { type: "number" },
                      estimatedPrepText: { type: "string" },
                      delayRisk: { type: "string" },
                      delayReason: { type: "string" },
                      priority: { type: "string" },
                      priorityScore: { type: "number" },
                    },
                    required: ["id", "estimatedPrepHours", "estimatedPrepText", "delayRisk", "delayReason", "priority"],
                  },
                },
              },
              required: ["orders"],
            },
          });

          const parsed = JSON.parse(stripJsonCodeFence(rawJson || "{}"));
          const keyById = new Map(ordersNeedingAi.map((x) => [x.order.id, x.cacheKey]));
          for (const item of parsed.orders || []) {
            if (item?.id && estimates[item.id]) {
              const enriched = {
                ...estimates[item.id],
                ...item,
                generatedAt: Date.now(),
              };
              estimates[item.id] = enriched;
              const ck = keyById.get(item.id);
              if (ck) {
                orderIntelligenceCache.set(ck, {
                  meta: enriched,
                  expiresAt: Date.now() + ORDER_INTELLIGENCE_TTL_MS,
                });
              }
            }
          }
        } catch (aiErr: any) {
          // Cache baseline briefly when rate-limited so repeated UI mounts don't re-hit quota
          const rl = parseRateLimitInfo(aiErr);
          const briefTtl = rl.isRateLimit ? rl.retryMs : 60000;
          for (const { order: o, cacheKey } of ordersNeedingAi) {
            orderIntelligenceCache.set(cacheKey, {
              meta: estimates[o.id],
              expiresAt: Date.now() + briefTtl,
            });
          }
        }
      }

      return res.json({ estimates });
    } catch (err: any) {
      return res.status(500).json({ error: err.message || "Failed to generate order intelligence" });
    }
  });

  // ============================================================================
  // AI VISUAL PRODUCT SEARCH (Multimodal -> ranks ONLY actual catalog products)
  // ============================================================================
  app.post("/api/gemini/visual-search", async (req, res) => {
    try {
      const { imageBase64, catalog } = req.body;
      if (!imageBase64 || typeof imageBase64 !== "string") {
        return res.status(400).json({ error: "Image is required for visual search" });
      }
      if (!Array.isArray(catalog)) {
        return res.status(400).json({ error: "Catalog items array is required" });
      }

      let mimeType = "image/jpeg";
      let cleanBase64 = imageBase64;
      if (imageBase64.startsWith("data:")) {
        const parts = imageBase64.split(";base64,");
        mimeType = parts[0].replace("data:", "");
        cleanBase64 = parts[1] || "";
      }

      if (!["image/jpeg", "image/jpg", "image/png", "image/webp"].includes(mimeType.toLowerCase())) {
        return res.status(400).json({ error: "Unsupported image format. Please upload JPEG, PNG, or WEBP." });
      }
      if (cleanBase64.length > 7 * 1024 * 1024) {
        return res.status(400).json({ error: "Image file is too large. Please upload an image under 5MB." });
      }

      if (!process.env.GEMINI_API_KEY) {
        return res.status(503).json({
          error:
            "Visual product search requires GEMINI_API_KEY on the server. Add GEMINI_API_KEY to analyze craft photos and rank matching products.",
        });
      }

      if (catalog.length === 0) {
        return res.json({
          traits: {
            craftType: "Indian Handicraft",
            category: "Home Decor",
            colors: [],
            materials: [],
            patterns: [],
            summary: "No published products are currently listed in the catalog to match against.",
          },
          matches: [],
        });
      }

      const compactCatalog = catalog.slice(0, 60).map((p: any) => ({
        id: p.id,
        productCode: p.productCode,
        name: p.name,
        category: p.category,
        materials: p.materials,
        color: p.color,
        craftTechnique: p.craftTechnique,
        tags: p.tags,
      }));

      const prompt = `Analyze the uploaded craft/product photograph carefully for KalaKriti's visual search engine.
1. Extract visual craft traits: craftType, category (best fit among Textiles & Weaving, Pottery & Ceramics, Jewelry, Woodwork, Metalwork, Home Decor, Paintings & Art), colors, materials, patterns, and a concise 1-sentence visual summary.
2. Score and rank ONLY products from the provided live KalaKriti catalog list below. NEVER invent product IDs or products outside this list. Only include products with genuine similarity (score 30-100). If nothing matches reasonably, return an empty matches array.

Catalog:
${JSON.stringify(compactCatalog)}`;

      const rawJson = await runGeminiInteraction({
        input: [
          { type: "image", mime_type: mimeType, data: cleanBase64 },
          { type: "text", text: prompt },
        ],
        jsonSchema: {
          type: "object",
          properties: {
            traits: {
              type: "object",
              properties: {
                craftType: { type: "string" },
                category: { type: "string" },
                colors: { type: "array", items: { type: "string" } },
                materials: { type: "array", items: { type: "string" } },
                patterns: { type: "array", items: { type: "string" } },
                summary: { type: "string" },
              },
              required: ["craftType", "category", "colors", "materials", "patterns", "summary"],
            },
            matches: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  productId: { type: "string" },
                  score: { type: "number" },
                  reason: { type: "string" },
                },
                required: ["productId", "score", "reason"],
              },
            },
          },
          required: ["traits", "matches"],
        },
      });

      const parsed = JSON.parse(stripJsonCodeFence(rawJson || "{}"));
      const validIds = new Set(compactCatalog.map((c: any) => c.id));
      const filteredMatches = (parsed.matches || [])
        .filter((m: any) => validIds.has(m.productId) && Number(m.score) >= 25)
        .sort((a: any, b: any) => Number(b.score) - Number(a.score));

      return res.json({
        traits: parsed.traits || {
          craftType: "Handcrafted Artifact",
          category: "Home Decor",
          colors: [],
          materials: [],
          patterns: [],
          summary: "Visual traits analyzed.",
        },
        matches: filteredMatches,
      });
    } catch (err: any) {
      const mapped = mapGeminiErrorHttp(err, "Visual search failed");
      return res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // ============================================================================
  // EXISTING GEMINI ROUTES (Interactions API · gemini-helium with flash-lite fallback)
  // ============================================================================
  app.post("/api/gemini/generate-listing", async (req, res) => {
    try {
      const { description, categoryHint, language } = req.body;
      if (!description) {
        return res.status(400).json({ error: "Description is required" });
      }
      const isHi = language === "hi";

      if (!process.env.GEMINI_API_KEY) {
        return res.json({
          name: description.split(".")[0]?.slice(0, 45) || (isHi ? "हस्तनिर्मित विरासत उत्पाद" : "Handcrafted Heritage Product"),
          category: categoryHint || "Textiles & Weaving",
          materials: isHi ? "प्राकृतिक कपास, जैविक वनस्पति रंग" : "Natural cotton, organic vegetable dyes",
          color: isHi ? "पारंपरिक मिट्टी के रंग" : "Traditional earthen tones",
          craftTechnique: isHi ? "हथकरघा / हस्तनिर्मित" : "Handwoven / Handcrafted",
          descriptionEnglish: `Exquisitely handcrafted by traditional Indian artisans. ${description}. Designed with authentic cultural motifs and made with sustainable, durable materials.`,
          descriptionHindi: `पारंपरिक भारतीय कारीगरों द्वारा हस्तनिर्मित। ${description}। प्रामाणिक सांस्कृतिक रूपांकनों के साथ टिकाऊ सामग्रियों से तैयार किया गया।`,
          tags: ["handmade", "authentic-craft", "traditional", "artisan-made", "sustainable", "kalakriti"],
          estimatedLaborHours: 14,
          careInstructions: isHi
            ? "ड्राई क्लीन करें या हल्के डिटर्जेंट के साथ ठंडे पानी में धीरे से हाथ से धोएं।"
            : "Dry clean or gentle hand wash in cold water with mild detergent.",
        });
      }

      const prompt = `You are the lead product cataloger for KalaKriti, an authentic Indian artisanal marketplace empowering rural craftspeople.
Analyze this artisan's spoken or written product description:
"${description}"
${categoryHint ? `Category hint: "${categoryHint}"` : ""}

Extract and generate a complete, high-converting, respectful product listing in valid JSON.
The listing must respect traditional craftsmanship, highlight natural materials, and provide both polished English ("descriptionEnglish") and natural Hindi ("descriptionHindi" in Devanagari script) descriptions.
${isHi ? 'Also provide "materials", "color", "craftTechnique", and "careInstructions" in natural Hindi (keep "category" strictly as one of the English enum values).' : ""}`;

      const rawJson = await runGeminiInteraction({
        input: prompt,
        jsonSchema: {
          type: "object",
          properties: {
            name: { type: "string", description: "A catchy, authentic product title (30-60 chars)" },
            category: { type: "string", description: "One of: Textiles & Weaving, Pottery & Ceramics, Jewelry, Woodwork, Metalwork, Home Decor, Paintings & Art" },
            materials: { type: "string" },
            color: { type: "string" },
            craftTechnique: { type: "string" },
            descriptionEnglish: { type: "string" },
            descriptionHindi: { type: "string" },
            tags: { type: "array", items: { type: "string" } },
            estimatedLaborHours: { type: "number" },
            careInstructions: { type: "string" },
          },
          required: ["name", "category", "materials", "craftTechnique", "descriptionEnglish", "descriptionHindi", "tags"],
        },
      });

      return res.json(JSON.parse(stripJsonCodeFence(rawJson || "{}")));
    } catch (err: any) {
      const mapped = mapGeminiErrorHttp(err, "Failed to generate listing");
      return res.status(mapped.status).json({ error: mapped.message });
    }
  });

  app.post("/api/gemini/analyze-product-image", async (req, res) => {
    try {
      const { imageBase64, artisanCraft, artisanLocation, productName, materials, language } = req.body;
      if (!imageBase64) {
        return res.status(400).json({ error: "Product image is required" });
      }
      const isHi = language === "hi";

      if (!process.env.GEMINI_API_KEY) {
        return res.json({
          name: productName?.trim() || (isHi ? "हस्तनिर्मित विरासत शिल्प" : "Handcrafted Heritage Artisan Craft"),
          category: artisanCraft
            ? artisanCraft.includes("Pashmina") || artisanCraft.includes("Weaving")
              ? "Textiles & Weaving"
              : artisanCraft.includes("Terracotta") || artisanCraft.includes("Clay")
              ? "Pottery & Ceramics"
              : artisanCraft.includes("Madhubani")
              ? "Paintings & Art"
              : artisanCraft.includes("Brass")
              ? "Metalwork"
              : artisanCraft.includes("Wood")
              ? "Woodwork"
              : "Home Decor"
            : "Home Decor",
          materials: materials?.trim() || (isHi ? "प्रामाणिक प्राकृतिक सामग्री, जैविक खनिज रंग" : "Authentic natural materials, organic mineral pigments"),
          color: isHi ? "गर्म टेराकोटा और प्राकृतिक कारीगर रंग" : "Warm terracotta and natural artisan pigments",
          craftTechnique: artisanCraft || (isHi ? "पारंपरिक भारतीय हस्तनिर्मित तकनीक" : "Traditional Indian Handmade Technique"),
          descriptionEnglish: `Exquisitely hand-crafted by master Indian artisans with time-honored heritage techniques. Built with ${materials?.trim() || "sustainable raw materials"} and fine attention to cultural motifs, perfect for modern living and cultural connoisseurs.`,
          descriptionHindi: `भारतीय मास्टर कारीगरों द्वारा पारंपरिक विरासत तकनीकों से निर्मित उत्कृष्ट हस्तशिल्प। ${materials?.trim() ? materials.trim() + " जैसी" : "प्राकृतिक और"} टिकाऊ सामग्रियों से बना यह उत्पाद आपके घर के लिए एक आदर्श सांस्कृतिक आभूषण है।`,
          tags: ["handmade", "artisancrafted", "indianheritage", "sustainable", "kalakriti", "traditional"],
          suggestedPrice: 1850,
          minPrice: 1400,
          maxPrice: 2400,
          pricingReasoning: isHi
            ? "14+ घंटे के हस्त-श्रम, प्राकृतिक कच्चे माल और निष्पक्ष व्यापार बाजार मानकों के आधार पर उचित कारीगर पारिश्रमिक।"
            : "Fair artisan remuneration based on 14+ hours of manual labor, natural raw materials, and fair-trade market benchmarks.",
          estimatedLaborHours: 14,
          careInstructions: isHi
            ? "मुलायम सूखे कपड़े से पोंछें। अत्यधिक नमी और कठोर रसायनों से दूर रखें।"
            : "Wipe with a soft dry cloth. Keep away from excessive moisture and harsh chemicals.",
          quantity: 5,
        });
      }

      let mimeType = "image/jpeg";
      let cleanBase64 = "";
      if (typeof imageBase64 === "string" && imageBase64.startsWith("data:")) {
        const parts = imageBase64.split(";base64,");
        mimeType = parts[0].replace("data:", "") || "image/jpeg";
        cleanBase64 = parts[1] || "";
      } else if (typeof imageBase64 === "string" && /^https?:\/\//i.test(imageBase64)) {
        try {
          const imgRes = await fetch(imageBase64, { signal: AbortSignal.timeout(4000) });
          if (imgRes.ok) {
            const ct = imgRes.headers.get("content-type");
            if (ct && ct.startsWith("image/")) mimeType = ct.split(";")[0];
            const buf = Buffer.from(await imgRes.arrayBuffer());
            cleanBase64 = buf.toString("base64");
          }
        } catch {
          cleanBase64 = "";
        }
      } else if (typeof imageBase64 === "string") {
        cleanBase64 = imageBase64;
      }

      const prompt = `You are the chief master curator and cataloging AI for KalaKriti, an Indian artisan marketplace.
${cleanBase64 ? "Look at this uploaded photo of a handcrafted Indian artisanal product." : "Analyze this handcrafted Indian artisanal product from its title and materials."}
${productName ? `The artisan provided the Product Name: "${productName}". Keep or refine this title accurately.` : ""}
${materials ? `The artisan provided the Materials Used: "${materials}". Keep or enrich this list of materials.` : ""}
${artisanCraft ? `Artisan's primary craft domain: "${artisanCraft}"` : ""}
${artisanLocation ? `Artisan's location: "${artisanLocation}"` : ""}
Categorize strictly into ONE of: "Textiles & Weaving", "Pottery & Ceramics", "Jewelry", "Woodwork", "Metalwork", "Home Decor", "Paintings & Art".
Provide polished "descriptionEnglish" and natural Devanagari "descriptionHindi".
${isHi ? 'Write "pricingReasoning" and "careInstructions" in natural Hindi.' : ""}
Output valid JSON matching the schema.`;

      const interactionInput: any[] = [];
      if (cleanBase64) {
        interactionInput.push({ type: "image", mime_type: mimeType, data: cleanBase64 });
      }
      interactionInput.push({ type: "text", text: prompt });

      const rawJson = await runGeminiInteraction({
        input: interactionInput,
        models: ["gemini-3.5-flash-lite", "gemini-helium"],
        timeoutMs: 18000,
        jsonSchema: {
          type: "object",
          properties: {
            name: { type: "string" },
            category: { type: "string" },
            materials: { type: "string" },
            color: { type: "string" },
            craftTechnique: { type: "string" },
            descriptionEnglish: { type: "string" },
            descriptionHindi: { type: "string" },
            tags: { type: "array", items: { type: "string" } },
            suggestedPrice: { type: "number" },
            minPrice: { type: "number" },
            maxPrice: { type: "number" },
            pricingReasoning: { type: "string" },
            estimatedLaborHours: { type: "number" },
            careInstructions: { type: "string" },
            quantity: { type: "number" },
          },
          required: [
            "name",
            "category",
            "materials",
            "craftTechnique",
            "descriptionEnglish",
            "descriptionHindi",
            "tags",
            "suggestedPrice",
            "minPrice",
            "maxPrice",
            "pricingReasoning",
          ],
        },
      });

      return res.json(JSON.parse(stripJsonCodeFence(rawJson || "{}")));
    } catch (err: any) {
      const mapped = mapGeminiErrorHttp(err, "Failed to analyze product image");
      return res.status(mapped.status).json({ error: mapped.message });
    }
  });

  app.post("/api/gemini/suggest-price", async (req, res) => {
    try {
      const { name, category, materials, craftTechnique, description, language } = req.body;
      const isHi = language === "hi";
      if (!process.env.GEMINI_API_KEY) {
        return res.json({
          suggestedPrice: 1450,
          minPrice: 1100,
          maxPrice: 1850,
          reasoning: isHi
            ? "कच्चे माल की लागत, कुशल हस्त-श्रम (लगभग 12-16 घंटे) और भारत में निष्पक्ष व्यापार बाजार मूल्य को ध्यान में रखते हुए उचित कारीगर मूल्य।"
            : "Fair artisan price considering raw material cost, skilled hand labor (approx. 12-16 hours), and fair trade market value in India.",
          materialCostEstimate: 450,
          artisanLaborWage: 750,
          packagingAndPlatform: 250,
        });
      }

      const prompt = `You are a fair-trade pricing economist specializing in Indian handicrafts for KalaKriti.
Product: "${name}", Category: "${category}", Materials: "${materials || "Handmade materials"}", Technique: "${craftTechnique || "Traditional handcraft"}", Description: "${description || ""}". Calculate a transparent INR pricing breakdown.
${isHi ? 'Write the "reasoning" explanation in natural Hindi (Devanagari script).' : ""}`;

      const rawJson = await runGeminiInteraction({
        input: prompt,
        jsonSchema: {
          type: "object",
          properties: {
            suggestedPrice: { type: "number" },
            minPrice: { type: "number" },
            maxPrice: { type: "number" },
            reasoning: { type: "string" },
            materialCostEstimate: { type: "number" },
            artisanLaborWage: { type: "number" },
            packagingAndPlatform: { type: "number" },
          },
          required: ["suggestedPrice", "minPrice", "maxPrice", "reasoning"],
        },
      });

      return res.json(JSON.parse(stripJsonCodeFence(rawJson || "{}")));
    } catch (err: any) {
      const mapped = mapGeminiErrorHttp(err, "Failed to suggest price");
      return res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // AI Business Insights grounded ONLY in real artisan figures passed in catalogSummary
  app.post("/api/gemini/insights", async (req, res) => {
    try {
      const { catalogSummary, analyticsMetrics, language } = req.body;
      const isHi = language === "hi";
      if (!process.env.GEMINI_API_KEY) {
        const m = analyticsMetrics || {};
        const tips: string[] = [];
        if (!m.totalOrders) {
          tips.push(
            isHi
              ? "अपने पहले सत्यापित ऑर्डर प्राप्त करने के लिए स्पष्ट फ़ोटो और शिल्प कहानियों के साथ हस्तशिल्प उत्पाद प्रकाशित करें।"
              : "Publish handcrafted products with clear photography and craft stories to earn your first verified orders."
          );
        } else {
          if (m.bestCategory) {
            tips.push(
              isHi
                ? `आपकी शीर्ष श्रेणी ${m.bestCategory} है। बार-बार ऑर्डर बढ़ाने के लिए इस श्रेणी में 2 पूरक उत्पाद जोड़ें।`
                : `Your top category is ${m.bestCategory}. Add 2 complementary pieces in this category to lift repeat orders.`
            );
          }
          if (typeof m.conversionRate === "number" && m.totalViews > 0) {
            tips.push(
              m.conversionRate < 3
                ? isHi
                  ? `वर्तमान व्यू-टू-ऑर्डर रूपांतरण ${m.conversionRate.toFixed(1)}% है। देखभाल के सुझाव और कई कोणों की तस्वीरें जोड़ने से चेकआउट बढ़ सकता है।`
                  : `Current view-to-order conversion is ${m.conversionRate.toFixed(1)}%. Adding care tips and multiple angles can improve checkout conversion.`
                : isHi
                ? `${m.totalViews} उत्पाद व्यूज़ पर मजबूत ${m.conversionRate.toFixed(1)}% रूपांतरण दर — त्योहारी सीजन के लिए स्टॉक अपडेट रखें।`
                : `Strong ${m.conversionRate.toFixed(1)}% conversion rate across ${m.totalViews} product views — keep stock updated for peak seasons.`
            );
          }
          if (m.pendingOrders > 0) {
            tips.push(
              isHi
                ? `आपके पास ${m.pendingOrders} सक्रिय ऑर्डर हैं जो पूर्ण होने की प्रतीक्षा में हैं। समय पर प्रेषण ग्राहक विश्वास और रेटिंग की रक्षा करता है।`
                : `You have ${m.pendingOrders} active order(s) awaiting completion. Timely dispatch protects customer trust and repeat ratings.`
            );
          }
        }
        while (tips.length < 3) {
          tips.push(
            isHi
              ? "त्योहारों से पहले कच्चे माल के स्टॉक की योजना बनाने के लिए इस बहीखाते में मासिक बनाम त्रैमासिक शुद्ध आय को ट्रैक करें।"
              : "Track monthly vs quarterly net earnings inside this ledger to plan raw material stock ahead of festivals."
          );
        }
        return res.json({ insights: tips.slice(0, 3), grounded: true });
      }

      const prompt = `You are KalaKriti's artisan business analyst.
Base your 3 concise, actionable insights STRICTLY on these real artisan metrics — NEVER invent revenue, orders, or percentages not present here:
${catalogSummary || JSON.stringify(analyticsMetrics || {})}

Provide exactly 3 concise actionable business tips (under 25 words each).
${isHi ? "Write all 3 insights strictly in natural Hindi (Devanagari script)." : "Write all 3 insights in clear English."}`;

      const rawJson = await runGeminiInteraction({
        input: prompt,
        jsonSchema: {
          type: "object",
          properties: {
            insights: {
              type: "array",
              items: { type: "string" },
            },
          },
          required: ["insights"],
        },
      });

      return res.json(JSON.parse(stripJsonCodeFence(rawJson || "{}")));
    } catch (err: any) {
      const mapped = mapGeminiErrorHttp(err, "Failed to get insights");
      return res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // Ask KalaKriti AI Chat
  app.post("/api/gemini/chat", async (req, res) => {
    try {
      const { message, history, userContext, language } = req.body;
      if (!message) {
        return res.status(400).json({ error: "Message is required" });
      }
      const isHi = language === "hi";

      if (!process.env.GEMINI_API_KEY) {
        return res.json({
          reply: isHi
            ? `नमस्ते! मैं कलाकृति AI हूँ, आपकी डिजिटल शिल्प मार्गदर्शक। "${message}" के संबंध में — कलाकृति भारतीय कारीगरों और खरीदारों को अद्वितीय KK-ART / KK-2026 ट्रैकिंग, विशलिस्ट, सत्यापित समीक्षाओं, बहुभाषी वॉयस अनुवाद और सीधे UPI भुगतान के साथ जोड़ती है। लाइव संवादात्मक उत्तरों के लिए सर्वर पर GEMINI_API_KEY सेट करें।`
            : `Namaste! I am KalaKriti AI, your digital craft mentor and shopping guide. Regarding "${message}", KalaKriti connects Indian artisans and buyers with unique KK-ART / KK-2026 tracking, wishlist & verified purchase reviews, multilingual voice translation, and direct payments. Set GEMINI_API_KEY on the server for live conversational AI answers.`,
        });
      }

      const systemInstruction = isHi
        ? `You are "KalaKriti AI", a knowledgeable, empathetic assistant for the KalaKriti Indian artisan marketplace platform. Provide warm, helpful, concise guidance primarily in natural Hindi (Devanagari script), unless the user explicitly writes and asks in another language.`
        : `You are "KalaKriti AI", a knowledgeable, empathetic assistant for the KalaKriti Indian artisan marketplace platform. Provide warm, helpful, concise guidance.`;

      const prompt = `${userContext ? `User context: ${JSON.stringify(userContext)}\n` : ""}
Recent conversation: ${JSON.stringify(history || [])}
User message: "${message}"`;

      const replyText = await runGeminiInteraction({
        input: prompt,
        systemInstruction,
      });

      return res.json({
        reply:
          replyText ||
          (isHi ? "मैं आपकी कलाकृति यात्रा में सहायता के लिए यहाँ हूँ!" : "I am here to help with your KalaKriti journey!"),
      });
    } catch (err: any) {
      const mapped = mapGeminiErrorHttp(err, "Chat failed");
      return res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // ============================================================================
  // MULTILINGUAL VOICE TRANSLATION, TRANSCRIPTION & TTS (All 7 ISO codes)
  // ============================================================================
  app.post("/api/gemini/translate-voice", async (req, res) => {
    try {
      const { text, sourceLang, targetLang } = req.body;
      const cleanText = String(text || "").trim();
      if (!cleanText) {
        return res.status(400).json({
          error: "Spoken or typed text cannot be empty.",
          emptySpeech: true,
          translated: false,
        });
      }

      const targetCode = resolveSupportedVoiceLang(targetLang);
      if (!targetCode) {
        return res.status(400).json({
          error: `Unsupported target language "${String(targetLang || "")}". Supported languages: ${Object.keys(LANGUAGE_LABEL_MAP).join(", ")}.`,
          unsupportedLanguage: true,
          translated: false,
        });
      }

      let sourceCode: string | null = null;
      if (sourceLang && String(sourceLang).trim().toLowerCase() !== "auto") {
        sourceCode = resolveSupportedVoiceLang(sourceLang);
        if (!sourceCode) {
          return res.status(400).json({
            error: `Unsupported source language "${String(sourceLang)}".`,
            unsupportedLanguage: true,
            translated: false,
          });
        }
      }

      const sourceLanguageHint = sourceCode ? LANGUAGE_LABEL_MAP[sourceCode] : "auto-detect";
      const targetLanguageName = LANGUAGE_LABEL_MAP[targetCode];

      if (!process.env.GEMINI_API_KEY) {
        return res.status(503).json({
          error:
            "Translation service unavailable: GEMINI_API_KEY is not configured on the server. Set GEMINI_API_KEY in Settings > Secrets to enable multilingual AI translation.",
          translated: false,
        });
      }

      const buildPrompt = (strictRetry = false) => `You are an expert multilingual translator specializing in Indian handicrafts, textiles, pottery, and cultural artifacts for KalaKriti.
First, auto-detect the actual language(s) of the input text below (do not assume it matches the UI hint "${sourceLanguageHint}" if the text is written in another language or script).
Then translate EVERY sentence and detail completely, accurately, and naturally into ${targetLanguageName} (${targetCode}).
CRITICAL RULES:
- The entire "translatedText" output MUST be written in ${targetLanguageName}'s native script (Devanagari for Hindi/Marathi, Gujarati script for Gujarati, Bengali script for Bengali, Tamil script for Tamil, Telugu script for Telugu, English Latin script for English).
- Do NOT leave untranslated English or Hindi sentences/clauses inside a different target language. Transliterate craft names or regional nouns (e.g., Ajrakh, Kalamkari, Terracotta, Zari, Pashmina, Chanderi, Madhubani, Dokra) naturally into ${targetLanguageName}'s script so native speakers and TTS voice synthesis read the entire text smoothly in ${targetLanguageName}.
- Never summarize, omit details, or echo back the source language unchanged when the target language differs.
${strictRetry ? `- IMPORTANT: Your previous attempt did not use ${targetLanguageName} (${targetCode}) script. Output "translatedText" strictly in ${targetLanguageName} native script now.` : ""}

Text to translate:
"""${cleanText}"""

Output valid JSON only with keys "translatedText" and "detectedSourceLanguage".`;

      const runTranslateCall = async (strictRetry: boolean) => {
        const rawJson = await runGeminiInteraction({
          input: buildPrompt(strictRetry),
          jsonSchema: {
            type: "object",
            properties: {
              translatedText: { type: "string" },
              detectedSourceLanguage: { type: "string" },
            },
            required: ["translatedText", "detectedSourceLanguage"],
          },
        });
        return JSON.parse(stripJsonCodeFence(rawJson || "{}"));
      };

      let parsed = await runTranslateCall(false);
      let translatedOut = String(parsed?.translatedText || "").trim();

      const expectedScript = VOICE_SCRIPT_REGEX_MAP[targetCode];
      if (translatedOut && expectedScript && !expectedScript.test(translatedOut)) {
        parsed = await runTranslateCall(true);
        translatedOut = String(parsed?.translatedText || "").trim();
      }

      if (!translatedOut) {
        return res.status(502).json({
          error: "Translation model returned an empty result. Please retry.",
          translated: false,
        });
      }

      if (expectedScript && !expectedScript.test(translatedOut)) {
        return res.status(502).json({
          error: `Translation output could not be verified in ${targetLanguageName} script. Please retry.`,
          translated: false,
        });
      }

      return res.json({
        translatedText: translatedOut,
        detectedSourceLanguage: parsed?.detectedSourceLanguage || sourceLanguageHint,
        targetLanguage: targetLanguageName,
        targetLangCode: targetCode,
        translated: true,
      });
    } catch (err: any) {
      const mapped = mapGeminiErrorHttp(err, "Failed to translate transcript");
      return res.status(mapped.status).json({
        error: mapped.message,
        translated: false,
      });
    }
  });

  app.post("/api/gemini/transcribe-voice", async (req, res) => {
    try {
      const { audioBase64, mimeType, sourceLang } = req.body;
      if (!audioBase64 || typeof audioBase64 !== "string") {
        return res.status(400).json({ error: "Recorded audio data is required.", transcribed: false });
      }

      let canonicalSource: string | null = null;
      if (sourceLang && String(sourceLang).trim().toLowerCase() !== "auto") {
        canonicalSource = resolveSupportedVoiceLang(sourceLang);
        if (!canonicalSource) {
          return res.status(400).json({
            error: `Unsupported spoken language "${String(sourceLang)}".`,
            unsupportedLanguage: true,
            transcribed: false,
          });
        }
      }

      if (!process.env.GEMINI_API_KEY) {
        return res.status(503).json({
          error:
            "Audio transcription unavailable: GEMINI_API_KEY is not configured on the server. Set GEMINI_API_KEY in Settings > Secrets.",
          transcribed: false,
        });
      }

      let cleanBase64 = audioBase64;
      let cleanMime = typeof mimeType === "string" && mimeType.startsWith("audio/") ? mimeType : "audio/webm";
      if (audioBase64.startsWith("data:")) {
        const parts = audioBase64.split(";base64,");
        cleanMime = parts[0].replace("data:", "") || cleanMime;
        cleanBase64 = parts[1] || "";
      }
      cleanMime = cleanMime.split(";")[0].trim();

      if (!cleanBase64) {
        return res.status(400).json({ error: "Audio payload was empty.", emptySpeech: true, transcribed: false });
      }

      const langName = canonicalSource ? LANGUAGE_LABEL_MAP[canonicalSource] : "the speaker's language";
      const interaction = await audioAi.interactions.create({
        model: "gemini-3.5-transcribe",
        input: [
          {
            type: "audio",
            data: cleanBase64,
            mime_type: cleanMime,
          },
          {
            type: "text",
            text: `Transcribe the spoken audio verbatim in ${langName} using its native script (or Latin script if English). Do not translate it into another language. If there is no intelligible speech or only silence, reply strictly with "__NO_SPEECH__".`,
          },
        ],
        store: false,
      });

      const transcript = String(interaction.output_text || "").trim();
      if (!transcript || transcript === "__NO_SPEECH__") {
        return res.status(422).json({
          error: "No speech detected in the recording. Please speak clearly and try again.",
          emptySpeech: true,
          transcribed: false,
        });
      }

      return res.json({
        transcript,
        languageCode: canonicalSource || "auto",
        transcribed: true,
      });
    } catch (err: any) {
      const mapped = mapGeminiErrorHttp(err, "Failed to transcribe recorded audio.");
      return res.status(mapped.status).json({
        error: mapped.message,
        transcribed: false,
      });
    }
  });

  app.post("/api/gemini/tts", async (req, res) => {
    try {
      const { text, targetLang } = req.body;
      const cleanText = String(text || "").trim();
      if (!cleanText) {
        return res.status(400).json({ error: "Text is required for speech synthesis." });
      }

      const canonicalTarget = resolveSupportedVoiceLang(targetLang);
      if (!canonicalTarget) {
        return res.status(400).json({
          error: `Unsupported audio language "${String(targetLang || "")}".`,
          unsupportedLanguage: true,
        });
      }

      if (!process.env.GEMINI_API_KEY) {
        return res.status(503).json({
          configured: false,
          error: "Neural TTS unavailable: GEMINI_API_KEY is not configured on the server.",
        });
      }

      const synthesize = async (includeLangTag: boolean) =>
        audioAi.interactions.create({
          model: "gemini-3.8-flash-lite-tts",
          input: [
            {
              type: "text",
              text: cleanText.slice(0, 2000),
            },
          ],
          response_format: { type: "audio" },
          generation_config: {
            speech_config: [
              includeLangTag
                ? { language: canonicalTarget, voice: "Kore" }
                : { voice: "Kore" },
            ],
          },
          store: false,
        });

      let interaction;
      try {
        interaction = await synthesize(true);
      } catch {
        interaction = await synthesize(false);
      }

      const audio = interaction?.output_audio;
      if (!audio?.data) {
        return res.status(502).json({ error: "Speech synthesis returned empty audio." });
      }

      return res.json({
        audioBase64: audio.data,
        mimeType: audio.mime_type || "audio/wav",
        language: canonicalTarget,
      });
    } catch (err: any) {
      const mapped = mapGeminiErrorHttp(err, "Failed to generate spoken audio.");
      return res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // ============================================================================
  // ADMIN SECURITY & PAYMENT MONITORING
  // ============================================================================
  app.post("/api/admin/verify-passkey", (req, res) => {
    try {
      const { passkey } = req.body;
      const expectedPasskey = process.env.ADMIN_SECRET_KEY || "kalakriti_admin_2026";

      if (!passkey || typeof passkey !== "string") {
        return res.status(400).json({ error: "Admin passkey is required" });
      }

      const providedBuf = Buffer.from(passkey.trim(), "utf8");
      const expectedBuf = Buffer.from(expectedPasskey.trim(), "utf8");

      if (providedBuf.length === expectedBuf.length && crypto.timingSafeEqual(providedBuf, expectedBuf)) {
        const token = issueAdminSessionToken();
        recordAudit("admin", "ADMIN_LOGIN_SUCCESS", {});
        return res.json({
          success: true,
          token,
          expiresIn: 86400,
          message: "Admin authentication successful",
        });
      }

      recordAudit("admin", "ADMIN_LOGIN_FAILED", {});
      return res.status(401).json({
        success: false,
        error: "Invalid administrator passkey",
      });
    } catch {
      return res.status(500).json({ error: "Authentication service error" });
    }
  });

  app.get("/api/admin/system-status", (req, res) => {
    const adminToken = getAdminTokenFromReq(req);
    if (!isValidAdminToken(adminToken)) {
      return res.status(403).json({
        error: "Forbidden: Valid admin session token required",
        status: 403,
      });
    }

    return res.json({
      status: "authorized",
      timestamp: new Date().toISOString(),
      cluster: "KalaKriti Pan-India Handicraft Grid",
      razorpayConfigured: isRazorpayConfigured(),
      liveCourierConfigured: isLiveCourierConfigured(),
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
      commissionRate: "0.00%",
    });
  });

  app.get("/api/admin/payments", (req, res) => {
    const adminToken = getAdminTokenFromReq(req);
    if (!isValidAdminToken(adminToken)) {
      return res.status(403).json({ error: "Forbidden: Admin authorization required" });
    }

    const payments = Array.from(paymentStore.values()).sort((a, b) => b.createdAt - a.createdAt);
    const refunds = Array.from(refundStore.values()).sort((a, b) => b.createdAt - a.createdAt);
    const duplicateUtrAlerts = Array.from(utrRegistry.entries())
      .filter(([, orderIds]) => orderIds.length > 1)
      .map(([utr, orderIds]) => ({ utr, orderIds }));

    return res.json({
      payments,
      refunds,
      attempts: paymentAttemptsStore.slice(0, 100),
      auditLogs: auditLogs.slice(0, 100),
      duplicateUtrAlerts,
    });
  });

  app.post("/api/admin/payments/:paymentId/verify", (req, res) => {
    const adminToken = getAdminTokenFromReq(req);
    if (!isValidAdminToken(adminToken)) {
      return res.status(403).json({ error: "Forbidden: Admin authorization required" });
    }

    const { paymentId } = req.params;
    const { decision, note } = req.body; // 'Successful' | 'Under Review' | 'Failed'
    const payment = paymentStore.get(paymentId);
    if (!payment) {
      return res.status(404).json({ error: "Payment record not found" });
    }
    if (!["Successful", "Under Review", "Failed"].includes(decision)) {
      return res.status(400).json({ error: "Decision must be Successful, Under Review, or Failed" });
    }

    payment.status = decision;
    payment.verificationNote = note || `Admin marked payment as ${decision}`;
    payment.updatedAt = Date.now();
    if (decision === "Successful") {
      payment.gatewaySignatureVerified = true;
    }

    const order = orderStore.get(payment.orderId);
    if (order) {
      order.paymentStatus = decision;
      if (decision === "Successful") {
        order.reservationExpiresAt = undefined;
        const resRec = inventoryReservations.get(order.id);
        if (resRec) resRec.expiresAt = undefined;
        if (order.status === "Payment Pending") {
          order.status = order.items.some((i) => i.madeToOrder) ? "Production Confirmed" : "Confirmed";
        }
      } else if (decision === "Failed") {
        releaseOrderInventoryAtomic(order.id, "Admin marked manual payment Failed");
        if (order.status !== "Delivered" && order.status !== "Cancelled") {
          order.status = "Cancelled";
          order.refundStatus = "Not Applicable";
        }
      }
      order.updatedAt = Date.now();
    }

    recordAudit("admin", `ADMIN_PAYMENT_${decision.toUpperCase()}`, { note }, payment.orderId, payment.id);
    return res.json({ payment, order, catalogSnapshot: buildCatalogSnapshot() });
  });

  app.post("/api/admin/refunds/:refundId/process", (req, res) => {
    const adminToken = getAdminTokenFromReq(req);
    if (!isValidAdminToken(adminToken)) {
      return res.status(403).json({ error: "Forbidden: Admin authorization required" });
    }
    const { refundId } = req.params;
    const { status } = req.body; // 'Refunded' | 'Failed'
    const refund = refundStore.get(refundId);
    if (!refund) return res.status(404).json({ error: "Refund record not found" });
    if (!["Refunded", "Failed"].includes(status)) {
      return res.status(400).json({ error: "Invalid refund status" });
    }

    refund.status = status;
    refund.updatedAt = Date.now();
    const payment = paymentStore.get(refund.paymentId);
    const order = orderStore.get(refund.orderId);
    if (payment && status === "Refunded") {
      payment.status = "Refunded";
      payment.updatedAt = Date.now();
    }
    if (order && status === "Refunded") {
      order.paymentStatus = "Refunded";
      order.refundStatus = "Refunded";
      order.updatedAt = Date.now();
    }
    recordAudit("admin", `ADMIN_REFUND_${status.toUpperCase()}`, { refundId }, refund.orderId, refund.paymentId);
    return res.json({ refund, payment, order });
  });

  app.get("/api/admin/automation-metrics", (req, res) => {
    const adminToken = getAdminTokenFromReq(req);
    if (!isValidAdminToken(adminToken)) {
      return res.status(403).json({ error: "Forbidden: Admin authorization required" });
    }
    runExpiredReservationSweep();

    const allOrders = Array.from(orderStore.values());
    const totalAutoAccepted = allOrders.filter((o) => o.autoAccepted).length;
    const awaitingAvailabilityCheck = allOrders.filter(
      (o) => o.status === "Availability Check Pending"
    ).length;
    const artisanConfirmationRequired = allOrders.filter(
      (o) => o.status === "Artisan Confirmation Required"
    ).length;
    const availabilityIssues = allOrders.filter((o) => o.status === "Availability Issue").length;
    const availabilityCancellations = allOrders.filter(
      (o) =>
        o.status === "Cancelled" &&
        (o.availabilityStatus === "unavailable" ||
          o.reservationStatus === "EXPIRED" ||
          (o.trackingTimeline || []).some((t: any) =>
            String(t.title || "").toLowerCase().includes("reservation expired")
          ))
    ).length;
    const activeReservations = Array.from(inventoryReservations.values()).filter(
      (r) => r.status === "RESERVED"
    ).length;
    const inventoryReservationIssues =
      Array.from(inventoryReservations.values()).filter((r) => r.status === "EXPIRED").length +
      automationFailures.filter((f) => f.reason === "ATOMIC_RESERVATION_FAILED").length;

    return res.json({
      totalAutoAccepted,
      awaitingAvailabilityCheck,
      artisanConfirmationRequired,
      availabilityIssues,
      availabilityCancellations,
      activeReservations,
      inventoryReservationIssues,
      failedAutomationAttempts: automationFailures.length,
      recentMovements: inventoryMovements.slice(0, 60),
      recentFailures: automationFailures.slice(0, 30),
      catalogSnapshot: buildCatalogSnapshot(),
    });
  });

  // Vite middleware for development vs Static files in production
  const isProduction =
    process.env.NODE_ENV === "production" ||
    (typeof __filename !== "undefined" && __filename.includes("dist"));

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true, host: "0.0.0.0", port: 3000 },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath =
      typeof __dirname !== "undefined" && __dirname.endsWith("dist")
        ? __dirname
        : path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`KalaKriti server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Server start error:", err);
});
