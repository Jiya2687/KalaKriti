import React, { useState, useEffect } from 'react';
import { Product, Order, AuthSession, ShippingDetails } from '../types';
import { useLanguage } from '../context/LanguageContext';
import { translateOrderStatus, translateCourierPartner } from '../data/translations';
import {
  Building2,
  Package,
  Send,
  Check,
  ShieldCheck,
  Sparkles,
  Truck,
  MapPin,
  Clock,
  AlertCircle,
  Loader2,
  ChevronRight,
  XCircle,
} from 'lucide-react';

interface B2BViewProps {
  products: Product[];
  onOpenProduct: (p: Product) => void;
  authSession?: AuthSession | null;
  orders?: Order[];
  savedShippingDetails?: ShippingDetails;
  onPlaceB2BOrder?: (order: Order, catalogSnapshot?: any[]) => void;
  onTrackOrders?: () => void;
}

export const B2BView: React.FC<B2BViewProps> = ({
  products,
  onOpenProduct,
  authSession,
  orders = [],
  savedShippingDetails,
  onPlaceB2BOrder,
  onTrackOrders,
}) => {
  const { language, t } = useLanguage();
  const isHi = language === 'hi';

  const publishedProducts = products.filter((p) => p.status === 'published');
  const selectableProducts = publishedProducts.length > 0 ? publishedProducts : products;

  const [selectedProduct, setSelectedProduct] = useState<string>(selectableProducts[0]?.id || '');
  const [buyerName, setBuyerName] = useState(authSession?.userName || savedShippingDetails?.fullName || '');
  const [companyName, setCompanyName] = useState('');
  const [email, setEmail] = useState(authSession?.userEmail || savedShippingDetails?.email || '');
  const [phone, setPhone] = useState(authSession?.userPhone || savedShippingDetails?.phone || '');
  const [addressLine1, setAddressLine1] = useState(savedShippingDetails?.addressLine1 || '');
  const [city, setCity] = useState(savedShippingDetails?.city || '');
  const [stateName, setStateName] = useState(savedShippingDetails?.state || '');
  const [pincode, setPincode] = useState(savedShippingDetails?.pincode || '');
  const [quantity, setQuantity] = useState(25);
  const [requirementNote, setRequirementNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [placedOrder, setPlacedOrder] = useState<Order | null>(null);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!selectedProduct && selectableProducts[0]?.id) {
      setSelectedProduct(selectableProducts[0].id);
    } else if (selectedProduct && !selectableProducts.some((p) => p.id === selectedProduct)) {
      setSelectedProduct(selectableProducts[0]?.id || '');
    }
  }, [selectableProducts, selectedProduct]);

  const activeProduct = selectableProducts.find((p) => p.id === selectedProduct) || selectableProducts[0];
  const estimatedSubtotal = activeProduct ? (Number(activeProduct.price) || 0) * Math.max(1, quantity) : 0;

  const myB2BOrders = orders.filter(
    (o) =>
      Boolean(o.isB2B) &&
      (!authSession?.userId || o.customerId === authSession.userId || o.buyerId === authSession.userId)
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProduct) {
      setFormError(isHi ? 'कोई हस्तशिल्प उत्पाद उपलब्ध नहीं है।' : 'No craft product is currently available to order.');
      return;
    }
    if (!buyerName.trim() || !companyName.trim() || !phone.trim()) {
      setFormError(isHi ? 'कृपया नाम, कंपनी और फोन नंबर भरें।' : 'Please fill in Name, Company and Phone number.');
      return;
    }
    if (!addressLine1.trim() || !city.trim() || !pincode.trim()) {
      setFormError(
        isHi ? 'कृपया डिलीवरी पता, शहर और पिन कोड भरें।' : 'Please fill in Delivery Address, City and PIN Code.'
      );
      return;
    }
    if (quantity < 1) {
      setFormError(isHi ? 'मात्रा कम से कम 1 होनी चाहिए।' : 'Quantity must be at least 1.');
      return;
    }

    setFormError('');
    setIsSubmitting(true);

    const idempotencyKey = `b2b_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    try {
      const res = await fetch('/api/orders/b2b', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idempotencyKey,
          customerId: authSession?.userId || 'cust_b2b',
          productId: activeProduct.id,
          quantity,
          buyerName: buyerName.trim(),
          companyName: companyName.trim(),
          phone: phone.trim(),
          email: email.trim(),
          requirementNote: requirementNote.trim(),
          shippingDetails: {
            fullName: `${buyerName.trim()} (${companyName.trim()})`,
            phone: phone.trim(),
            email: email.trim(),
            addressLine1: addressLine1.trim(),
            city: city.trim(),
            state: stateName.trim() || 'India',
            pincode: pincode.trim(),
          },
          productFallback: activeProduct,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data?.order) {
        throw new Error(data?.error || 'Could not place B2B order.');
      }

      setPlacedOrder(data.order);
      onPlaceB2BOrder?.(data.order, data.catalogSnapshot);
      setRequirementNote('');
    } catch (err: any) {
      setFormError(
        err?.message ||
          (isHi ? 'B2B ऑर्डर दर्ज करने में त्रुटि हुई। कृपया पुनः प्रयास करें।' : 'Failed to place B2B order. Please try again.')
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-8">
      {/* B2B Hero Header */}
      <div className="p-8 sm:p-10 bg-[#3E2723] text-white rounded-3xl shadow-xl space-y-4 border border-[#8B5E34]/30">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 text-xs font-semibold text-[#E6D5C3] border border-white/10">
          <Building2 className="w-3.5 h-3.5 text-[#E6D5C3]" /> {t.b2bTitle}
        </span>
        <h1 className="text-3xl sm:text-4xl font-bold font-serif text-white">
          {t.b2bSubtitle}
        </h1>
        <p className="text-xs sm:text-sm text-[#E6D5C3] max-w-2xl leading-relaxed">
          {t.b2bTagline}
        </p>
      </div>

      {/* Bulk Order Form & Catalog Highlights */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Left 2 Columns: Bulk Wholesale Order Form */}
        <div className="lg:col-span-2 p-6 sm:p-8 bg-white border border-[#E6D5C3] rounded-3xl shadow-xs space-y-6">
          <div>
            <h2 className="text-lg font-bold font-serif text-[#3E2723]">
              {isHi ? 'B2B थोक ऑर्डर दर्ज करें' : 'Place B2B Wholesale Order'}
            </h2>
            <p className="text-xs text-[#8C7355]">
              {isHi
                ? 'आपका ऑर्डर सीधे कारीगर की प्रोफ़ाइल में स्वीकार या अस्वीकार करने हेतु भेजा जाएगा। स्वीकृति के बाद सामान्य डिलीवरी व डिस्पैच प्रक्रिया शुरू होगी।'
                : 'Once placed, your order goes straight to the artisan profile to accept or reject, followed by the standard dispatch and delivery tracking flow.'}
            </p>
          </div>

          {placedOrder ? (
            <div className="p-6 sm:p-8 bg-[#F5F1EE] border border-[#E6D5C3] rounded-2xl text-center space-y-4">
              <div className="w-12 h-12 rounded-full bg-[#8B5E34] text-white flex items-center justify-center mx-auto">
                <Check className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#8B5E34]">
                  {isHi ? 'ऑर्डर ID:' : 'Order ID:'} {placedOrder.orderCode || placedOrder.trackingId}
                </span>
                <h3 className="text-lg font-bold font-serif text-[#3E2723]">
                  {isHi ? 'B2B ऑर्डर कारीगर को भेज दिया गया है!' : 'B2B Order Sent to Artisan for Approval!'}
                </h3>
                <p className="text-xs text-[#6D5843] max-w-md mx-auto">
                  {isHi
                    ? `${placedOrder.b2bCompanyName || companyName} का ${placedOrder.items[0]?.qty || quantity} इकाइयों का ऑर्डर कारीगर प्रोफ़ाइल में स्वीकार/अस्वीकार निर्णय के लिए दिखाई दे रहा है।`
                    : `Your wholesale order for ${placedOrder.items[0]?.qty || quantity} units from ${placedOrder.b2bCompanyName || companyName} is now in the artisan's profile awaiting their accept/reject decision.`}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                {onTrackOrders && (
                  <button
                    type="button"
                    onClick={onTrackOrders}
                    className="px-5 py-2.5 text-xs font-bold text-white bg-[#8B5E34] hover:bg-[#734B26] rounded-xl shadow-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <Truck className="w-4 h-4" />
                    <span>{isHi ? 'लाइव डिलीवरी ट्रैकिंग देखें' : 'Track Order & Delivery'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPlacedOrder(null)}
                  className="px-5 py-2.5 text-xs font-bold text-[#3E2723] bg-white hover:bg-[#FAF9F7] border border-[#E6D5C3] rounded-xl cursor-pointer"
                >
                  {isHi ? 'नया B2B ऑर्डर करें' : 'Place Another B2B Order'}
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
              {formError && (
                <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="font-bold text-[#8B5E34] block mb-1">{t.b2bBuyerName} *</label>
                  <input
                    type="text"
                    value={buyerName}
                    onChange={(e) => setBuyerName(e.target.value)}
                    placeholder={isHi ? 'उदा. विक्रम सिंघानिया' : 'e.g. Vikram Singhania'}
                    className="w-full p-2.5 bg-white border border-[#E6D5C3] rounded-xl text-[#3E2723]"
                    required
                  />
                </div>

                <div>
                  <label className="font-bold text-[#8B5E34] block mb-1">{t.b2bCompanyName} *</label>
                  <input
                    type="text"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder={isHi ? 'उदा. ताज हेरिटेज होटल्स / फैबइंडिया' : 'e.g. Taj Heritage Living / FabIndia'}
                    className="w-full p-2.5 bg-white border border-[#E6D5C3] rounded-xl text-[#3E2723]"
                    required
                  />
                </div>

                <div>
                  <label className="font-bold text-[#8B5E34] block mb-1">
                    {isHi ? 'मोबाइल नंबर *' : 'Phone Number *'}
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98111 22233"
                    className="w-full p-2.5 bg-white border border-[#E6D5C3] rounded-xl text-[#3E2723]"
                    required
                  />
                </div>

                <div>
                  <label className="font-bold text-[#8B5E34] block mb-1">
                    {isHi ? 'व्यावसायिक ईमेल' : 'Work Email'}
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="sourcing@company.com"
                    className="w-full p-2.5 bg-white border border-[#E6D5C3] rounded-xl text-[#3E2723]"
                  />
                </div>

                <div>
                  <label className="font-bold text-[#8B5E34] block mb-1">
                    {isHi ? 'चयनित हस्तशिल्प उत्पाद *' : 'Selected Craft Product *'}
                  </label>
                  <select
                    value={selectedProduct}
                    onChange={(e) => setSelectedProduct(e.target.value)}
                    className="w-full p-2.5 bg-white border border-[#E6D5C3] rounded-xl text-[#3E2723]"
                  >
                    {selectableProducts.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} — ₹{(Number(p.price) || 0).toLocaleString('en-IN')} ({isHi ? 'कारीगर' : 'By'}: {p.artisanName})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="font-bold text-[#8B5E34] block mb-1">{t.b2bQuantityReq} *</label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={quantity}
                    onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full p-2.5 bg-white border border-[#E6D5C3] rounded-xl font-bold font-mono text-[#3E2723]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="font-bold text-[#8B5E34] block mb-1">
                    {isHi ? 'डिलीवरी / गोदाम पता *' : 'Delivery / Warehouse Address *'}
                  </label>
                  <input
                    type="text"
                    value={addressLine1}
                    onChange={(e) => setAddressLine1(e.target.value)}
                    placeholder={isHi ? 'भवन, सड़क, क्षेत्र / गोदाम पता' : 'Building, Street, Area / Warehouse Address'}
                    className="w-full p-2.5 bg-white border border-[#E6D5C3] rounded-xl text-[#3E2723]"
                    required
                  />
                </div>

                <div className="grid grid-cols-3 gap-2 sm:col-span-2">
                  <div>
                    <label className="font-bold text-[#8B5E34] block mb-1">{isHi ? 'शहर *' : 'City *'}</label>
                    <input
                      type="text"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder={isHi ? 'शहर' : 'City'}
                      className="w-full p-2.5 bg-white border border-[#E6D5C3] rounded-xl text-[#3E2723]"
                      required
                    />
                  </div>
                  <div>
                    <label className="font-bold text-[#8B5E34] block mb-1">{isHi ? 'राज्य' : 'State'}</label>
                    <input
                      type="text"
                      value={stateName}
                      onChange={(e) => setStateName(e.target.value)}
                      placeholder={isHi ? 'राज्य' : 'State'}
                      className="w-full p-2.5 bg-white border border-[#E6D5C3] rounded-xl text-[#3E2723]"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-[#8B5E34] block mb-1">{isHi ? 'पिन कोड *' : 'PIN Code *'}</label>
                    <input
                      type="text"
                      value={pincode}
                      onChange={(e) => setPincode(e.target.value)}
                      placeholder="400001"
                      className="w-full p-2.5 bg-white border border-[#E6D5C3] rounded-xl text-[#3E2723]"
                      required
                    />
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label className="font-bold text-[#8B5E34] block mb-1">
                    {isHi ? 'कस्टमाइज़ेशन / पैकेजिंग आवश्यकताएँ' : 'Customization / Packaging Requirements'}
                  </label>
                  <textarea
                    value={requirementNote}
                    onChange={(e) => setRequirementNote(e.target.value)}
                    placeholder={
                      isHi
                        ? 'उदा. अनुकूलित कॉर्पोरेट उपहार पैकेजिंग, पीतल के लोगो और विशेष हस्तनिर्मित ग्रीटिंग कार्ड...'
                        : 'e.g. Need customized corporate gift packaging with embossed brass logos and gift cards...'
                    }
                    rows={3}
                    className="w-full p-2.5 bg-white border border-[#E6D5C3] rounded-xl text-[#3E2723]"
                  />
                </div>
              </div>

              {activeProduct && (
                <div className="p-3.5 bg-[#FAF9F7] border border-[#E6D5C3] rounded-2xl flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => onOpenProduct(activeProduct)}
                      className="w-10 h-10 rounded-xl bg-white border border-[#E6D5C3] overflow-hidden flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      {activeProduct.imageEnhanced ? (
                        <img src={activeProduct.imageEnhanced} alt={activeProduct.name} className="w-full h-full object-cover" />
                      ) : (
                        <span className="text-xl">{activeProduct.emoji}</span>
                      )}
                    </button>
                    <div>
                      <p className="font-bold text-[#3E2723]">{activeProduct.name}</p>
                      <p className="text-[11px] text-[#8C7355]">
                        ₹{(Number(activeProduct.price) || 0).toLocaleString('en-IN')} × {quantity}{' '}
                        {isHi ? 'इकाइयाँ · कारीगर:' : 'units · Artisan:'} {activeProduct.artisanName}
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] uppercase font-bold text-[#8C7355] block">
                      {isHi ? 'अनुमानित ऑर्डर मूल्य' : 'Estimated Order Total'}
                    </span>
                    <span className="text-base font-bold font-serif text-[#8B5E34]">
                      ₹{estimatedSubtotal.toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>
              )}

              <div className="pt-2 flex items-center justify-end">
                <button
                  type="submit"
                  disabled={isSubmitting || selectableProducts.length === 0}
                  className="px-6 py-3 text-xs font-bold text-white bg-[#8B5E34] hover:bg-[#734B26] disabled:opacity-60 rounded-xl shadow-xs flex items-center gap-2 cursor-pointer"
                >
                  {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  <span>{isHi ? 'B2B ऑर्डर दर्ज करें (कारीगर को भेजें)' : 'Place B2B Order (Send to Artisan)'}</span>
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Right 1 Column: Bulk Sourcing Highlights */}
        <div className="space-y-4">
          <div className="p-6 bg-[#FAF9F7] border border-[#E6D5C3] rounded-3xl space-y-4 text-xs">
            <h3 className="text-sm font-bold text-[#3E2723] uppercase tracking-wider">
              {isHi ? 'कलाकृति B2B के लाभ' : 'Why Partner with KalaKriti B2B?'}
            </h3>

            <div className="space-y-3 text-[#6D5843]">
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[#8B5E34] shrink-0 mt-0.5" />
                <div>
                  <strong className="text-[#3E2723] block">
                    {isHi ? 'प्रत्यक्ष क्लस्टर मूल्य' : 'Direct Cluster Pricing'}
                  </strong>
                  <span>
                    {isHi
                      ? 'पारंपरिक बिचौलियों की तुलना में 40-60% की बचत, और कारीगरों को उचित पारिश्रमिक।'
                      : 'Save 40–60% vs traditional middlemen while paying artisans fair trade wages.'}
                  </span>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <Package className="w-4 h-4 text-[#8B5E34] shrink-0 mt-0.5" />
                <div>
                  <strong className="text-[#3E2723] block">
                    {isHi ? 'कस्टम ब्रांडिंग व पैकेजिंग' : 'Custom Branding & MOQs'}
                  </strong>
                  <span>
                    {isHi
                      ? 'कस्टम रंग, बुनाई पैटर्न, कॉर्पोरेट लोगो और पर्यावरण-अनुकूल हस्तनिर्मित पैकेजिंग।'
                      : 'Custom sizes, dyes, corporate logos, and sustainable handmade packaging.'}
                  </span>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <Sparkles className="w-4 h-4 text-[#8B5E34] shrink-0 mt-0.5" />
                <div>
                  <strong className="text-[#3E2723] block">
                    {isHi ? 'सत्यापित प्रामाणिकता' : 'Verified Authenticity'}
                  </strong>
                  <span>
                    {isHi
                      ? 'प्रत्येक ऑर्डर के साथ हस्तनिर्मित प्रामाणिकता प्रमाणपत्र और कारीगर की कहानी।'
                      : 'Each order comes with certificates of handmade authenticity and artisan bios.'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* B2B Buyer's Placed Orders & Live Status Section */}
      <div className="p-6 sm:p-8 bg-white border border-[#E6D5C3] rounded-3xl shadow-xs space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E6D5C3] pb-4">
          <div>
            <h2 className="text-lg font-bold font-serif text-[#3E2723]">
              {isHi ? `मेरे B2B थोक ऑर्डर (${myB2BOrders.length})` : `My B2B Wholesale Orders (${myB2BOrders.length})`}
            </h2>
            <p className="text-xs text-[#8C7355]">
              {isHi
                ? 'कारीगर की स्वीकृति/अस्वीकृति, तैयारी, डिस्पैच और डिलीवरी ट्रैकिंग यहाँ देखें।'
                : 'Track artisan acceptance or rejection, preparation, courier dispatch, and live delivery progress.'}
            </p>
          </div>
          {onTrackOrders && myB2BOrders.length > 0 && (
            <button
              type="button"
              onClick={onTrackOrders}
              className="px-4 py-2 text-xs font-bold text-[#8B5E34] bg-[#FAF9F7] hover:bg-[#F5F1EE] border border-[#E6D5C3] rounded-xl flex items-center gap-1.5 cursor-pointer"
            >
              <Truck className="w-3.5 h-3.5" />
              <span>{isHi ? 'सभी ऑर्डर ट्रैकिंग खोलें' : 'Open Full Order Tracking'}</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {myB2BOrders.length === 0 ? (
          <div className="p-8 text-center bg-[#FAF9F7] border border-[#E6D5C3] rounded-2xl text-xs text-[#8C7355]">
            {isHi
              ? 'अभी तक कोई B2B थोक ऑर्डर नहीं दिया गया है। ऊपर दिए गए फ़ॉर्म से अपना पहला थोक ऑर्डर दें।'
              : 'No B2B wholesale orders placed yet. Submit the bulk order form above to send your first order to an artisan.'}
          </div>
        ) : (
          <div className="space-y-4">
            {myB2BOrders.map((order) => (
              <div
                key={order.id}
                className="p-5 bg-[#FAF9F7] border border-[#E6D5C3] rounded-2xl space-y-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-sm text-[#3E2723]">
                      {order.orderCode || `#${order.trackingId}`}
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#3E2723] text-[#E6D5C3]">
                      🏢 B2B
                    </span>
                    <span
                      className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                        order.status === 'Rejected by Artisan' || order.status === 'Cancelled'
                          ? 'bg-red-100 text-red-800 border border-red-200'
                          : order.status === 'Artisan Confirmation Required'
                          ? 'bg-amber-100 text-amber-800 border border-amber-200'
                          : order.status === 'Confirmed' || order.status === 'Production Confirmed' || order.status === 'Delivered'
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                          : 'bg-white text-[#8B5E34] border border-[#E6D5C3]'
                      }`}
                    >
                      {translateOrderStatus(order.status, language)}
                    </span>
                  </div>
                  <span className="text-sm font-bold font-serif text-[#8B5E34]">
                    ₹{(Number(order.totalAmount) || 0).toLocaleString('en-IN')}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[#6D5843]">
                  <div>
                    <p className="font-semibold text-[#3E2723]">
                      {order.items[0]?.name} × {order.items[0]?.qty} {isHi ? 'इकाइयाँ' : 'units'}
                    </p>
                    <p className="text-[11px]">
                      {isHi ? 'कारीगर:' : 'Artisan:'} {order.items[0]?.artisanName} ·{' '}
                      {isHi ? 'कंपनी:' : 'Company:'} {order.b2bCompanyName || order.shippingDetails?.fullName}
                    </p>
                  </div>
                  <div className="sm:text-right text-[11px]">
                    <p className="flex items-center sm:justify-end gap-1 text-[#3E2723]">
                      <MapPin className="w-3 h-3 text-[#8B5E34]" />
                      {order.shippingDetails?.city}, {order.shippingDetails?.pincode}
                    </p>
                    <p className="flex items-center sm:justify-end gap-1">
                      <Clock className="w-3 h-3 text-[#8B5E34]" />
                      {translateCourierPartner(order.courierPartner, language)} ({order.trackingId})
                    </p>
                  </div>
                </div>

                {order.status === 'Rejected by Artisan' && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-900 flex items-center gap-2">
                    <XCircle className="w-4 h-4 text-red-700 shrink-0" />
                    <span>
                      <strong>{isHi ? 'कारीगर द्वारा अस्वीकृत:' : 'Rejected by Artisan:'}</strong>{' '}
                      {order.artisanRejectionReason || (isHi ? 'कारीगर ने यह ऑर्डर अस्वीकार कर दिया।' : 'Artisan declined this bulk order.')}
                    </span>
                  </div>
                )}

                {order.status === 'Artisan Confirmation Required' && (
                  <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 text-[11px]">
                    {isHi
                      ? '⏳ यह B2B ऑर्डर कारीगर की प्रोफ़ाइल में भेज दिया गया है। स्वीकार या अस्वीकार निर्णय की प्रतीक्षा है।'
                      : '⏳ This B2B order is shown in the artisan profile awaiting their accept or reject decision.'}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
