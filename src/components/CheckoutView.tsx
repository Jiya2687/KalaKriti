import React, { useState, useEffect, useMemo } from 'react';
import { CartItem, ShippingDetails, Order, Product } from '../types';
import { UpiPaymentModal } from './UpiPaymentModal';
import { useLanguage } from '../context/LanguageContext';
import { translateOrderStatus, translatePaymentStatus } from '../data/translations';
import {
  QrCode,
  ShieldCheck,
  MapPin,
  ArrowLeft,
  CheckCircle2,
  Lock,
  AlertCircle,
  X,
  CreditCard,
  RefreshCw,
  Loader2,
} from 'lucide-react';

interface CheckoutViewProps {
  items: CartItem[];
  defaultShipping: ShippingDetails;
  customerId?: string;
  products?: Product[];
  onOrderPlaced: (newOrder: Order, catalogSnapshot?: any[]) => void;
  onApplyCatalogSnapshot?: (catalogSnapshot: any[]) => void;
  onCancelOrder?: (orderId: string, reason: string, comments?: string) => void;
  onBackToCart: () => void;
}

const PENDING_CHECKOUT_KEY = 'kalakriti_pending_checkout';

function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if ((window as any).Razorpay) {
      resolve(true);
      return;
    }
    const existing = document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(true));
      existing.addEventListener('error', () => resolve(false));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export const CheckoutView: React.FC<CheckoutViewProps> = ({
  items,
  defaultShipping,
  customerId = 'cust_current',
  products = [],
  onOrderPlaced,
  onApplyCatalogSnapshot,
  onCancelOrder,
  onBackToCart,
}) => {
  const { language, t } = useLanguage();
  const [shipping, setShipping] = useState<ShippingDetails>(() => ({
    fullName: defaultShipping?.fullName || '',
    phone: defaultShipping?.phone || '',
    email: defaultShipping?.email || '',
    addressLine1: defaultShipping?.addressLine1 || '',
    addressLine2: defaultShipping?.addressLine2 || '',
    city: defaultShipping?.city || '',
    state: defaultShipping?.state || '',
    pincode: defaultShipping?.pincode || '',
    landmark: defaultShipping?.landmark || '',
    deliveryNotes: defaultShipping?.deliveryNotes || '',
  }));

  const [paymentMethod, setPaymentMethod] = useState<'RAZORPAY' | 'UPI_QR' | 'COD'>('UPI_QR');
  const [isUpiModalOpen, setIsUpiModalOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoBanner, setInfoBanner] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [pendingOrder, setPendingOrder] = useState<Order | null>(null);
  const [recoverableOrder, setRecoverableOrder] = useState<Order | null>(null);
  const [availabilityIssueOrder, setAvailabilityIssueOrder] = useState<Order | null>(null);
  const [latestCatalogSnapshot, setLatestCatalogSnapshot] = useState<any[] | undefined>(undefined);

  const validItems = (Array.isArray(items) ? items : []).filter(
    (item): item is CartItem => Boolean(item && item.product)
  );

  const cartFingerprint = useMemo(
    () =>
      validItems
        .map((i) => `${i.product.id}:${i.quantity}:${i.product.price}`)
        .sort()
        .join('|'),
    [validItems]
  );

  // Persistent idempotency key per cart draft to prevent duplicate orders on refresh/retry
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => {
    try {
      const saved = sessionStorage.getItem(PENDING_CHECKOUT_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed?.idempotencyKey && parsed?.cartFingerprint === cartFingerprint) {
          return parsed.idempotencyKey;
        }
      }
    } catch {
      // ignore
    }
    return `idem_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  });

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(PENDING_CHECKOUT_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed?.cartFingerprint !== cartFingerprint && cartFingerprint) {
          const freshKey = `idem_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
          setIdempotencyKey(freshKey);
          sessionStorage.setItem(
            PENDING_CHECKOUT_KEY,
            JSON.stringify({ idempotencyKey: freshKey, cartFingerprint })
          );
        }
      } else if (cartFingerprint) {
        sessionStorage.setItem(
          PENDING_CHECKOUT_KEY,
          JSON.stringify({ idempotencyKey, cartFingerprint })
        );
      }
    } catch {
      // ignore
    }
  }, [cartFingerprint]);

  // Payment Recovery on mount if an order was already created for this idempotencyKey
  useEffect(() => {
    const reconcilePending = async () => {
      try {
        const saved = sessionStorage.getItem(PENDING_CHECKOUT_KEY);
        if (!saved) return;
        const parsed = JSON.parse(saved);
        if (!parsed?.orderId && !parsed?.idempotencyKey) return;

        const res = await fetch('/api/payments/reconcile', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            idempotencyKey: parsed.idempotencyKey,
            orderId: parsed.orderId,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data?.catalogSnapshot) {
            setLatestCatalogSnapshot(data.catalogSnapshot);
            onApplyCatalogSnapshot?.(data.catalogSnapshot);
          }
          if (data?.found && data.order) {
            if (
              (data.order.paymentStatus === 'Successful' ||
                data.order.paymentStatus === 'Pending Verification' ||
                data.order.paymentStatus === 'Pending (On Delivery)') &&
              data.order.status !== 'Availability Issue'
            ) {
              sessionStorage.removeItem(PENDING_CHECKOUT_KEY);
              onOrderPlaced(data.order, data.catalogSnapshot);
            } else if (data.order.status === 'Availability Issue') {
              setPendingOrder(data.order);
              setAvailabilityIssueOrder(data.order);
            } else if (data.order.status !== 'Cancelled') {
              setPendingOrder(data.order);
              setRecoverableOrder(data.order);
            }
          }
        }
      } catch {
        // non-fatal if server has not recorded an order yet
      }
    };
    reconcilePending();
  }, []);

  const displaySubtotal = pendingOrder?.subtotal ?? validItems.reduce(
    (sum, item) => sum + (Number(item.product?.price) || 0) * (Number(item.quantity) || 1),
    0
  );
  const subtotal = displaySubtotal;
  const shippingFee = pendingOrder?.shippingFee ?? (subtotal > 1999 || subtotal === 0 ? 0 : 99);
  const totalAmount = pendingOrder?.totalAmount ?? subtotal + shippingFee;

  const firstArtisanName = validItems[0]?.product?.artisanName || 'KalaKriti Artisan Collective';
  const payeeUpi = firstArtisanName
    ? `${firstArtisanName.toLowerCase().replace(/[^a-z0-9]/g, '') || 'kalakriti'}@upi`
    : 'kalakriti.artisan@okhdfcbank';

  if (validItems.length === 0) {
    return (
      <div className="max-w-2xl mx-auto p-12 text-center bg-white border border-[#E6D5C3] rounded-3xl space-y-4 shadow-xs">
        <span className="text-4xl">🛍️</span>
        <h3 className="text-lg font-bold font-serif text-[#3E2723]">
          {language === 'hi' ? 'आपकी टोकरी खाली है' : 'Your Shopping Bag is Empty'}
        </h3>
        <p className="text-xs text-[#8C7355]">
          {language === 'hi'
            ? 'कृपया चेकआउट करने से पहले कारीगर बाज़ार से उत्पाद जोड़ें।'
            : 'Please add handcrafted items from the artisan marketplace before proceeding to checkout.'}
        </p>
        <button
          type="button"
          onClick={onBackToCart}
          className="px-5 py-2.5 bg-[#8B5E34] hover:bg-[#734B26] text-white text-xs font-bold rounded-xl transition-colors cursor-pointer"
        >
          {language === 'hi' ? 'कारीगर बाज़ार देखें' : 'Browse Artisan Marketplace'}
        </button>
      </div>
    );
  }

  const syncCatalogAndCreateServerOrder = async (): Promise<Order> => {
    const syncList = [...products];
    for (const ci of validItems) {
      if (!syncList.some((p) => p.id === ci.product.id)) {
        syncList.push(ci.product);
      }
    }

    await fetch('/api/catalog/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ products: syncList }),
    });

    const checkoutRes = await fetch('/api/orders/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        idempotencyKey,
        customerId,
        items: validItems.map((i) => ({
          productId: i.product.id,
          qty: Number(i.quantity) || 1,
          clientPrice: Number(i.product.price) || 0,
        })),
        shippingDetails: shipping,
        paymentMethod,
        clientTotalPaise: Math.round(totalAmount * 100),
      }),
    });

    const checkoutData = await checkoutRes.json();
    if (!checkoutRes.ok || !checkoutData?.order) {
      throw new Error(
        checkoutData?.error ||
          (language === 'hi' ? 'सर्वर चेकआउट सत्यापन विफल रहा।' : 'Server checkout validation failed.')
      );
    }

    if (checkoutData?.catalogSnapshot) {
      setLatestCatalogSnapshot(checkoutData.catalogSnapshot);
      onApplyCatalogSnapshot?.(checkoutData.catalogSnapshot);
    }

    try {
      sessionStorage.setItem(
        PENDING_CHECKOUT_KEY,
        JSON.stringify({
          idempotencyKey,
          cartFingerprint,
          orderId: checkoutData.order.id,
        })
      );
    } catch {
      // ignore
    }

    setPendingOrder(checkoutData.order);
    if (checkoutData.availabilityIssue || checkoutData.order.status === 'Availability Issue') {
      setAvailabilityIssueOrder(checkoutData.order);
    } else {
      setAvailabilityIssueOrder(null);
    }
    return checkoutData.order;
  };

  const clearPendingSessionAndComplete = (finalOrder: Order, snap?: any[]) => {
    try {
      sessionStorage.removeItem(PENDING_CHECKOUT_KEY);
    } catch {
      // ignore
    }
    setPendingOrder(null);
    setRecoverableOrder(null);
    setAvailabilityIssueOrder(null);
    setIsUpiModalOpen(false);
    onOrderPlaced(finalOrder, snap || latestCatalogSnapshot);
  };

  const handleSwapUnavailableItem = async (unavailableProductId: string, replacementProductId: string) => {
    if (!pendingOrder || isProcessing) return;
    setIsProcessing(true);
    setErrorMsg('');
    try {
      const updatedItems = pendingOrder.items.map((item) =>
        item.productId === unavailableProductId
          ? { productId: replacementProductId, qty: item.qty }
          : { productId: item.productId, qty: item.qty }
      );
      const res = await fetch(`/api/orders/${encodeURIComponent(pendingOrder.id)}/modify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: updatedItems }),
      });
      const data = await res.json();
      if (!res.ok || !data?.order) {
        throw new Error(
          data?.error ||
            (language === 'hi' ? 'ऑर्डर आइटम अपडेट करने में विफल।' : 'Failed to update order items.')
        );
      }
      if (data.catalogSnapshot) {
        setLatestCatalogSnapshot(data.catalogSnapshot);
        onApplyCatalogSnapshot?.(data.catalogSnapshot);
      }
      setPendingOrder(data.order);
      if (data.availabilityIssue || data.order.status === 'Availability Issue') {
        setAvailabilityIssueOrder(data.order);
        setInfoBanner(
          language === 'hi'
            ? 'विकल्प आइटम की अभी भी समीक्षा आवश्यक है। कृपया कोई अन्य विकल्प चुनें या रद्द करें।'
            : 'Replacement item still needs review. Please pick another option or cancel.'
        );
      } else {
        setAvailabilityIssueOrder(null);
        setInfoBanner(
          language === 'hi'
            ? `ऑर्डर ${data.order.orderCode} "${translateOrderStatus(data.order.status, language)}" स्थिति में अपडेट हो गया! अब आप भुगतान पूरा कर सकते हैं।`
            : `Order ${data.order.orderCode} updated to "${data.order.status}"! You can now complete payment.`
        );
      }
    } catch (err: any) {
      setErrorMsg(
        err?.message || (language === 'hi' ? 'आइटम बदलने में असमर्थ।' : 'Unable to swap item.')
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const handleCancelAvailabilityIssueOrder = async () => {
    if (!pendingOrder || isProcessing) return;
    setIsProcessing(true);
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(pendingOrder.id)}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Cancelled due to product availability issue' }),
      });
      const data = await res.json().catch(() => ({}));
      if (data?.catalogSnapshot) {
        onApplyCatalogSnapshot?.(data.catalogSnapshot);
      }
      if (data?.order && onCancelOrder) {
        // Keep orders log consistent if needed
      }
      sessionStorage.removeItem(PENDING_CHECKOUT_KEY);
      const freshKey = `idem_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
      setIdempotencyKey(freshKey);
      setPendingOrder(null);
      setAvailabilityIssueOrder(null);
      setRecoverableOrder(null);
      setInfoBanner(
        language === 'hi'
          ? 'ऑर्डर सफलतापूर्वक रद्द किया गया। कोई भुगतान नहीं काटा गया।'
          : 'Order cancelled cleanly. No payment was collected.'
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const handleInitiatePayment = async () => {
    if (isProcessing) return;

    if (validItems.length === 0) {
      setErrorMsg(language === 'hi' ? 'आपकी टोकरी खाली है।' : 'Cannot checkout with an empty bag.');
      return;
    }

    if (
      !shipping?.fullName?.trim() ||
      !shipping?.phone?.trim() ||
      !shipping?.addressLine1?.trim() ||
      !shipping?.city?.trim() ||
      !shipping?.pincode?.trim()
    ) {
      setErrorMsg(
        language === 'hi'
          ? 'कृपया डिलीवरी और शिपिंग के सभी आवश्यक विवरण भरें।'
          : 'Please complete all required customer shipping and delivery fields.'
      );
      return;
    }

    setErrorMsg('');
    setInfoBanner('');
    setIsProcessing(true);

    try {
      const serverOrder = pendingOrder || (await syncCatalogAndCreateServerOrder());

      // Stop BEFORE payment if inventory/availability check failed
      if (serverOrder.status === 'Availability Issue' || serverOrder.status === 'Cancelled') {
        setAvailabilityIssueOrder(serverOrder);
        setErrorMsg(
          language === 'hi'
            ? `ऑर्डर ${serverOrder.orderCode} में स्टॉक उपलब्धता की समस्या है। भुगतान से पहले कृपया नीचे उपलब्ध विकल्प चुनें या ऑर्डर रद्द करें।`
            : `Order ${serverOrder.orderCode} has a stock availability issue. Please swap with an available craft or cancel below before payment.`
        );
        return;
      }

      if (paymentMethod === 'COD') {
        const codRes = await fetch('/api/payments/cod', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ orderId: serverOrder.id }),
        });
        const codData = await codRes.json();
        if (!codRes.ok || !codData?.order) {
          throw new Error(
            codData?.error ||
              (language === 'hi'
                ? 'कैश ऑन डिलीवरी ऑर्डर की पुष्टि नहीं हो सकी।'
                : 'Could not confirm Cash on Delivery order.')
          );
        }
        clearPendingSessionAndComplete(codData.order, codData.catalogSnapshot);
        return;
      }

      if (paymentMethod === 'UPI_QR') {
        setIsUpiModalOpen(true);
        return;
      }

      // Razorpay Flow
      const rpOrderRes = await fetch('/api/payments/razorpay/create-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: serverOrder.id }),
      });
      const rpData = await rpOrderRes.json();

      if (rpOrderRes.status === 503 || rpData?.configured === false) {
        setInfoBanner(
          rpData?.error ||
            (language === 'hi'
              ? 'रेज़रपे सर्वर कुंजी कॉन्फ़िगर नहीं है। कृपया मैनुअल UPI QR या कैश ऑन डिलीवरी चुनें।'
              : 'Razorpay server keys are not configured. Please switch to Manual UPI QR (Pending Verification) or Cash on Delivery.')
        );
        return;
      }

      if (rpData?.alreadyPaid && rpData?.order) {
        clearPendingSessionAndComplete(rpData.order, rpData.catalogSnapshot);
        return;
      }

      if (!rpOrderRes.ok || !rpData?.razorpayOrderId) {
        throw new Error(
          rpData?.error ||
            (language === 'hi' ? 'रेज़रपे भुगतान शुरू करने में असमर्थ।' : 'Unable to initialize Razorpay payment.')
        );
      }

      const scriptLoaded = await loadRazorpayScript();
      if (!scriptLoaded || !(window as any).Razorpay) {
        throw new Error(
          language === 'hi'
            ? 'रेज़रपे चेकआउट स्क्रिप्ट लोड नहीं हो सकी। कृपया UPI QR या COD का उपयोग करें।'
            : 'Could not load Razorpay Checkout script. Please try UPI QR or COD.'
        );
      }

      const rzp = new (window as any).Razorpay({
        key: rpData.keyId || import.meta.env.VITE_RAZORPAY_KEY_ID,
        amount: rpData.amountPaise,
        currency: rpData.currency || 'INR',
        name: 'KalaKriti Artisan Marketplace',
        description: `Order ${serverOrder.orderCode || serverOrder.trackingId}`,
        order_id: rpData.razorpayOrderId,
        prefill: {
          name: shipping.fullName,
          email: shipping.email || '',
          contact: shipping.phone,
        },
        theme: { color: '#8B5E34' },
        handler: async (response: any) => {
          try {
            const verifyRes = await fetch('/api/payments/razorpay/verify', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                orderId: serverOrder.id,
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              }),
            });
            const verifyData = await verifyRes.json();
            if (!verifyRes.ok || !verifyData?.verified || !verifyData?.order) {
              setErrorMsg(
                verifyData?.error ||
                  (language === 'hi' ? 'भुगतान हस्ताक्षर सत्यापन विफल रहा।' : 'Payment signature verification failed.')
              );
              return;
            }
            clearPendingSessionAndComplete(verifyData.order, verifyData.catalogSnapshot);
          } catch (vErr: any) {
            setErrorMsg(
              vErr?.message ||
                (language === 'hi' ? 'रेज़रपे भुगतान सत्यापित करने में त्रुटि।' : 'Error verifying Razorpay payment.')
            );
          }
        },
        modal: {
          ondismiss: async () => {
            if (serverOrder.paymentId) {
              const failRes = await fetch(`/api/payments/${serverOrder.paymentId}/status`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ status: 'Cancelled', errorDescription: 'Checkout dismissed by buyer' }),
              }).catch(() => null);
              const failData = failRes ? await failRes.json().catch(() => null) : null;
              if (failData?.catalogSnapshot) {
                onApplyCatalogSnapshot?.(failData.catalogSnapshot);
              }
              if (failData?.order?.status === 'Cancelled') {
                sessionStorage.removeItem(PENDING_CHECKOUT_KEY);
                setIdempotencyKey(`idem_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`);
                setPendingOrder(null);
              }
            }
            setErrorMsg(
              language === 'hi'
                ? 'भुगतान विंडो बंद हो गई और आरक्षित स्टॉक मुक्त कर दिया गया। आप सुरक्षित रूप से पुनः प्रयास कर सकते हैं।'
                : 'Payment dismissed and reserved stock released cleanly. You can place a fresh attempt anytime.'
            );
          },
        },
      });

      rzp.on('payment.failed', async (failEvt: any) => {
        if (serverOrder.paymentId) {
          const failRes = await fetch(`/api/payments/${serverOrder.paymentId}/status`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              status: 'Failed',
              errorCode: failEvt?.error?.code,
              errorDescription: failEvt?.error?.description,
            }),
          }).catch(() => null);
          const failData = failRes ? await failRes.json().catch(() => null) : null;
          if (failData?.catalogSnapshot) {
            onApplyCatalogSnapshot?.(failData.catalogSnapshot);
          }
          if (failData?.order?.status === 'Cancelled') {
            sessionStorage.removeItem(PENDING_CHECKOUT_KEY);
            setIdempotencyKey(`idem_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`);
            setPendingOrder(null);
          }
        }
        setErrorMsg(
          failEvt?.error?.description ||
            (language === 'hi'
              ? 'गेटवे पर भुगतान विफल हो गया और आरक्षित स्टॉक मुक्त कर दिया गया।'
              : 'Payment failed at gateway and stock reservation was released.')
        );
      });

      rzp.open();
    } catch (err: any) {
      console.error('Checkout error:', err);
      setErrorMsg(
        err?.message ||
          (language === 'hi'
            ? 'चेकआउट प्रक्रिया विफल रही। कृपया पुनः प्रयास करें।'
            : 'Failed to process checkout. Please try again.')
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const handleUpiUtrSubmitted = async (utrNumber: string) => {
    const serverOrder = pendingOrder || (await syncCatalogAndCreateServerOrder());
    if (serverOrder.status === 'Availability Issue' || serverOrder.status === 'Cancelled') {
      throw new Error(
        language === 'hi'
          ? `ऑर्डर ${serverOrder.orderCode} की स्थिति "${translateOrderStatus(serverOrder.status, language)}" होने पर भुगतान नहीं किया जा सकता।`
          : `Order ${serverOrder.orderCode} cannot be paid while status is "${serverOrder.status}".`
      );
    }
    const res = await fetch('/api/payments/upi-manual', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId: serverOrder.id, utrNumber }),
    });
    const data = await res.json();
    if (!res.ok || !data?.order) {
      throw new Error(
        data?.error ||
          (language === 'hi' ? 'UTR संदर्भ दर्ज नहीं किया जा सका।' : 'Could not record UTR reference.')
      );
    }
    clearPendingSessionAndComplete(data.order, latestCatalogSnapshot);
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Top Header Navigation Bar */}
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={onBackToCart}
          className="flex items-center gap-1.5 text-xs font-bold text-[#8B5E34] hover:underline cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />{' '}
          {language === 'hi' ? 'झोला और उत्पाद सूची पर वापस जाएं' : 'Back to Bag & Products'}
        </button>

        <button
          type="button"
          onClick={onBackToCart}
          aria-label="Exit Checkout"
          className="p-2 text-[#8C7355] hover:text-[#3E2723] hover:bg-[#F5F1EE] rounded-xl transition-colors cursor-pointer flex items-center gap-1 text-xs font-semibold"
          title={language === 'hi' ? 'चेकआउट से बाहर निकलें' : 'Exit Checkout'}
        >
          <span>{language === 'hi' ? 'बाहर निकलें' : 'Exit'}</span>
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Availability Issue Banner + Alternatives + Modify / Cancel */}
      {availabilityIssueOrder && availabilityIssueOrder.status === 'Availability Issue' && (
        <div className="p-6 bg-amber-50/90 border-2 border-amber-300 rounded-3xl space-y-4 shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-amber-200 pb-3">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-5 h-5 text-amber-800 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-bold font-serif text-[#3E2723]">
                  {language === 'hi'
                    ? `स्टॉक उपलब्धता समस्या — ऑर्डर ${availabilityIssueOrder.orderCode}`
                    : `Availability Issue — Order ${availabilityIssueOrder.orderCode}`}
                </h3>
                <p className="text-xs text-amber-900 mt-0.5">
                  {language === 'hi'
                    ? 'कोई स्टॉक नहीं काटा गया और कोई भुगतान नहीं लिया गया है। नीचे उपलब्ध हस्तशिल्प विकल्प चुनें या इस ऑर्डर को रद्द करें।'
                    : 'No inventory was deducted and no payment was charged. Choose an available handcrafted alternative below or cancel this order.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleCancelAvailabilityIssueOrder}
              disabled={isProcessing}
              className="px-3.5 py-1.5 text-xs font-bold text-red-700 bg-white hover:bg-red-50 border border-red-200 rounded-xl cursor-pointer"
            >
              {language === 'hi' ? 'ऑर्डर रद्द करें' : 'Cancel Order'}
            </button>
          </div>

          <div className="space-y-3">
            {(availabilityIssueOrder.availabilityChecks || [])
              .filter((chk) => !chk.eligible)
              .map((chk) => (
                <div key={chk.productId} className="p-4 bg-white border border-amber-200 rounded-2xl space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <strong className="text-[#3E2723]">{chk.name}</strong>
                      <p className="text-[11px] text-red-700 font-medium mt-0.5">{chk.reason}</p>
                    </div>
                    <span className="text-[10px] font-bold bg-red-50 text-red-800 border border-red-200 px-2.5 py-0.5 rounded-full">
                      {language === 'hi'
                        ? `मांग: ${chk.requestedQty} · उपलब्ध: ${chk.availableQty}`
                        : `Requested: ${chk.requestedQty} · Available: ${chk.availableQty}`}
                    </span>
                  </div>

                  {chk.alternatives && chk.alternatives.length > 0 ? (
                    <div className="space-y-2 pt-2 border-t border-[#E6D5C3]">
                      <p className="text-[11px] font-bold text-[#8B5E34] uppercase tracking-wider">
                        {language === 'hi'
                          ? 'उपलब्ध हस्तशिल्प विकल्प (स्वयं चुनने के लिए क्लिक करें):'
                          : 'Available Handcrafted Alternatives (No silent swap — click to choose):'}
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {chk.alternatives.map((alt) => (
                          <div
                            key={alt.id}
                            className="p-2.5 bg-[#FAF9F7] border border-[#E6D5C3] rounded-xl flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="font-bold text-[#3E2723] truncate">{alt.name}</p>
                              <p className="text-[10px] text-[#8C7355]">
                                ₹{alt.price.toLocaleString('en-IN')} · {alt.artisanName} ·{' '}
                                {alt.availableQuantity ?? alt.quantity}{' '}
                                {language === 'hi' ? 'तैयार' : 'ready'}
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={isProcessing}
                              onClick={() => handleSwapUnavailableItem(chk.productId, alt.id)}
                              className="px-2.5 py-1.5 bg-[#8B5E34] hover:bg-[#734B26] text-white text-[11px] font-bold rounded-lg shrink-0 cursor-pointer"
                            >
                              {language === 'hi' ? 'शिल्प बदलें' : 'Swap Craft'}
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <p className="text-[11px] text-[#8C7355]">
                      {language === 'hi'
                        ? 'इस श्रेणी में फिलहाल कोई समान इन-स्टॉक विकल्प उपलब्ध नहीं है।'
                        : 'No matching in-stock alternatives are currently available in this category.'}
                    </p>
                  )}
                </div>
              ))}
          </div>
        </div>
      )}

      {/* Payment Recovery Banner if interrupted session exists */}
      {recoverableOrder && !availabilityIssueOrder && (
        <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900">
          <div className="flex items-center gap-2">
            <RefreshCw className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              <strong>
                {language === 'hi' ? 'अधूरा चेकआउट पुनर्प्राप्त:' : 'Recovered Checkout Session:'}
              </strong>{' '}
              {language === 'hi' ? 'ऑर्डर' : 'Order'}{' '}
              <strong>{recoverableOrder.orderCode || recoverableOrder.trackingId}</strong> (
              {translateOrderStatus(recoverableOrder.status, language)} ·{' '}
              {translatePaymentStatus(recoverableOrder.paymentStatus, language)}).{' '}
              {language === 'hi'
                ? 'डुप्लीकेट ऑर्डर से बचने के लिए इसी ऑर्डर का भुगतान पूरा करें।'
                : 'Complete payment below without creating a duplicate order.'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setRecoverableOrder(null)}
            className="text-[11px] font-bold underline cursor-pointer"
          >
            {language === 'hi' ? 'छुपाएं' : 'Dismiss'}
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Left 2 Columns: Shipping Details & Payment Selection */}
        <div className="lg:col-span-2 space-y-6">
          {/* Shipping Details Section */}
          <div className="p-6 bg-white border border-[#E6D5C3] rounded-3xl shadow-xs space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-[#E6D5C3]">
              <h2 className="text-lg font-bold font-serif text-[#3E2723] flex items-center gap-2">
                <MapPin className="w-5 h-5 text-[#8B5E34]" /> {t.deliveryAddress}
              </h2>
              <span className="text-xs text-[#8C7355]">
                {language === 'hi' ? 'चरण 1 का 2' : 'Step 1 of 2'}
              </span>
            </div>

            {errorMsg && (
              <div className="p-3 bg-red-50 text-red-800 border border-red-200 rounded-xl text-xs flex items-center gap-2 font-medium">
                <AlertCircle className="w-4 h-4 shrink-0" /> {errorMsg}
              </div>
            )}

            {infoBanner && (
              <div className="p-3 bg-amber-50 text-amber-900 border border-amber-200 rounded-xl text-xs flex items-center gap-2 font-medium">
                <AlertCircle className="w-4 h-4 shrink-0 text-amber-700" /> {infoBanner}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="font-bold text-[#3E2723] block mb-1">{t.fullName} *</label>
                <input
                  type="text"
                  value={shipping.fullName}
                  onChange={(e) => setShipping({ ...shipping, fullName: e.target.value })}
                  placeholder={language === 'hi' ? 'उदा. पूजा शर्मा' : 'e.g. Pooja Sharma'}
                  className="w-full p-2.5 bg-white border border-[#E6D5C3] rounded-xl focus:ring-1 focus:ring-[#8B5E34] text-[#3E2723]"
                />
              </div>

              <div>
                <label className="font-bold text-[#3E2723] block mb-1">{t.phoneNumber} *</label>
                <input
                  type="tel"
                  value={shipping.phone}
                  onChange={(e) => setShipping({ ...shipping, phone: e.target.value })}
                  placeholder="e.g. +91 98234 56789"
                  className="w-full p-2.5 bg-white border border-[#E6D5C3] rounded-xl focus:ring-1 focus:ring-[#8B5E34] text-[#3E2723]"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="font-bold text-[#3E2723] block mb-1">{t.addressLine1} *</label>
                <input
                  type="text"
                  value={shipping.addressLine1}
                  onChange={(e) => setShipping({ ...shipping, addressLine1: e.target.value })}
                  placeholder={
                    language === 'hi'
                      ? 'उदा. फ्लैट 402, लोटस रेजीडेंसी, 14वां मुख्य मार्ग'
                      : 'e.g. Flat 402, Lotus Residency, 14th Main Road'
                  }
                  className="w-full p-2.5 bg-white border border-[#E6D5C3] rounded-xl focus:ring-1 focus:ring-[#8B5E34] text-[#3E2723]"
                />
              </div>

              <div>
                <label className="font-bold text-[#3E2723] block mb-1">{t.addressLine2}</label>
                <input
                  type="text"
                  value={shipping.addressLine2 || ''}
                  onChange={(e) => setShipping({ ...shipping, addressLine2: e.target.value })}
                  placeholder={language === 'hi' ? 'उदा. इंदिरा नगर' : 'e.g. Indiranagar'}
                  className="w-full p-2.5 bg-white border border-[#E6D5C3] rounded-xl text-[#3E2723]"
                />
              </div>

              <div>
                <label className="font-bold text-[#3E2723] block mb-1">{t.landmark}</label>
                <input
                  type="text"
                  value={shipping.landmark || ''}
                  onChange={(e) => setShipping({ ...shipping, landmark: e.target.value })}
                  placeholder={language === 'hi' ? 'उदा. बीडीए कॉम्प्लेक्स के पास' : 'e.g. Near BDA Complex'}
                  className="w-full p-2.5 bg-white border border-[#E6D5C3] rounded-xl text-[#3E2723]"
                />
              </div>

              <div>
                <label className="font-bold text-[#3E2723] block mb-1">{t.city} *</label>
                <input
                  type="text"
                  value={shipping.city}
                  onChange={(e) => setShipping({ ...shipping, city: e.target.value })}
                  placeholder={language === 'hi' ? 'उदा. बेंगलुरु' : 'e.g. Bengaluru'}
                  className="w-full p-2.5 bg-white border border-[#E6D5C3] rounded-xl text-[#3E2723]"
                />
              </div>

              <div>
                <label className="font-bold text-[#3E2723] block mb-1">{t.state} *</label>
                <input
                  type="text"
                  value={shipping.state}
                  onChange={(e) => setShipping({ ...shipping, state: e.target.value })}
                  placeholder={language === 'hi' ? 'उदा. कर्नाटक' : 'e.g. Karnataka'}
                  className="w-full p-2.5 bg-white border border-[#E6D5C3] rounded-xl text-[#3E2723]"
                />
              </div>

              <div>
                <label className="font-bold text-[#3E2723] block mb-1">{t.pincode} *</label>
                <input
                  type="text"
                  value={shipping.pincode}
                  onChange={(e) => setShipping({ ...shipping, pincode: e.target.value })}
                  placeholder="e.g. 560038"
                  className="w-full p-2.5 bg-white border border-[#E6D5C3] rounded-xl font-mono text-[#3E2723]"
                />
              </div>

              <div>
                <label className="font-bold text-[#3E2723] block mb-1">{t.deliveryNotes}</label>
                <input
                  type="text"
                  value={shipping.deliveryNotes || ''}
                  onChange={(e) => setShipping({ ...shipping, deliveryNotes: e.target.value })}
                  placeholder={
                    language === 'hi'
                      ? 'उदा. घंटी बजाएं या सुरक्षा गार्ड के पास छोड़ दें'
                      : 'e.g. Ring bell or leave at reception'
                  }
                  className="w-full p-2.5 bg-white border border-[#E6D5C3] rounded-xl text-[#3E2723]"
                />
              </div>
            </div>
          </div>

          {/* Payment Method Selector */}
          <div className="p-6 bg-white border border-[#E6D5C3] rounded-3xl shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#E6D5C3]">
              <h2 className="text-lg font-bold font-serif text-[#3E2723] flex items-center gap-2">
                <QrCode className="w-5 h-5 text-[#8B5E34]" /> {t.paymentMethod}
              </h2>
              <span className="text-xs text-[#8B5E34] font-semibold bg-[#F5F1EE] border border-[#E6D5C3] px-2.5 py-0.5 rounded-full flex items-center gap-1">
                <Lock className="w-3 h-3" /> {language === 'hi' ? 'सत्यापित चेकआउट' : 'Server Verified Pricing'}
              </span>
            </div>

            <div className="space-y-3">
              {/* Option 1: Direct Artisan UPI QR (Manual Verification) */}
              <div
                role="button"
                tabIndex={0}
                onClick={() => setPaymentMethod('UPI_QR')}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setPaymentMethod('UPI_QR');
                  }
                }}
                className={`flex items-start gap-3 p-4 rounded-2xl border-2 cursor-pointer transition-all ${
                  paymentMethod === 'UPI_QR'
                    ? 'border-[#8B5E34] bg-[#FAF9F7] shadow-xs'
                    : 'border-[#E6D5C3] bg-white hover:bg-[#FAF9F7]'
                }`}
              >
                <input
                  type="radio"
                  name="payment"
                  checked={paymentMethod === 'UPI_QR'}
                  onChange={() => setPaymentMethod('UPI_QR')}
                  onClick={(e) => e.stopPropagation()}
                  className="mt-1 accent-[#8B5E34] cursor-pointer"
                />
                <div className="flex-1">
                  <div className="flex items-center justify-between flex-wrap gap-1">
                    <strong className="text-xs font-bold text-[#3E2723] flex items-center gap-1.5">
                      {t.payViaUpi}
                      <span className="text-[10px] bg-[#8B5E34] text-white px-2 py-0.2 rounded-md">
                        {language === 'hi' ? 'UTR सत्यापन' : 'Manual UTR Check'}
                      </span>
                    </strong>
                    <span className="text-[11px] font-bold text-[#8B5E34]">
                      GPay / PhonePe / Paytm
                    </span>
                  </div>
                  <p className="text-[11px] text-[#8C7355] mt-0.5">
                    {language === 'hi'
                      ? 'सीधे कारीगर की UPI ID पर भुगतान कर 12-अंकीय UTR दर्ज करें (स्थिति: सत्यापन लंबित)।'
                      : 'Scan & pay directly to artisan UPI ID and submit 12-digit UTR (recorded as Pending Verification).'}
                  </p>
                </div>
              </div>

              {/* Option 2: Razorpay Gateway */}
              <div
                role="button"
                tabIndex={0}
                onClick={() => setPaymentMethod('RAZORPAY')}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setPaymentMethod('RAZORPAY');
                  }
                }}
                className={`flex items-start gap-3 p-4 rounded-2xl border-2 cursor-pointer transition-all ${
                  paymentMethod === 'RAZORPAY'
                    ? 'border-[#8B5E34] bg-[#FAF9F7] shadow-xs'
                    : 'border-[#E6D5C3] bg-white hover:bg-[#FAF9F7]'
                }`}
              >
                <input
                  type="radio"
                  name="payment"
                  checked={paymentMethod === 'RAZORPAY'}
                  onChange={() => setPaymentMethod('RAZORPAY')}
                  onClick={(e) => e.stopPropagation()}
                  className="mt-1 accent-[#8B5E34] cursor-pointer"
                />
                <div className="flex-1">
                  <div className="flex items-center justify-between flex-wrap gap-1">
                    <strong className="text-xs font-bold text-[#3E2723] flex items-center gap-1.5">
                      <CreditCard className="w-3.5 h-3.5 text-[#8B5E34]" />
                      {language === 'hi' ? 'रेज़रपे गेटवे (UPI / कार्ड / नेटबैंकिंग)' : 'Razorpay Gateway (Cards / UPI / NetBanking)'}
                    </strong>
                    <span className="text-[10px] font-bold text-[#244238] bg-[#EAF2ED] border border-[#244238]/20 px-2 py-0.5 rounded-md">
                      {language === 'hi' ? 'HMAC सत्यापित' : 'HMAC Verified'}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#8C7355] mt-0.5">
                    {language === 'hi'
                      ? 'सर्वर द्वारा हस्ताक्षर सत्यापित भुगतान (RAZORPAY_KEY_ID आवश्यक)।'
                      : 'Gateway signature verified on server (requires server Razorpay keys configured).'}
                  </p>
                </div>
              </div>

              {/* Option 3: Cash on Delivery */}
              <div
                role="button"
                tabIndex={0}
                onClick={() => setPaymentMethod('COD')}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setPaymentMethod('COD');
                  }
                }}
                className={`flex items-start gap-3 p-4 rounded-2xl border-2 cursor-pointer transition-all ${
                  paymentMethod === 'COD'
                    ? 'border-[#8B5E34] bg-[#FAF9F7] shadow-xs'
                    : 'border-[#E6D5C3] bg-white hover:bg-[#FAF9F7]'
                }`}
              >
                <input
                  type="radio"
                  name="payment"
                  checked={paymentMethod === 'COD'}
                  onChange={() => setPaymentMethod('COD')}
                  onClick={(e) => e.stopPropagation()}
                  className="mt-1 accent-[#8B5E34] cursor-pointer"
                />
                <div className="flex-1">
                  <strong className="text-xs font-bold text-[#3E2723]">{t.payViaCod}</strong>
                  <p className="text-[11px] text-[#8C7355] mt-0.5">
                    {language === 'hi'
                      ? 'जब कूरियर आपके दरवाजे पर पार्सल पहुंचाए तब नकद भुगतान करें।'
                      : 'Pay in cash when courier delivers the package to your doorstep.'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right 1 Column: Order Summary & Place Button */}
        <div className="space-y-6">
          <div className="p-6 bg-white border border-[#E6D5C3] rounded-3xl shadow-xs space-y-5 sticky top-24">
            <h3 className="text-base font-bold font-serif text-[#3E2723] pb-3 border-b border-[#E6D5C3]">
              {language === 'hi'
                ? `ऑर्डर सारांश (${(pendingOrder?.items?.length || validItems.length)} वस्तुएं)`
                : `Order Summary (${pendingOrder?.items?.length || validItems.length} items)`}
            </h3>

            <div className="max-h-60 overflow-y-auto space-y-3 divide-y divide-[#E6D5C3] pr-1">
              {pendingOrder?.items?.length
                ? pendingOrder.items.map((item, idx) => {
                    const matchedProduct =
                      products.find((p) => p.id === item.productId) ||
                      validItems.find((vi) => vi.product.id === item.productId)?.product;
                    return (
                      <div key={item.productId || idx} className="flex items-center gap-3 pt-3 first:pt-0">
                        <div className="w-10 h-10 rounded-xl bg-[#F5F1EE] border border-[#E6D5C3] flex items-center justify-center shrink-0">
                          {matchedProduct?.imageEnhanced ? (
                            <img
                              src={matchedProduct.imageEnhanced}
                              alt={item.name || 'Product'}
                              className="w-full h-full object-cover rounded-xl"
                            />
                          ) : matchedProduct?.imageOriginal ? (
                            <img
                              src={matchedProduct.imageOriginal}
                              alt={item.name || 'Product'}
                              className="w-full h-full object-cover rounded-xl"
                            />
                          ) : (
                            <span>{matchedProduct?.emoji || item.emoji || '🪷'}</span>
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-bold text-[#3E2723] truncate">
                            {item.name || (language === 'hi' ? 'हस्तनिर्मित शिल्प' : 'Handmade Craft')}
                          </p>
                          <p className="text-[10px] text-[#8C7355]">
                            {item.productCode ? `${item.productCode} · ` : ''}
                            {language === 'hi' ? 'कारीगर' : 'By'}{' '}
                            {item.artisanName || (language === 'hi' ? 'कारीगर' : 'Artisan')}
                          </p>
                          <p className="text-xs font-semibold font-serif text-[#8B5E34]">
                            ₹{(Number(item.price) || 0).toLocaleString('en-IN')} × {item.qty || 1}
                          </p>
                        </div>
                      </div>
                    );
                  })
                : validItems.map((item, idx) => (
                    <div key={item.product?.id || idx} className="flex items-center gap-3 pt-3 first:pt-0">
                      <div className="w-10 h-10 rounded-xl bg-[#F5F1EE] border border-[#E6D5C3] flex items-center justify-center shrink-0">
                        {item.product?.imageEnhanced ? (
                          <img
                            src={item.product.imageEnhanced}
                            alt={item.product.name || 'Product'}
                            className="w-full h-full object-cover rounded-xl"
                          />
                        ) : item.product?.imageOriginal ? (
                          <img
                            src={item.product.imageOriginal}
                            alt={item.product.name || 'Product'}
                            className="w-full h-full object-cover rounded-xl"
                          />
                        ) : (
                          <span>{item.product?.emoji || '🪷'}</span>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-bold text-[#3E2723] truncate">
                          {item.product?.name || (language === 'hi' ? 'हस्तनिर्मित शिल्प' : 'Handmade Craft')}
                        </p>
                        <p className="text-[10px] text-[#8C7355]">
                          {item.product?.productCode ? `${item.product.productCode} · ` : ''}
                          {language === 'hi' ? 'कारीगर' : 'By'}{' '}
                          {item.product?.artisanName || (language === 'hi' ? 'कारीगर' : 'Artisan')}
                        </p>
                        <p className="text-xs font-semibold font-serif text-[#8B5E34]">
                          ₹{(Number(item.product?.price) || 0).toLocaleString('en-IN')} × {item.quantity || 1}
                        </p>
                      </div>
                    </div>
                  ))}
            </div>

            <div className="space-y-2 pt-3 border-t border-[#E6D5C3] text-xs text-[#8C7355]">
              <div className="flex justify-between">
                <span>{t.subtotal}</span>
                <span>₹{subtotal.toLocaleString('en-IN')}</span>
              </div>
              <div className="flex justify-between">
                <span>{t.shippingCharge}</span>
                <span className="text-[#8B5E34] font-semibold">
                  {shippingFee === 0 ? t.freeShipping : `₹${shippingFee}`}
                </span>
              </div>
              <div className="flex justify-between text-sm font-bold text-[#3E2723] pt-2 border-t border-[#E6D5C3]">
                <span>{t.totalPayable}</span>
                <span className="font-serif text-lg text-[#8B5E34]">
                  ₹{totalAmount.toLocaleString('en-IN')}
                </span>
              </div>
            </div>

            {/* Automated Availability & Acceptance Preview */}
            {pendingOrder && pendingOrder.status !== 'Availability Issue' && (
              <div className="p-3 bg-[#FAF6F0] border border-[#E6D5C3] rounded-2xl text-[11px] space-y-1">
                <div className="flex items-center justify-between font-bold text-[#3E2723]">
                  <span>{pendingOrder.orderCode}</span>
                  <span className="text-[#8B5E34]">{translateOrderStatus(pendingOrder.status, language)}</span>
                </div>
                {pendingOrder.expectedPrepText && (
                  <p className="text-[#6D5843]">
                    {language === 'hi' ? 'तैयारी समय:' : 'Prep Time:'}{' '}
                    <strong>{pendingOrder.expectedPrepText}</strong> ·{' '}
                    {language === 'hi' ? 'अनुमानित डिलीवरी:' : 'Est. Delivery:'}{' '}
                    <strong>{pendingOrder.estimatedDelivery}</strong>
                  </p>
                )}
                {pendingOrder.aiAvailabilityNote && (
                  <p className="text-[10px] text-[#8C7355] italic">{pendingOrder.aiAvailabilityNote}</p>
                )}
              </div>
            )}

            <button
              type="button"
              disabled={isProcessing || Boolean(availabilityIssueOrder)}
              onClick={handleInitiatePayment}
              className="w-full py-3.5 px-4 text-xs font-bold text-white bg-[#8B5E34] hover:bg-[#734B26] disabled:opacity-60 rounded-2xl shadow-md hover:scale-[1.01] active:scale-98 transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              {isProcessing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{language === 'hi' ? 'प्रक्रिया जारी है...' : 'Verifying Availability...'}</span>
                </>
              ) : paymentMethod === 'UPI_QR' ? (
                <>
                  <QrCode className="w-4 h-4" />{' '}
                  {language === 'hi'
                    ? `स्कैन करें और UPI से ₹${totalAmount.toLocaleString('en-IN')} भुगतान करें`
                    : `Scan & Pay ₹${totalAmount.toLocaleString('en-IN')} via UPI`}
                </>
              ) : paymentMethod === 'RAZORPAY' ? (
                <>
                  <CreditCard className="w-4 h-4" />{' '}
                  {language === 'hi'
                    ? `रेज़रपे से ₹${totalAmount.toLocaleString('en-IN')} भुगतान करें`
                    : `Pay ₹${totalAmount.toLocaleString('en-IN')} via Razorpay`}
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" /> {t.confirmAndPlaceOrder}
                </>
              )}
            </button>

            <div className="p-3 bg-[#FAF9F7] rounded-2xl border border-[#E6D5C3] text-[11px] text-[#8C7355] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#8B5E34] shrink-0" />
              <span>
                {language === 'hi'
                  ? 'अद्वितीय KK-2026 ऑर्डर ID, स्वचालित स्टॉक जांच और त्वरित कारीगर असाइनमेंट।'
                  : 'Atomic stock check, unique KK-2026 Order ID generation, and instant artisan verification.'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* UPI Payment Modal with QR Code */}
      <UpiPaymentModal
        isOpen={isUpiModalOpen}
        onClose={() => setIsUpiModalOpen(false)}
        amount={totalAmount}
        payeeUpiId={payeeUpi}
        payeeName={firstArtisanName}
        orderId={pendingOrder?.id}
        orderCode={pendingOrder?.orderCode}
        onPaymentSuccess={handleUpiUtrSubmitted}
      />
    </div>
  );
};
