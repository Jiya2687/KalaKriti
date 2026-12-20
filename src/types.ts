export type Role = 'artisan' | 'customer' | 'b2b' | 'admin' | 'catalog';

export type CustomerType = 'individual' | 'b2b';

export interface AuthSession {
  isAuthenticated: boolean;
  role: 'artisan' | 'customer';
  customerType?: CustomerType;
  userId: string;
  userName: string;
  userEmail?: string;
  userPhone?: string;
  avatar?: string;
  loginTime: number;
}

export type ProductCategory =
  | 'Textiles & Weaving'
  | 'Pottery & Ceramics'
  | 'Jewelry'
  | 'Woodwork'
  | 'Metalwork'
  | 'Home Decor'
  | 'Paintings & Art';

export interface Product {
  id: string;
  productCode?: string; // Permanent immutable ID e.g. KK-ART-000124
  name: string;
  category: ProductCategory;
  materials: string;
  color: string;
  craftTechnique: string;
  descriptionEnglish: string;
  descriptionHindi: string;
  tags: string[];
  price: number;
  oldPrice?: number | null;
  suggestedPrice?: number;
  minPrice?: number;
  maxPrice?: number;
  quantity: number;
  reservedQuantity?: number;
  madeToOrder?: boolean;
  estimatedPrepHours?: number;
  allowAutoAccept?: boolean;
  status: 'published' | 'draft';
  emoji: string;
  views: number;
  sold: number;
  imageOriginal?: string | null;
  imageEnhanced?: string | null;
  images?: string[];
  enhanceMode?: 'removebg' | 'studio' | 'none';
  artisanId: string;
  artisanName: string;
  artisanLocation: string;
  createdAt: number;
}

export interface ArtisanProfile {
  id: string;
  name: string;
  craft: string;
  location: string;
  state?: string;
  district?: string;
  experienceYears: number; // strictly >= 0
  experience?: number;
  bio: string;
  story?: string;
  translatedStory?: string;
  translatedStoryLanguage?: string;
  photo?: string;
  voiceStoryAudio?: string;
  voiceStoryLanguage?: string;
  verified?: boolean;
  upiId: string;
  followers?: number;
  views?: number;
  rating?: number;
  phone?: string;
  email?: string;
  autoAcceptOrders?: boolean;
  ordersPaused?: boolean;
  artisanAvailable?: boolean;
  productionCapacity?: number;
  defaultPrepHours?: number;
}

export interface ShippingDetails {
  fullName: string;
  phone: string;
  email?: string;
  addressLine1: string;
  addressLine2?: string;
  city: string;
  state: string;
  pincode: string;
  landmark?: string;
  deliveryNotes?: string;
}

export interface OrderItem {
  productId: string;
  productCode?: string; // Permanent reference to KK-ART-XXXXXX
  name: string;
  price: number;
  unitPricePaise?: number;
  lineTotalPaise?: number;
  qty: number;
  emoji: string;
  image?: string | null;
  category: string;
  artisanId: string;
  artisanName: string;
  madeToOrder?: boolean;
}

export interface CartItem {
  product: Product;
  quantity: number;
}

export type OrderStatus =
  | 'Availability Check Pending'
  | 'Confirmed'
  | 'Production Confirmed'
  | 'Artisan Confirmation Required'
  | 'Availability Issue'
  | 'Payment Pending'
  | 'Preparing'
  | 'Ready for Dispatch'
  | 'Shipped'
  | 'Order Placed'
  | 'Accepted by Artisan'
  | 'Packed & Dispatched'
  | 'In Transit'
  | 'Out for Delivery'
  | 'Delivered'
  | 'Cancelled'
  | 'Rejected by Artisan'
  | 'Return Requested'
  | 'Return In Transit'
  | 'Returned & Refunded'
  | 'Exchange Requested'
  | 'Exchange In Progress'
  | 'Exchanged';

export interface ProductAlternativeSuggestion {
  id: string;
  productCode?: string;
  name: string;
  price: number;
  quantity: number;
  availableQuantity?: number;
  category: string;
  artisanName: string;
  image?: string | null;
  emoji?: string;
}

export interface OrderItemAvailabilityCheck {
  productId: string;
  productCode?: string;
  name: string;
  requestedQty: number;
  stockQuantity: number;
  reservedQuantity: number;
  availableQty: number;
  madeToOrder: boolean;
  pendingProductionOrders?: number;
  productionCapacity?: number;
  eligible: boolean;
  outcome: 'CONFIRMED' | 'PRODUCTION_CONFIRMED' | 'ARTISAN_CONFIRMATION_REQUIRED' | 'AVAILABILITY_ISSUE';
  reason: string;
  estimatedPrepHours: number;
  alternatives?: ProductAlternativeSuggestion[];
}

export interface InventoryMovementRecord {
  id: string;
  productId: string;
  productCode?: string;
  orderId?: string;
  orderCode?: string;
  movementType: 'RESERVE' | 'RELEASE' | 'FULFILL' | 'RESTOCK' | 'ADJUSTMENT';
  quantityDelta: number;
  stockBefore: number;
  stockAfter: number;
  reservedBefore: number;
  reservedAfter: number;
  reason: string;
  createdAt: number;
}

export type PaymentStatusType =
  | 'Initiated'
  | 'Pending'
  | 'Pending Verification'
  | 'Under Review'
  | 'Successful'
  | 'Failed'
  | 'Cancelled'
  | 'Refund Pending'
  | 'Refunded'
  | 'Pending (On Delivery)';

export interface PaymentRecord {
  id: string;
  orderId: string;
  orderCode: string;
  idempotencyKey?: string;
  gateway: 'razorpay' | 'upi_manual' | 'cod';
  gatewayOrderId?: string;
  gatewayPaymentId?: string;
  gatewaySignatureVerified?: boolean;
  utrNumber?: string;
  amountPaise: number;
  currency: 'INR';
  status: PaymentStatusType;
  verificationNote?: string;
  customerName?: string;
  duplicateUtrFlag?: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface RefundRecord {
  id: string;
  orderId: string;
  orderCode: string;
  paymentId: string;
  gatewayRefundId?: string;
  amountPaise: number;
  reason: string;
  status: 'Initiated' | 'Refund Pending' | 'Refunded' | 'Failed' | 'Not Applicable';
  createdAt: number;
  updatedAt: number;
}

export interface AiFulfillmentMeta {
  estimatedPrepHours: number;
  estimatedPrepText: string;
  delayRisk: 'Low' | 'Medium' | 'High';
  delayReason: string;
  priority: 'Urgent' | 'High' | 'Normal';
  priorityScore: number;
  generatedAt: number;
}

export interface TrackingCheckpoint {
  title: string;
  location: string;
  date: string;
  description: string;
  completed: boolean;
  current?: boolean;
}

export interface OrderReturnExchangeDetails {
  type?: 'cancel' | 'return' | 'exchange';
  reason: string;
  comments?: string;
  requestedAt?: number | string;
  cancelledAt?: string;
  status?: 'Pending' | 'Approved' | 'Pickup Scheduled' | 'In Transit' | 'Completed' | 'Rejected' | string;
  refundAmount?: number;
  refundMethod?: string;
  refundStatus?: 'Initiated' | 'Refund Pending' | 'Refunded' | 'Processed' | 'Not Applicable';
  exchangeItemDetails?: string;
  pickupDate?: string;
  pickupTrackingId?: string;
  exchangeTrackingId?: string;
  courierPartner?: string;
}

export interface Order {
  id: string;
  orderCode?: string; // Permanent unique Order ID e.g. KK-2026-000582
  trackingId: string;
  idempotencyKey?: string;
  items: OrderItem[];
  subtotal: number;
  shippingFee: number;
  totalAmount: number;
  subtotalPaise?: number;
  shippingFeePaise?: number;
  totalPaise?: number;
  shippingDetails: ShippingDetails;
  paymentMethod: 'Razorpay' | 'UPI QR Manual' | 'Cash on Delivery' | 'UPI' | 'Credit / Debit Card' | 'Net Banking' | string;
  paymentStatus: PaymentStatusType | string;
  paymentId?: string;
  gatewayOrderId?: string;
  gatewayPaymentId?: string;
  transactionId?: string;
  upiTransactionId?: string;
  refundStatus?: 'Initiated' | 'Refund Pending' | 'Refunded' | 'Not Applicable';
  refundId?: string;
  status: OrderStatus;
  courierPartner: string;
  courierAutoAssigned?: boolean;
  courierAssignedAt?: number;
  courierHub?: string;
  liveCourierEnabled?: boolean;
  estimatedDelivery: string;
  trackingTimeline: TrackingCheckpoint[];
  aiFulfillmentMeta?: AiFulfillmentMeta;
  availabilityStatus?: 'pending' | 'verified_in_stock' | 'verified_made_to_order' | 'capacity_exceeded' | 'unavailable';
  autoAccepted?: boolean;
  autoAcceptedAt?: number;
  reservationId?: string;
  reservationStatus?: 'RESERVED' | 'RELEASED' | 'FULFILLED' | 'EXPIRED' | 'NONE';
  reservationExpiresAt?: number;
  availabilityChecks?: OrderItemAvailabilityCheck[];
  expectedPrepHours?: number;
  expectedPrepText?: string;
  aiAvailabilityNote?: string;
  buyerId?: string;
  customerId?: string;
  isB2B?: boolean;
  b2bCompanyName?: string;
  b2bRequirementNote?: string;
  artisanRejectionReason?: string;
  cancellationDetails?: OrderReturnExchangeDetails;
  returnDetails?: OrderReturnExchangeDetails;
  exchangeDetails?: OrderReturnExchangeDetails;
  createdAt: number;
  updatedAt?: number;
}

export interface ProductReview {
  id: string;
  productId: string;
  orderId: string;
  orderCode?: string;
  customerId: string;
  customerName: string;
  rating: number; // 1 to 5
  comment: string;
  photoUrl?: string | null;
  verifiedPurchase: boolean;
  artisanReply?: string;
  artisanReplyAt?: number;
  createdAt: number;
  updatedAt?: number;
}

export interface WishlistEntry {
  userId: string;
  productId: string;
  addedAt: number;
}

export interface UserActivityEvent {
  id: string;
  userId: string;
  eventType: 'view' | 'wishlist_add' | 'cart_add' | 'purchase' | 'search';
  productId?: string;
  category?: string;
  price?: number;
  searchQuery?: string;
  timestamp: number;
}

export interface VisualSearchResult {
  traits: {
    craftType: string;
    category: string;
    colors: string[];
    materials: string[];
    patterns: string[];
    summary: string;
  };
  matches: {
    productId: string;
    score: number;
    reason: string;
  }[];
}

export interface AppNotification {
  id: string;
  recipientType?: 'buyer' | 'seller' | 'both' | string;
  recipientRole?: 'customer' | 'artisan' | 'admin' | string;
  recipientId?: string;
  title: string;
  message: string;
  type: 'order_placed' | 'order_received' | 'order_dispatched' | 'order_delivered' | 'inquiry' | string;
  orderId?: string;
  trackingId?: string;
  timestamp: number;
  read: boolean;
}

export interface B2BInquiry {
  id: string;
  artisanId: string;
  artisanName: string;
  buyerName: string;
  buyerCompany: string;
  phone: string;
  email: string;
  quantity: number;
  targetPrice?: number;
  message: string;
  status: 'Pending' | 'Responded' | 'Deal Closed';
  date: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'bot';
  text: string;
  timestamp: number;
  quickActions?: { label: string; action: string }[];
}

export interface CustomizationRequest {
  id: string;
  productId: string;
  productName: string;
  productCategory: ProductCategory;
  productPrice: number;
  productEmoji: string;
  productImage?: string | null;
  artisanId: string;
  artisanName: string;
  artisanLocation?: string;
  customerId?: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  color: string;
  pattern: string;
  printDesign?: string;
  shape?: string;
  size: string;
  materialFinish?: string;
  personalizationText?: string;
  occasionTimeline?: string;
  quantity?: number;
  message: string;
  referenceImage?: string | null;
  status: 'Pending' | 'Accepted' | 'Declined' | 'Changes Requested';
  artisanResponse?: string;
  estimatedDays?: number;
  estimatedPrice?: number;
  createdAt: number;
  updatedAt?: number;
}
