import React, { useState } from 'react';
import { ArtisanProfile, Product, Order, OrderStatus, CustomizationRequest, ProductReview } from '../types';
import { ProductCard } from './ProductCard';
import { ArtisanOrderManagement } from './ArtisanOrderManagement';
import { ArtisanProfileView } from './ArtisanProfileView';
import { AddProductWizard } from './AddProductWizard';
import { ProductReadyIn30Seconds } from './ProductReadyIn30Seconds';
import { ArtisanCustomizationManagement } from './ArtisanCustomizationManagement';
import { Package, Plus, User, Sparkles, Truck, Zap, Building2, CheckCircle2, XCircle } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

interface ArtisanDashboardViewProps {
  profile:
   ArtisanProfile;
  onUpdateProfile: (p: ArtisanProfile) => void;
  products: Product[];
  orders: Order[];
  reviews?: ProductReview[];
  onProductPublished: (product: Product) => void;
  onDeleteProduct?: (productId: string) => void;
  onUpdateOrderStatus: (orderId: string, newStatus: OrderStatus, courierPartner?: string, note?: string, trackingId?: string) => void;
  onSelectProduct: (product: Product) => void;
  onOpenAskAi: () => void;
  customizations?: CustomizationRequest[];
  onRefreshCustomizations?: () => Promise<void>;
  onUpdateCustomizationStatus?: (
    id: string,
    status: 'Accepted' | 'Declined' | 'Changes Requested',
    details?: { artisanResponse?: string; estimatedDays?: number; estimatedPrice?: number; agreedPrice?: number }
  ) => void;
}

export const ArtisanDashboardView: React.FC<ArtisanDashboardViewProps> = ({
  profile,
  onUpdateProfile,
  products,
  orders,
  reviews = [],
  onProductPublished,
  onDeleteProduct,
  onUpdateOrderStatus,
  onSelectProduct,
  onOpenAskAi,
  customizations = [],
  onRefreshCustomizations,
  onUpdateCustomizationStatus,
}) => {
  const { language } = useLanguage();
  const isHi = language === 'hi';

  const [activeTab, setActiveTab] = useState<'products' | 'orders' | 'profile' | 'wizard' | 'ready30s' | 'customizations'>('orders');
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);

  // Artisan specific metrics (strictly attributed to this artisan's items, excluding cancelled/failed)
  const myProducts = products.filter((p) => p.artisanId === profile.id || p.artisanName === profile.name);
  const myProductIdSet = new Set(myProducts.map((p) => p.id));
  const myOrders = orders.filter((o) =>
    (o.items || []).some(
      (i) =>
        i.artisanId === profile.id ||
        i.artisanName === profile.name ||
        myProductIdSet.has(i.productId)
    )
  );
  const myCustomizations = customizations.filter(
    (c) => c.artisanId === profile.id || c.artisanName === profile.name
  );
  const pendingCustomizationsCount = myCustomizations.filter((c) => c.status === 'Pending').length;
  const pendingB2BOrders = myOrders.filter(
    (o) => o.isB2B && o.status === 'Artisan Confirmation Required'
  );
  const totalRevenue = myOrders
    .filter(
      (o) =>
        o.status !== 'Cancelled' &&
        o.status !== 'Rejected by Artisan' &&
        o.paymentStatus !== 'Failed' &&
        o.paymentStatus !== 'Refunded'
    )
    .reduce((sum, o) => {
      const artisanLineTotal = (o.items || [])
        .filter((i) => i.artisanId === profile.id || i.artisanName === profile.name || myProductIdSet.has(i.productId))
        .reduce((s, i) => s + (Number(i.price) || 0) * (Number(i.qty) || 1), 0);
      return sum + artisanLineTotal;
    }, 0);
  const pendingOrdersCount = myOrders.filter((o) =>
    [
      'Availability Check Pending',
      'Confirmed',
      'Production Confirmed',
      'Artisan Confirmation Required',
      'Preparing',
      'Ready for Dispatch',
      'Order Placed',
      'Accepted by Artisan',
    ].includes(o.status)
  ).length;

  const handleStartAddProduct = () => {
    setEditingProduct(null);
    setActiveTab('wizard');
  };

  const handleStart30sReady = () => {
    setEditingProduct(null);
    setActiveTab('ready30s');
  };

  return (
    <div className="space-y-6">
      {/* Top Banner with Artisan Quick Stats */}
      <div className="p-6 sm:p-8 bg-gradient-to-r from-[#8B5E34] via-[#6D4522] to-[#3E2723] text-white rounded-3xl shadow-md border border-[#E6D5C3]/20 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-3xl bg-[#3E2723] text-white flex items-center justify-center font-serif text-2xl font-bold shadow-xs border border-[#E6D5C3]/30">
              {profile.name.charAt(0)}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-2xl font-bold font-serif">{profile.name}</h1>
                <span className="text-[10px] font-bold bg-[#E6D5C3] text-[#3E2723] px-2.5 py-0.5 rounded-full">
                  {isHi ? 'मास्टर कारीगर' : 'Master Artisan'}
                </span>
              </div>
              <p className="text-xs text-[#F5F1EE] mt-0.5">
                {profile.craft} · {profile.location} · <strong>{profile.experienceYears} {isHi ? 'वर्षों का अनुभव' : 'Years Experience'}</strong>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleStart30sReady}
              className="px-4 py-2.5 text-xs font-bold text-[#244238] bg-[#EAF2ED] hover:bg-white rounded-xl shadow-md flex items-center gap-1.5 transition-transform active:scale-95 border-2 border-[#D8962B]"
              title={isHi ? 'सुपरफास्ट 1-क्लिक फोटो अपलोड लिस्टिंग' : 'Superfast 1-click photo upload product listing'}
            >
              <Zap className="w-4 h-4 text-[#D8962B] fill-current" />
              <span>{isHi ? '✨ 30 सेकंड में उत्पाद तैयार' : '✨ Product Ready in 30s'}</span>
            </button>
            <button
              type="button"
              onClick={onOpenAskAi}
              className="px-4 py-2.5 text-xs font-bold text-[#3E2723] bg-[#F5F1EE] hover:bg-white rounded-xl shadow-xs flex items-center gap-1.5 transition-transform active:scale-95 border border-[#E6D5C3]"
            >
              <Sparkles className="w-4 h-4 text-[#8B5E34]" /> {isHi ? 'कलाकृति AI से पूछें' : 'Ask KalaKriti AI'}
            </button>
            <button
              type="button"
              onClick={handleStartAddProduct}
              className="px-5 py-2.5 text-xs font-bold text-white bg-[#3E2723] hover:bg-[#2A1A17] rounded-xl shadow-xs flex items-center gap-1.5 transition-transform active:scale-95 border border-[#E6D5C3]/30"
            >
              <Plus className="w-4 h-4" /> {isHi ? 'नया शिल्प जोड़ें' : 'Add New Craft Listing'}
            </button>
          </div>
        </div>

        {/* 4 Metric Badges */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-white/15 text-xs">
          <div className="p-3.5 bg-white/10 backdrop-blur-xs rounded-2xl border border-white/10">
            <span className="text-[11px] text-[#F5F1EE] block">{isHi ? 'सक्रिय लिस्टिंग' : 'Active Listings'}</span>
            <span className="text-xl font-bold font-serif text-white mt-0.5 block">{myProducts.length} {isHi ? 'उत्पाद' : 'items'}</span>
          </div>

          <div className="p-3.5 bg-white/10 backdrop-blur-xs rounded-2xl border border-white/10">
            <span className="text-[11px] text-[#F5F1EE] block">{isHi ? 'ग्राहक ऑर्डर' : 'Customer Orders'}</span>
            <span className="text-xl font-bold font-serif text-white mt-0.5 block">{myOrders.length} {isHi ? 'ऑर्डर' : 'orders'}</span>
          </div>

          <div className="p-3.5 bg-white/10 backdrop-blur-xs rounded-2xl border border-white/10">
            <span className="text-[11px] text-[#F5F1EE] block">{isHi ? 'लंबित पूर्ति' : 'Pending Fulfillment'}</span>
            <span className="text-xl font-bold font-serif text-[#F5F1EE] mt-0.5 block flex items-center gap-1">
              {pendingOrdersCount} {isHi ? 'डिलीवर करने शेष' : 'to deliver'}
            </span>
          </div>

          <div className="p-3.5 bg-white/10 backdrop-blur-xs rounded-2xl border border-white/10">
            <span className="text-[11px] text-[#F5F1EE] block">{isHi ? 'कुल कारीगर कमाई' : 'Total Artisan Earnings'}</span>
            <span className="text-xl font-bold font-serif text-white mt-0.5 block">
              ₹{totalRevenue.toLocaleString('en-IN')}
            </span>
          </div>
        </div>
      </div>

      {/* Prominent Quick-Action Card for "Product Ready in 30 Seconds" (Zero typing workflow) */}
      {activeTab !== 'ready30s' && activeTab !== 'wizard' && (
        <div className="p-4 sm:p-5 bg-gradient-to-r from-[#FAF6F0] via-white to-[#F5EFE6] border-2 border-[#8B5E34]/30 hover:border-[#8B5E34] rounded-3xl shadow-xs flex flex-wrap items-center justify-between gap-4 transition-all">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-[#244238] text-[#D8962B] flex items-center justify-center font-bold shadow-xs shrink-0">
              <Zap className="w-6 h-6 fill-current" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold font-serif text-[#3E2723]">
                  {isHi ? '✨ 30 सेकंड में उत्पाद तैयार' : '✨ Product Ready in 30 Seconds'}
                </span>
                <span className="text-[10px] font-bold bg-[#D8962B] text-[#244238] px-2 py-0.5 rounded-full">
                  {isHi ? 'तेज़ AI मोड' : 'Fast AI Mode'}
                </span>
              </div>
              <p className="text-xs text-[#6D5843] mt-0.5">
                {isHi
                  ? 'बिना टाइप किए: बस 1 फोटो अपलोड करें, AI रोशनी निखारेगा और 30 सेकंड में पूरी लिस्टिंग लिख देगा!'
                  : 'Zero typing needed: Just upload 1 photo, AI enhances lighting and writes the complete listing in 30 seconds!'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleStart30sReady}
            className="px-5 py-2.5 bg-[#244238] hover:bg-[#1A3129] text-white text-xs font-bold rounded-xl shadow-sm flex items-center gap-2 transition-all hover:scale-105 active:scale-95 border border-[#3E5C51] cursor-pointer shrink-0"
          >
            <span>{isHi ? '⚡ 30s लिस्टिंग शुरू करें' : '⚡ Start 30s Listing'}</span>
            <span className="text-xs">→</span>
          </button>
        </div>
      )}

      {/* B2B Wholesale Orders Pending Artisan Accept / Reject Decision */}
      {pendingB2BOrders.length > 0 && (
        <div className="p-4 sm:p-5 bg-gradient-to-r from-[#FAF6F0] to-white border-2 border-[#8B5E34] rounded-3xl shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#244238] text-white flex items-center justify-center shrink-0">
                <Building2 className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold font-serif text-[#3E2723]">
                  {isHi
                    ? `नया B2B थोक ऑर्डर अनुरोध (${pendingB2BOrders.length}) — स्वीकार या अस्वीकार करें`
                    : `New B2B Wholesale Order Request (${pendingB2BOrders.length}) — Accept or Reject`}
                </h3>
                <p className="text-[11px] text-[#6D5843]">
                  {isHi
                    ? 'स्वीकार करने पर यही ऑर्डर आगे आपकी तैयारी, कूरियर और डिस्पैच प्रक्रिया में जाएगा।'
                    : 'Once accepted, the order continues straight into your standard preparation, courier, and dispatch workflow.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              className="text-xs font-bold text-[#8B5E34] hover:underline cursor-pointer"
            >
              {isHi ? 'प्रोफ़ाइल में देखें →' : 'View in Artisan Profile →'}
            </button>
          </div>

          <div className="space-y-2">
            {pendingB2BOrders.map((b2bOrder) => (
              <div
                key={b2bOrder.id}
                className="p-3 bg-white border border-[#E6D5C3] rounded-2xl flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-bold text-[#3E2723]">
                    {b2bOrder.orderCode || b2bOrder.id}
                    {b2bOrder.b2bCompanyName ? ` · ${b2bOrder.b2bCompanyName}` : ''} —{' '}
                    <span className="text-[#8B5E34] font-serif">
                      ₹{b2bOrder.totalAmount.toLocaleString('en-IN')}
                    </span>
                  </p>
                  <p className="text-[11px] text-[#6D5843]">
                    {(b2bOrder.items || []).map((i) => `${i.name} × ${i.qty}`).join(', ')}
                    {b2bOrder.shippingDetails?.city ? ` · ${b2bOrder.shippingDetails.city}` : ''}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateOrderStatus(
                        b2bOrder.id,
                        'Confirmed',
                        b2bOrder.courierPartner,
                        'Artisan accepted the B2B wholesale order.'
                      );
                      setActiveTab('orders');
                    }}
                    className="px-3.5 py-1.5 text-xs font-bold text-white bg-[#244238] hover:bg-[#1A3129] rounded-xl flex items-center gap-1 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{isHi ? 'स्वीकार करें' : 'Accept Order'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateOrderStatus(
                        b2bOrder.id,
                        'Rejected by Artisan',
                        b2bOrder.courierPartner,
                        isHi ? 'कारीगर द्वारा अस्वीकार किया गया।' : 'Rejected by artisan workshop.'
                      )
                    }
                    className="px-3.5 py-1.5 text-xs font-bold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-xl flex items-center gap-1 cursor-pointer"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>{isHi ? 'अस्वीकार करें' : 'Reject Order'}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main Navigation Tabs */}
      <div className="flex items-center gap-2 p-1.5 bg-white border border-[#E6D5C3] rounded-2xl shadow-2xs overflow-x-auto no-scrollbar">
        <button
          type="button"
          onClick={() => setActiveTab('orders')}
          className={`flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
            activeTab === 'orders'
              ? 'bg-[#8B5E34] text-white shadow-xs'
              : 'text-[#6D5843] hover:text-[#3E2723] hover:bg-[#FAF9F7]'
          }`}
        >
          <Truck className="w-4 h-4" /> {isHi ? `ऑर्डर किए गए उत्पाद और ग्राहक डिलीवरी विवरण (${myOrders.length})` : `Ordered Products & Customer Delivery Details (${myOrders.length})`}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('products')}
          className={`flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
            activeTab === 'products'
              ? 'bg-[#8B5E34] text-white shadow-xs'
              : 'text-[#6D5843] hover:text-[#3E2723] hover:bg-[#FAF9F7]'
          }`}
        >
          <Package className="w-4 h-4" /> {isHi ? `मेरा उत्पाद कैटलॉग (${myProducts.length})` : `My Product Catalog (${myProducts.length})`}
        </button>

        <button
          type="button"
          onClick={handleStart30sReady}
          className={`flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
            activeTab === 'ready30s'
              ? 'bg-[#244238] text-white shadow-xs'
              : 'text-[#244238] font-bold hover:bg-[#EAF2ED]'
          }`}
        >
          <Zap className="w-4 h-4 text-[#D8962B] fill-current" /> {isHi ? '✨ 30 सेकंड में तैयार' : '✨ Ready in 30 Seconds'}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('profile')}
          className={`flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
            activeTab === 'profile'
              ? 'bg-[#8B5E34] text-white shadow-xs'
              : 'text-[#6D5843] hover:text-[#3E2723] hover:bg-[#FAF9F7]'
          }`}
        >
          <User className="w-4 h-4" /> {isHi ? 'कारीगर प्रोफ़ाइल, वार्षिक रिपोर्ट और प्रगति' : 'Artisan Profile, Annual Report & Progress'}
        </button>

        <button
          type="button"
          onClick={handleStartAddProduct}
          className={`flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
            activeTab === 'wizard'
              ? 'bg-[#8B5E34] text-white shadow-xs'
              : 'text-[#6D5843] hover:text-[#3E2723] hover:bg-[#FAF9F7]'
          }`}
        >
          <Plus className="w-4 h-4" /> {isHi ? 'नई लिस्टिंग बनाएँ' : 'Create New Listing'}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('customizations')}
          className={`flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
            activeTab === 'customizations'
              ? 'bg-[#8B5E34] text-white shadow-xs'
              : 'text-[#6D5843] hover:text-[#3E2723] hover:bg-[#FAF9F7]'
          }`}
        >
          <Sparkles className="w-4 h-4 text-[#D8962B]" />
          <span>{isHi ? `कस्टमाइज़ेशन पूछताछ (${myCustomizations.length})` : `Customization Inquiries (${myCustomizations.length})`}</span>
          {pendingCustomizationsCount > 0 && (
            <span className="ml-1 px-1.5 py-0.2 bg-amber-500 text-white text-[10px] font-bold rounded-full">
              {pendingCustomizationsCount}
            </span>
          )}
        </button>
      </div>

      {/* Tab 1: Orders & Customer Delivery Details (Fulfillment) */}
      {activeTab === 'orders' && (
        <ArtisanOrderManagement
          orders={myOrders}
          profile={profile}
          products={products}
          onUpdateProfile={onUpdateProfile}
          onUpdateOrderStatus={onUpdateOrderStatus}
          onViewProduct={(prodId) => {
            const p = products.find((x) => x.id === prodId);
            if (p) onSelectProduct(p);
          }}
        />
      )}

      {/* Tab 2: Products Catalog */}
      {activeTab === 'products' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-bold font-serif text-[#3E2723]">
              {isHi ? `मेरा हस्तनिर्मित इन्वेंटरी (${myProducts.length} आइटम)` : `My Handcrafted Inventory (${myProducts.length} items)`}
            </h3>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleStart30sReady}
                className="px-3.5 py-2 text-xs font-bold text-[#244238] bg-[#EAF2ED] hover:bg-[#D4E8DC] border border-[#244238]/30 rounded-xl flex items-center gap-1 shadow-xs"
              >
                <Zap className="w-3.5 h-3.5 text-[#D8962B] fill-current" /> {isHi ? '30s में तैयार' : 'Ready in 30s'}
              </button>
              <button
                type="button"
                onClick={handleStartAddProduct}
                className="px-4 py-2 text-xs font-bold text-white bg-[#8B5E34] hover:bg-[#734B26] rounded-xl flex items-center gap-1 shadow-xs"
              >
                <Plus className="w-4 h-4" /> {isHi ? 'आइटम जोड़ें' : 'Add Item'}
              </button>
            </div>
          </div>

          {myProducts.length === 0 ? (
            <div className="p-12 text-center bg-white border border-[#E6D5C3] rounded-3xl space-y-4 shadow-xs">
              <span className="text-4xl">🏺</span>
              <h4 className="text-base font-bold font-serif text-[#3E2723]">
                {isHi ? 'आपका कारीगर कैटलॉग अभी खाली है (0 उत्पाद)' : 'Your Artisan Catalog is Currently Empty (0 products)'}
              </h4>
              <p className="text-xs text-[#8C7355] max-w-md mx-auto">
                {isHi
                  ? 'आपके स्टोर में अभी कोई उत्पाद सूचीबद्ध नहीं है। आप ऊपर दिए गए बटन से AI स्टोरीटेलिंग के साथ जल्दी से हस्तशिल्प जोड़ सकते हैं।'
                  : 'No products are currently listed in your store. You can quickly add handcrafted items with AI storytelling using the buttons above.'}
              </p>
              <div className="flex items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleStart30sReady}
                  className="px-4 py-2 text-xs font-bold text-[#244238] bg-[#EAF2ED] hover:bg-[#D4E8DC] rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Zap className="w-4 h-4 text-[#D8962B] fill-current" />
                  <span>{isHi ? '30 सेकंड में तैयार' : 'Ready in 30 Seconds'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleStartAddProduct}
                  className="px-4 py-2 text-xs font-bold text-white bg-[#8B5E34] hover:bg-[#734B26] rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{isHi ? 'नई लिस्टिंग बनाएँ' : 'Create New Listing'}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
              {myProducts.map((p) => (
                <div key={p.id} className="relative group">
                  <ProductCard
                    product={p}
                    showArtisan={false}
                    showStatus={true}
                    onClick={() => onSelectProduct(p)}
                  />
                  {onDeleteProduct && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (window.confirm(isHi ? `क्या "${p.name}" को स्थायी रूप से हटाएँ? यह फिर से नहीं दिखेगा।` : `Permanently delete "${p.name}"? It will never reappear.`)) {
                          onDeleteProduct(p.id);
                        }
                      }}
                      className="absolute top-3 right-3 z-20 w-8 h-8 rounded-full bg-white/90 hover:bg-red-600 hover:text-white text-red-600 border border-red-200 shadow-md flex items-center justify-center transition-colors cursor-pointer"
                      title={isHi ? 'लिस्टिंग स्थायी रूप से हटाएँ' : 'Permanently Delete Listing'}
                    >
                      <span className="text-xs">🗑️</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Artisan Profile, Annual Report & Experience */}
      {activeTab === 'profile' && (
        <ArtisanProfileView
          profile={profile}
          onUpdateProfile={onUpdateProfile}
          products={products}
          orders={orders}
          reviews={reviews}
          onUpdateOrderStatus={onUpdateOrderStatus}
          onOpenOrdersTab={() => setActiveTab('orders')}
        />
      )}

      {/* Tab 4: Add/Edit Product Wizard */}
      {activeTab === 'wizard' && (
        <AddProductWizard
          artisanProfile={profile}
          initialProductToEdit={editingProduct}
          existingProductCodes={products.map((p) => p.productCode).filter((c): c is string => Boolean(c))}
          onProductPublished={(newProd) => {
            onProductPublished(newProd);
            setActiveTab('products');
          }}
          onCancel={() => setActiveTab('products')}
          onSwitchTo30Seconds={() => setActiveTab('ready30s')}
        />
      )}

      {/* Tab 5: "Product Ready in 30 Seconds" Superfast Workflow */}
      {activeTab === 'ready30s' && (
        <ProductReadyIn30Seconds
          artisanProfile={profile}
          existingProductCodes={products.map((p) => p.productCode).filter((c): c is string => Boolean(c))}
          onProductPublished={(newProd) => {
            onProductPublished(newProd);
            setActiveTab('products');
          }}
          onCancel={() => setActiveTab('products')}
          onSwitchToFullEditor={(prefilled) => {
            if (prefilled) {
              setEditingProduct(prefilled as Product);
            }
            setActiveTab('wizard');
          }}
        />
      )}

      {/* Tab 6: Customization Inquiries & Requests */}
      {activeTab === 'customizations' && (
        <ArtisanCustomizationManagement
          customizations={customizations}
          profile={profile}
          onRefresh={onRefreshCustomizations}
          onUpdateStatus={(id, status, details) => {
            if (onUpdateCustomizationStatus) {
              onUpdateCustomizationStatus(id, status, details);
            }
          }}
        />
      )}
    </div>
  );
};

