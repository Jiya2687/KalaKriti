import React, { useState } from 'react';
import { Order, OrderStatus } from '../types';
import { useLanguage } from '../context/LanguageContext';
import {
  translateOrderStatus,
  translatePaymentStatus,
  translatePaymentMethod,
  translateAvailabilityStatus,
  translateCourierPartner,
  translateRefundStatus,
} from '../data/translations';
import { CancelOrderModal } from './CancelOrderModal';
import { ReturnExchangeModal } from './ReturnExchangeModal';
import {
  Truck,
  Package,
  CheckCircle2,
  Clock,
  MapPin,
  Phone,
  User,
  Home,
  ArrowLeft,
  Copy,
  Check,
  ExternalLink,
  ShieldCheck,
  RotateCcw,
  RefreshCw,
  AlertTriangle,
  Info,
  X,
} from 'lucide-react';

interface DeliveryTrackingProps {
  order: Order;
  onBackToOrders?: () => void;
  onOpenProduct?: (productId: string) => void;
  onCancelOrder?: (orderId: string, reason: string, comments?: string) => void;
  onRequestReturn?: (orderId: string, reason: string, refundMethod: string, comments?: string) => void;
  onRequestExchange?: (orderId: string, reason: string, exchangeDetails: string, comments?: string) => void;
}

export const DeliveryTracking: React.FC<DeliveryTrackingProps> = ({
  order,
  onBackToOrders,
  onOpenProduct,
  onCancelOrder,
  onRequestReturn,
  onRequestExchange,
}) => {
  const { language, t } = useLanguage();
  const STEPS: { status: OrderStatus; label: string; icon: any; desc: string }[] = [
    {
      status: 'Confirmed',
      label: language === 'hi' ? 'ऑर्डर पुष्ट' : 'Order Confirmed',
      icon: CheckCircle2,
      desc: language === 'hi' ? 'उपलब्धता सत्यापित व स्वीकृत' : 'Availability verified & accepted',
    },
    {
      status: 'Preparing',
      label: language === 'hi' ? 'शिल्प तैयारी' : 'Preparing Craft',
      icon: Package,
      desc: language === 'hi' ? 'कारीगर द्वारा निर्माण व गुणवत्ता जांच' : 'Artisan crafting & quality check',
    },
    {
      status: 'Shipped',
      label: language === 'hi' ? 'रवाना किया गया' : 'Dispatched',
      icon: Truck,
      desc: language === 'hi' ? 'कूरियर पार्टनर को सौंपा गया' : 'Handed over to courier partner',
    },
    {
      status: 'In Transit',
      label: language === 'hi' ? 'रास्ते में' : 'In Transit',
      icon: Clock,
      desc: language === 'hi' ? 'क्षेत्रीय सॉर्टिंग हब के बीच मार्ग में' : 'En route between regional sorting hubs',
    },
    {
      status: 'Out for Delivery',
      label: language === 'hi' ? 'डिलीवरी हेतु निकला' : 'Out for Delivery',
      icon: MapPin,
      desc: language === 'hi' ? 'आज आपके पते पर पहुंच रहा है' : 'Reaching your address today',
    },
    {
      status: 'Delivered',
      label: language === 'hi' ? 'डिलीवर हुआ' : 'Delivered',
      icon: CheckCircle2,
      desc: language === 'hi' ? 'सुरक्षित रूप से प्राप्त हुआ' : 'Handed over safely',
    },
  ];
  const [copiedId, setCopiedId] = useState(false);
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [showReturnExchangeModal, setShowReturnExchangeModal] = useState(false);
  const [returnExchangeMode, setReturnExchangeMode] = useState<'return' | 'exchange'>('return');

  const isCancellable = [
    'Availability Check Pending',
    'Confirmed',
    'Production Confirmed',
    'Artisan Confirmation Required',
    'Availability Issue',
    'Payment Pending',
    'Preparing',
    'Ready for Dispatch',
    'Order Placed',
    'Accepted by Artisan',
    'Packed & Dispatched',
  ].includes(order.status);

  const isReturnExchangeEligible = order.status === 'Delivered';

  const isCancelled = order.status === 'Cancelled';
  const isRejected = order.status === 'Rejected by Artisan';
  const isTerminated = isCancelled || isRejected;
  const isReturnActive =
    order.status === 'Return Requested' ||
    order.status === 'Return In Transit' ||
    order.status === 'Returned & Refunded';
  const isExchangeActive =
    order.status === 'Exchange Requested' ||
    order.status === 'Exchange In Progress' ||
    order.status === 'Exchanged';

  const getStepIndex = (status: OrderStatus) => {
    switch (status) {
      case 'Availability Check Pending':
      case 'Artisan Confirmation Required':
      case 'Availability Issue':
      case 'Payment Pending':
      case 'Confirmed':
      case 'Production Confirmed':
      case 'Order Placed':
        return 0;
      case 'Preparing':
      case 'Ready for Dispatch':
      case 'Accepted by Artisan':
        return 1;
      case 'Shipped':
      case 'Packed & Dispatched':
        return 2;
      case 'In Transit':
        return 3;
      case 'Out for Delivery':
        return 4;
      case 'Delivered':
        return 5;
      default:
        return 0;
    }
  };

  const currentStep = getStepIndex(order.status);

  const handleCopyTracking = () => {
    if (order?.trackingId && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(order.trackingId).catch(() => {});
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 2000);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* Top Navigation & Exit Bar */}
      <div className="flex items-center justify-between">
        {onBackToOrders ? (
          <button
            type="button"
            onClick={onBackToOrders}
            className="flex items-center gap-1.5 text-xs font-bold text-[#8B5E34] hover:underline cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" /> {language === 'hi' ? '← मेरे ऑर्डर सूची पर वापस जाएं' : 'Back to My Orders & Shipping History'}
          </button>
        ) : <div />}

        {onBackToOrders && (
          <button
            type="button"
            onClick={onBackToOrders}
            aria-label="Exit Tracking"
            title={language === 'hi' ? 'बाहर निकलें' : 'Exit'}
            className="p-2 text-[#8C7355] hover:text-[#3E2723] hover:bg-[#F5F1EE] rounded-xl transition-colors cursor-pointer flex items-center gap-1 text-xs font-semibold"
          >
            <span>{language === 'hi' ? 'बाहर निकलें' : 'Exit'}</span>
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Main Tracking Summary Card */}
      <div className="p-6 bg-white border border-[#E6D5C3] rounded-3xl shadow-sm space-y-6">
        {/* Top Tracking Header */}
        <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-[#E6D5C3]">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`text-xs uppercase tracking-wider font-bold px-2.5 py-1 rounded-md border ${
                  isTerminated
                    ? 'bg-red-50 text-red-800 border-red-200'
                    : isReturnActive
                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                    : isExchangeActive
                    ? 'bg-blue-50 text-blue-800 border-blue-200'
                    : 'bg-[#F5F1EE] text-[#8B5E34] border-[#E6D5C3]'
                }`}
              >
                {translateOrderStatus(order.status, language)}
              </span>
              {order.isB2B && (
                <span className="text-[11px] font-bold px-2.5 py-1 rounded-md bg-[#244238] text-white">
                  {language === 'hi' ? 'B2B थोक' : 'B2B Wholesale'}
                </span>
              )}
              <span className="text-[11px] font-bold px-2.5 py-1 rounded-md bg-[#FAF9F7] border border-[#E6D5C3] text-[#3E2723]">
                {language === 'hi' ? 'भुगतान:' : 'Payment:'} {translatePaymentStatus(order.paymentStatus, language)}
              </span>
              {order.autoAccepted && (
                <span className="text-[11px] font-bold px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800">
                  {language === 'hi' ? '✓ AI द्वारा स्वतः स्वीकृत' : '✓ AI Auto-Accepted'}
                </span>
              )}
              {order.availabilityStatus && (
                <span className="text-[11px] font-bold px-2.5 py-1 rounded-md bg-[#FAF6F0] border border-[#E6D5C3] text-[#6D5843] capitalize">
                  {language === 'hi' ? 'उपलब्धता:' : 'Availability:'}{' '}
                  {translateAvailabilityStatus(order.availabilityStatus, language).replace(/_/g, ' ')}
                </span>
              )}
            </div>
            <h2 className="text-2xl font-bold font-serif text-[#3E2723] mt-2">
              {t.orderId}: {order.orderCode || `#${order.trackingId}`}
            </h2>
            <p className="text-xs text-[#8C7355] mt-0.5">
              {new Date(order.createdAt).toLocaleDateString(
                language === 'hi' ? 'hi-IN' : 'en-IN',
                { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }
              )}
              {order.expectedPrepText
                ? ` · ${language === 'hi' ? 'तैयारी समय:' : 'Prep:'} ${order.expectedPrepText}`
                : ''}
            </p>
            {order.aiAvailabilityNote && (
              <p className="text-[11px] text-[#6D5843] italic mt-1">{order.aiAvailabilityNote}</p>
            )}
          </div>

          <div className="flex flex-col sm:items-end gap-1.5">
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono font-bold bg-[#FAF9F7] px-3 py-1.5 rounded-xl border border-[#E6D5C3] text-[#3E2723]">
                {t.trackingNumber}: {order.trackingId}
              </span>
              <button
                type="button"
                onClick={handleCopyTracking}
                className="p-1.5 bg-[#FAF9F7] hover:bg-[#F5F1EE] border border-[#E6D5C3] rounded-xl text-[#8C7355] hover:text-[#8B5E34] transition-colors"
                title={language === 'hi' ? 'ट्रैकिंग नंबर कॉपी करें' : 'Copy tracking number'}
              >
                {copiedId ? <Check className="w-4 h-4 text-green-600" /> : <Copy className="w-4 h-4" />}
              </button>
            </div>
            <span className="text-xs text-[#3E2723] font-medium flex items-center gap-1 flex-wrap justify-end">
              <Truck className="w-3.5 h-3.5 text-[#8B5E34]" /> {t.courierPartner}:{' '}
              <strong className="text-[#3E2723]">{translateCourierPartner(order.courierPartner, language)}</strong>
              {order.courierAutoAssigned && (
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                  {language === 'hi' ? 'स्वतः आवंटित' : 'Auto-Assigned'}
                </span>
              )}
            </span>
            {order.courierHub && (
              <span className="text-[11px] text-[#6D5843]">{order.courierHub}</span>
            )}
            {!isTerminated && (
              <span className="text-xs text-[#8B5E34] font-semibold">
                {t.estimatedArrival}: {order.estimatedDelivery}
              </span>
            )}
          </div>
        </div>

        {/* Honest Manual Tracking Mode Notice when live courier API is not configured */}
        {!order.liveCourierEnabled && !isTerminated && (
          <div className="p-3 bg-[#FAF9F7] border border-[#E6D5C3] rounded-2xl text-[11px] text-[#6D5843] flex items-center gap-2">
            <Info className="w-4 h-4 text-[#8B5E34] shrink-0" />
            <span>
              {language === 'hi'
                ? 'मैनुअल ट्रैकिंग मोड: लाइव कूरियर API एकीकृत नहीं है — डिलीवरी चरण कारीगर द्वारा मैन्युअल रूप से अपडेट किए जाते हैं।'
                : 'Manual Tracking Mode: Live courier API integration is not enabled — shipment milestones below are updated directly by the artisan.'}
            </span>
          </div>
        )}

        {/* Cancellation Notice Banner */}
        {isCancelled && order.cancellationDetails && (
          <div className="p-4 bg-red-50/70 border border-red-200 rounded-2xl space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-red-900 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-red-700" />
                {language === 'hi' ? 'ऑर्डर सफलतापूर्वक रद्द कर दिया गया है' : 'Order Has Been Cancelled'}
              </span>
              <span className="text-[11px] font-bold text-red-800 bg-red-100/80 px-2 py-0.5 rounded-md">
                {order.refundStatus === 'Not Applicable' || order.cancellationDetails.refundStatus === 'Not Applicable'
                  ? (language === 'hi' ? 'रिफंड लागू नहीं (असत्यापित/सीओडी)' : 'No Refund Needed (Unpaid/Unverified)')
                  : translateRefundStatus(order.refundStatus || order.cancellationDetails.refundStatus, language)}
              </span>
            </div>
            <p className="text-xs text-red-800">
              <strong>{language === 'hi' ? 'कारण:' : 'Reason:'}</strong> {order.cancellationDetails.reason}
            </p>
            {order.cancellationDetails.comments && (
              <p className="text-[11px] text-red-700">
                <strong>{language === 'hi' ? 'टिप्पणी:' : 'Note:'}</strong> {order.cancellationDetails.comments}
              </p>
            )}
            <div className="text-[11px] text-red-900 pt-1 border-t border-red-200 flex items-center gap-2">
              <ShieldCheck className="w-3.5 h-3.5 text-green-700 shrink-0" />
              <span>
                {order.refundStatus === 'Not Applicable' || order.cancellationDetails.refundStatus === 'Not Applicable'
                  ? (language === 'hi'
                      ? 'यह ऑर्डर सत्यापित भुगतान के बिना था, इसलिए किसी मौद्रिक रिफंड की आवश्यकता नहीं है।'
                      : 'This order did not have a verified settled payment, so no monetary refund is required.')
                  : (language === 'hi'
                      ? `₹${order.totalAmount.toLocaleString('en-IN')} की रिफंड प्रक्रिया शुरू हो चुकी है (${translateRefundStatus(order.refundStatus, language)})।`
                      : `Refund of ₹${order.totalAmount.toLocaleString('en-IN')} has been recorded (${order.refundStatus || 'Refund Pending'}).`)}
              </span>
            </div>
          </div>
        )}

        {/* Return Status Banner */}
        {isReturnActive && order.returnDetails && (
          <div className="p-4 bg-amber-50/80 border border-amber-200 rounded-2xl space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                <RotateCcw className="w-4 h-4 text-amber-700" />
                {language === 'hi' ? 'हस्तशिल्प वापसी अनुरोध सक्रिय है' : 'Craft Return Request In Progress'}
              </span>
              <span className="text-[11px] font-bold text-amber-900 bg-amber-100 px-2.5 py-0.5 rounded-md">
                {translateOrderStatus(order.status, language)}
              </span>
            </div>
            <p className="text-xs text-amber-800">
              <strong>{language === 'hi' ? 'वापसी का कारण:' : 'Return Reason:'}</strong> {order.returnDetails.reason}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-amber-900 pt-1 border-t border-amber-200">
              <p>
                <strong>{language === 'hi' ? 'रिवर्स पिकअप कूरियर:' : 'Reverse Pickup:'}</strong> BlueDart Express ({order.returnDetails.pickupTrackingId || 'REV-ASSIGNED'})
              </p>
              <p>
                <strong>{language === 'hi' ? 'रिफंड माध्यम:' : 'Refund Method:'}</strong> {order.returnDetails.refundMethod || 'Original UPI Account'}
              </p>
            </div>
          </div>
        )}

        {/* Exchange Status Banner */}
        {isExchangeActive && order.exchangeDetails && (
          <div className="p-4 bg-blue-50/80 border border-blue-200 rounded-2xl space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-blue-900 flex items-center gap-1.5">
                <RefreshCw className="w-4 h-4 text-blue-700" />
                {language === 'hi' ? 'हस्तशिल्प एक्सचेंज अनुरोध प्रक्रियाधीन' : 'Craft Exchange In Progress'}
              </span>
              <span className="text-[11px] font-bold text-blue-900 bg-blue-100 px-2.5 py-0.5 rounded-md">
                {translateOrderStatus(order.status, language)}
              </span>
            </div>
            <p className="text-xs text-blue-800">
              <strong>{language === 'hi' ? 'एक्सचेंज कारण:' : 'Exchange Reason:'}</strong> {order.exchangeDetails.reason}
            </p>
            <p className="text-[11px] text-blue-900 bg-white/70 p-2 rounded-lg border border-blue-200">
              <strong>{language === 'hi' ? 'बदले जाने वाले उत्पाद का विवरण:' : 'Replacement Requirements:'}</strong> {order.exchangeDetails.exchangeItemDetails}
            </p>
          </div>
        )}

        {/* Artisan Rejection Banner */}
        {isRejected && (
          <div className="p-4 bg-red-50/70 border border-red-200 rounded-2xl space-y-1.5">
            <span className="text-xs font-bold text-red-900 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-red-700" />
              {language === 'hi' ? 'कारीगर द्वारा ऑर्डर अस्वीकार कर दिया गया' : 'Order Rejected by Artisan'}
            </span>
            <p className="text-xs text-red-800">
              <strong>{language === 'hi' ? 'विवरण:' : 'Details:'}</strong>{' '}
              {order.artisanRejectionReason ||
                (language === 'hi'
                  ? 'कारीगर वर्तमान में यह थोक ऑर्डर स्वीकार नहीं कर सके।'
                  : 'The artisan workshop could not accept this wholesale order.')}
            </p>
          </div>
        )}

        {/* Visual Progress Stepper (Only if not cancelled/rejected) */}
        {!isTerminated && (
          <div className="py-3">
            <h3 className="text-xs font-bold text-[#3E2723] uppercase tracking-wider mb-6">
              {language === 'hi' ? 'लाइव डिलीवरी चरण' : 'Live Delivery Journey'}
            </h3>

            <div className="relative">
              {/* Desktop Horizontal Stepper */}
              <div className="hidden sm:grid grid-cols-6 gap-2 relative z-10">
                {STEPS.map((step, idx) => {
                  const isCompleted = idx <= currentStep;
                  const isCurrent = idx === currentStep;
                  const IconComponent = step.icon;

                  return (
                    <div key={step.status} className="flex flex-col items-center text-center space-y-2">
                      <div
                        className={`w-10 h-10 rounded-2xl flex items-center justify-center transition-all shadow-xs ${
                          isCompleted
                            ? 'bg-[#8B5E34] text-white ring-4 ring-[#F5F1EE]'
                            : 'bg-[#FAF9F7] text-[#8C7355] border border-[#E6D5C3]'
                        } ${isCurrent ? 'bg-[#8B5E34] text-white ring-4 ring-[#E6D5C3] scale-110' : ''}`}
                      >
                        <IconComponent className="w-5 h-5" />
                      </div>
                      <div>
                        <p className={`text-xs font-bold ${isCurrent ? 'text-[#8B5E34]' : isCompleted ? 'text-[#3E2723]' : 'text-[#8C7355]'}`}>
                          {step.label}
                        </p>
                        <p className="text-[10px] text-[#8C7355] leading-tight mt-0.5 line-clamp-2">
                          {step.desc}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Connecting Bar */}
              <div className="hidden sm:block absolute top-5 left-8 right-8 h-1 bg-[#E6D5C3] -z-0">
                <div
                  className="h-full bg-gradient-to-r from-[#8B5E34] to-[#3E2723] transition-all duration-500"
                  style={{ width: `${(currentStep / (STEPS.length - 1)) * 100}%` }}
                />
              </div>

              {/* Mobile Vertical Stepper */}
              <div className="sm:hidden space-y-4">
                {STEPS.map((step, idx) => {
                  const isCompleted = idx <= currentStep;
                  const isCurrent = idx === currentStep;
                  const IconComponent = step.icon;

                  return (
                    <div key={step.status} className="flex items-start gap-3">
                      <div
                        className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                          isCompleted ? 'bg-[#8B5E34] text-white' : 'bg-[#FAF9F7] text-[#8C7355] border border-[#E6D5C3]'
                        } ${isCurrent ? 'bg-[#8B5E34] text-white ring-2 ring-[#E6D5C3]' : ''}`}
                      >
                        <IconComponent className="w-4 h-4" />
                      </div>
                      <div>
                        <p className={`text-xs font-bold ${isCurrent ? 'text-[#8B5E34]' : isCompleted ? 'text-[#3E2723]' : 'text-[#8C7355]'}`}>
                          {step.label}
                        </p>
                        <p className="text-[11px] text-[#8C7355]">{step.desc}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Action Buttons for Cancel, Return, Exchange */}
        <div className="p-4 bg-[#FAF9F7] rounded-2xl border border-[#E6D5C3] flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-[#8C7355] flex items-center gap-1.5">
            <Info className="w-4 h-4 text-[#8B5E34]" />
            <span>
              {isCancellable
                ? language === 'hi'
                  ? 'डिलीवरी से पहले किसी भी समय ऑर्डर रद्द करने का विकल्प उपलब्ध है।'
                  : 'You can cancel this order any time before delivery for a 100% instant refund.'
                : isReturnExchangeEligible
                ? language === 'hi'
                  ? 'डिलीवरी के 7 दिनों के भीतर आसान वापसी और एक्सचेंज सुविधा उपलब्ध है।'
                  : 'Delivered items are eligible for doorstep return or exchange within 7 days.'
                : language === 'hi'
                ? 'हस्तशिल्प ऑर्डर सहायता'
                : 'Handcrafted order support available.'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Cancel Button */}
            {isCancellable && onCancelOrder && (
              <button
                type="button"
                onClick={() => setShowCancelModal(true)}
                className="px-4 py-2 text-xs font-bold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-xl transition-all flex items-center gap-1.5 shadow-2xs"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                {t.cancelOrderBtn}
              </button>
            )}

            {/* Return Button */}
            {isReturnExchangeEligible && onRequestReturn && (
              <button
                type="button"
                onClick={() => {
                  setReturnExchangeMode('return');
                  setShowReturnExchangeModal(true);
                }}
                className="px-4 py-2 text-xs font-bold text-[#8B5E34] bg-white hover:bg-[#F5F1EE] border border-[#E6D5C3] rounded-xl transition-all flex items-center gap-1.5 shadow-2xs"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {t.returnProductBtn}
              </button>
            )}

            {/* Exchange Button */}
            {isReturnExchangeEligible && onRequestExchange && (
              <button
                type="button"
                onClick={() => {
                  setReturnExchangeMode('exchange');
                  setShowReturnExchangeModal(true);
                }}
                className="px-4 py-2 text-xs font-bold text-white bg-[#8B5E34] hover:bg-[#734B26] rounded-xl transition-all flex items-center gap-1.5 shadow-2xs"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {t.exchangeProductBtn}
              </button>
            )}
          </div>
        </div>

        {/* Checkpoint Timeline List */}
        {order.trackingTimeline && order.trackingTimeline.length > 0 && (
          <div className="p-4 bg-[#FAF9F7] border border-[#E6D5C3] rounded-2xl space-y-3">
            <h4 className="text-xs font-bold text-[#3E2723] uppercase tracking-wider flex items-center gap-1.5">
              <MapPin className="w-4 h-4 text-[#8B5E34]" /> {language === 'hi' ? 'ट्रैकिंग समयरेखा एवं हब स्कैन' : 'Tracking Timeline & Hub Scans'}
            </h4>
            <div className="space-y-3">
              {order.trackingTimeline.map((item, idx) => (
                <div key={idx} className="flex items-start gap-3 text-xs">
                  <div
                    className={`w-2.5 h-2.5 rounded-full mt-1 shrink-0 ${
                      item.completed ? 'bg-[#8B5E34]' : 'bg-[#A68B6D]/40'
                    } ${item.current ? 'ring-4 ring-[#8B5E34]/20 bg-[#8B5E34]' : ''}`}
                  />
                  <div className="flex-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-1">
                      <strong className="text-[#3E2723]">{item.title}</strong>
                      <span className="text-[11px] text-[#8C7355] font-mono">{item.date}</span>
                    </div>
                    <p className="text-[#8C7355] text-[11px] mt-0.5">
                      {item.description} ({item.location})
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Two-Column Grid: Customer Shipping Details & Ordered Items */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Customer Shipping Details Card */}
        <div className="p-6 bg-white border border-[#E6D5C3] rounded-3xl shadow-xs space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-[#E6D5C3]">
            <Home className="w-5 h-5 text-[#8B5E34]" />
            <h3 className="text-base font-bold font-serif text-[#3E2723]">
              {language === 'hi' ? 'ग्राहक डिलीवरी का पता' : 'Customer Shipping Details'}
            </h3>
          </div>

          <div className="space-y-2.5 text-xs text-[#3E2723]">
            <div className="flex items-center gap-2">
              <User className="w-4 h-4 text-[#8C7355] shrink-0" />
              <span>
                {language === 'hi' ? 'प्राप्तकर्ता:' : 'Recipient:'}{' '}
                <strong className="text-sm">{order.shippingDetails?.fullName || (language === 'hi' ? 'ग्राहक' : 'Valued Customer')}</strong>
              </span>
            </div>

            <div className="flex items-center gap-2">
              <Phone className="w-4 h-4 text-[#8C7355] shrink-0" />
              <span>
                {language === 'hi' ? 'संपर्क नंबर:' : 'Contact:'}{' '}
                <strong>{order.shippingDetails?.phone || 'N/A'}</strong>
              </span>
            </div>

            <div className="flex items-start gap-2 pt-1">
              <MapPin className="w-4 h-4 text-[#8C7355] shrink-0 mt-0.5" />
              <div className="leading-relaxed">
                <p>{order.shippingDetails?.addressLine1 || ''}</p>
                {order.shippingDetails?.addressLine2 && <p>{order.shippingDetails.addressLine2}</p>}
                <p className="font-semibold text-[#8B5E34]">
                  {order.shippingDetails?.city || ''}, {order.shippingDetails?.state || ''} - {order.shippingDetails?.pincode || ''}
                </p>
                {order.shippingDetails?.landmark && (
                  <p className="text-[11px] text-[#8C7355] mt-1">
                    {language === 'hi' ? 'लैंडमार्क:' : 'Landmark:'} {order.shippingDetails.landmark}
                  </p>
                )}
              </div>
            </div>

            {order.shippingDetails?.deliveryNotes && (
              <div className="p-3 bg-[#FAF9F7] rounded-xl text-[11px] text-[#6D5843] border border-[#E6D5C3]">
                <strong className="text-[#3E2723]">
                  {language === 'hi' ? 'डिलीवरी निर्देश:' : 'Delivery Instructions:'}
                </strong>{' '}
                {order.shippingDetails.deliveryNotes}
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-[#E6D5C3] flex items-center justify-between text-xs text-[#8C7355]">
            <span>
              {language === 'hi' ? 'भुगतान विधि:' : 'Payment Method:'}{' '}
              <strong className="text-[#3E2723]">{translatePaymentMethod(order.paymentMethod, language)}</strong>
            </span>
            <span className="font-bold text-[#8B5E34] bg-[#F5F1EE] border border-[#E6D5C3] px-2 py-0.5 rounded-md">
              {translatePaymentStatus(order.paymentStatus, language)}
            </span>
          </div>
        </div>

        {/* Ordered Product Breakdown */}
        <div className="p-6 bg-white border border-[#E6D5C3] rounded-3xl shadow-xs space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#E6D5C3]">
            <h3 className="text-base font-bold font-serif text-[#3E2723]">
              {language === 'hi' ? 'ऑर्डर किए गए उत्पाद' : 'Ordered Items'} ({order.items.length})
            </h3>
            <span className="text-xs text-[#8C7355]">
              {order.items.reduce((a, x) => a + x.qty, 0)} {language === 'hi' ? 'इकाई' : 'units'}
            </span>
          </div>

          <div className="divide-y divide-[#E6D5C3] space-y-3">
            {(order.items || []).map((item, idx) => (
              <div key={idx} className="flex items-center gap-3 pt-3 first:pt-0">
                <div className="w-12 h-12 rounded-xl bg-[#F5F1EE] border border-[#E6D5C3] overflow-hidden flex items-center justify-center shrink-0">
                  {item.image ? (
                    <img src={item.image} alt={item.name} className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-2xl">{item.emoji}</span>
                  )}
                </div>

                <div className="flex-1 min-w-0">
                  <h4 className="text-xs font-bold text-[#3E2723] truncate">{item.name}</h4>
                  <p className="text-[11px] text-[#8C7355]">
                    {language === 'hi' ? 'कारीगर:' : 'Crafted by'} {item.artisanName}
                  </p>
                  <p className="text-xs font-semibold font-serif text-[#8B5E34] mt-0.5">
                    ₹{(Number(item.price) || 0).toLocaleString('en-IN')} × {item.qty}
                  </p>
                </div>

                {onOpenProduct && (
                  <button
                    type="button"
                    onClick={() => onOpenProduct(item.productId)}
                    className="p-1.5 text-xs text-[#8B5E34] hover:bg-[#F5F1EE] rounded-lg"
                    title={language === 'hi' ? 'उत्पाद देखें' : 'View product'}
                  >
                    <ExternalLink className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>

          {/* Pricing summary */}
          <div className="pt-3 border-t border-[#E6D5C3] space-y-1.5 text-xs">
            <div className="flex justify-between text-[#8C7355]">
              <span>{language === 'hi' ? 'उप-योग' : 'Subtotal'}</span>
              <span>₹{(Number(order.subtotal) || 0).toLocaleString('en-IN')}</span>
            </div>
            <div className="flex justify-between text-[#8C7355]">
              <span>{language === 'hi' ? 'शिपिंग शुल्क' : 'Handcrafted Shipping'}</span>
              <span className="text-[#8B5E34] font-semibold">
                {order.shippingFee === 0
                  ? language === 'hi'
                    ? 'मुफ़्त'
                    : 'FREE'
                  : `₹${order.shippingFee}`}
              </span>
            </div>
            <div className="flex justify-between text-sm font-bold text-[#3E2723] pt-2 border-t border-[#E6D5C3]">
              <span>{language === 'hi' ? 'कुल भुगतान' : 'Total Paid'}</span>
              <span className="font-serif text-base text-[#8B5E34]">
                ₹{(Number(order.totalAmount) || 0).toLocaleString('en-IN')}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Cancel Order Modal */}
      {showCancelModal && onCancelOrder && (
        <CancelOrderModal
          order={order}
          isOpen={showCancelModal}
          onClose={() => setShowCancelModal(false)}
          onConfirmCancel={(orderId, reason, comments) => {
            onCancelOrder(orderId, reason, comments);
            setShowCancelModal(false);
          }}
        />
      )}

      {/* Return / Exchange Modal */}
      {showReturnExchangeModal && (
        <ReturnExchangeModal
          order={order}
          isOpen={showReturnExchangeModal}
          initialMode={returnExchangeMode}
          onClose={() => setShowReturnExchangeModal(false)}
          onSubmitReturn={(orderId, reason, refundMethod, comments) => {
            if (onRequestReturn) {
              onRequestReturn(orderId, reason, refundMethod, comments);
            }
            setShowReturnExchangeModal(false);
          }}
          onSubmitExchange={(orderId, reason, exchangeDetails, comments) => {
            if (onRequestExchange) {
              onRequestExchange(orderId, reason, exchangeDetails, comments);
            }
            setShowReturnExchangeModal(false);
          }}
        />
      )}
    </div>
  );
};
