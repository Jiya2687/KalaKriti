import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Product, Order, ArtisanProfile, PaymentRecord, RefundRecord } from '../types';
import { useLanguage } from '../context/LanguageContext';
import {
  translateOrderStatus,
  translatePaymentStatus,
  translatePaymentMethod,
  translateCategory,
  translateRefundStatus,
} from '../data/translations';
import {
  ShieldCheck,
  Users,
  Package,
  Truck,
  CheckCircle2,
  Filter,
  Lock,
  KeyRound,
  LogOut,
  AlertTriangle,
  Loader2,
  Search,
  RefreshCw,
  CreditCard,
  RotateCcw,
  FileText,
} from 'lucide-react';

interface AdminViewProps {
  products: Product[];
  orders: Order[];
  artisanProfile: ArtisanProfile;
  onExitAdmin?: () => void;
  onSyncOrderFromServer?: (updatedOrder: Order, catalogSnapshot?: any[]) => void;
}

export const AdminView: React.FC<AdminViewProps> = ({
  products,
  orders,
  artisanProfile,
  onExitAdmin,
  onSyncOrderFromServer,
}) => {
  const { language, t } = useLanguage();
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [activeAdminTab, setActiveAdminTab] = useState<'overview' | 'automation' | 'payments' | 'catalog'>('overview');

  // Security Passkey State
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    return !!sessionStorage.getItem('kalakriti_admin_token');
  });
  const [passkeyInput, setPasskeyInput] = useState('');
  const [authError, setAuthError] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);

  // Payment & Automation Monitoring State
  const [serverPayments, setServerPayments] = useState<PaymentRecord[]>([]);
  const [serverRefunds, setServerRefunds] = useState<RefundRecord[]>([]);
  const [duplicateUtrAlerts, setDuplicateUtrAlerts] = useState<{ utr: string; orderIds: string[] }[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [loadingPayments, setLoadingPayments] = useState(false);
  const [adminActionMsg, setAdminActionMsg] = useState('');
  const [automationMetrics, setAutomationMetrics] = useState<any | null>(null);
  const [loadingAutomation, setLoadingAutomation] = useState(false);

  const fetchAdminPayments = useCallback(async () => {
    const token = sessionStorage.getItem('kalakriti_admin_token');
    if (!token) return;
    setLoadingPayments(true);
    try {
      const res = await fetch('/api/admin/payments', {
        headers: { 'x-admin-token': token },
      });
      if (res.status === 403) {
        sessionStorage.removeItem('kalakriti_admin_token');
        setIsAuthenticated(false);
        return;
      }
      if (res.ok) {
        const data = await res.json();
        setServerPayments(data.payments || []);
        setServerRefunds(data.refunds || []);
        setDuplicateUtrAlerts(data.duplicateUtrAlerts || []);
        setAuditLogs(data.auditLogs || []);
      }
    } catch {
      // non-fatal
    } finally {
      setLoadingPayments(false);
    }
  }, []);

  const fetchAutomationMetrics = useCallback(async () => {
    const token = sessionStorage.getItem('kalakriti_admin_token');
    if (!token) return;
    setLoadingAutomation(true);
    try {
      const res = await fetch('/api/admin/automation-metrics', {
        headers: { 'x-admin-token': token },
      });
      if (res.ok) {
        setAutomationMetrics(await res.json());
      }
    } catch {
      // non-fatal
    } finally {
      setLoadingAutomation(false);
    }
  }, []);

  useEffect(() => {
    if (isAuthenticated) {
      fetchAdminPayments();
      fetchAutomationMetrics();
    }
  }, [isAuthenticated, fetchAdminPayments, fetchAutomationMetrics]);

  const handleVerifyPasskey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passkeyInput.trim()) {
      setAuthError(language === 'hi' ? 'कृपया सीक्रेट पासकी दर्ज करें।' : 'Please enter the administrative passkey.');
      return;
    }

    setIsVerifying(true);
    setAuthError('');

    try {
      const res = await fetch('/api/admin/verify-passkey', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passkey: passkeyInput.trim() }),
      });

      const data = await res.json();
      if (res.ok && data.success && data.token) {
        sessionStorage.setItem('kalakriti_admin_token', data.token);
        setIsAuthenticated(true);
        setPasskeyInput('');
      } else {
        setAuthError(data.error || (language === 'hi' ? 'अमान्य पासकी। पहुंच अस्वीकृत।' : 'Invalid secret passkey. Access denied.'));
      }
    } catch (err) {
      console.error('Admin auth error:', err);
      setAuthError(language === 'hi' ? 'सत्यापन त्रुटि। पुनः प्रयास करें।' : 'Authentication failed. Please try again.');
    } finally {
      setIsVerifying(false);
    }
  };

  const handleSignOut = () => {
    sessionStorage.removeItem('kalakriti_admin_token');
    setIsAuthenticated(false);
    if (onExitAdmin) {
      onExitAdmin();
    }
  };

  const handleAdminPaymentDecision = async (
    paymentId: string,
    decision: 'Successful' | 'Under Review' | 'Failed'
  ) => {
    const token = sessionStorage.getItem('kalakriti_admin_token');
    if (!token) return;
    try {
      const res = await fetch(`/api/admin/payments/${paymentId}/verify`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-token': token,
        },
        body: JSON.stringify({
          decision,
          note: `Admin marked as ${decision} on ${new Date().toLocaleDateString('en-IN')}`,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setAdminActionMsg(
          language === 'hi'
            ? `भुगतान ${paymentId} की स्थिति "${translatePaymentStatus(decision, language)}" के रूप में अपडेट हो गई।`
            : `Payment ${paymentId} updated to "${decision}".`
        );
        if (data.order && onSyncOrderFromServer) {
          onSyncOrderFromServer(data.order, data.catalogSnapshot);
        }
        await Promise.all([fetchAdminPayments(), fetchAutomationMetrics()]);
      } else {
        setAdminActionMsg(
          data.error ||
            (language === 'hi' ? 'भुगतान स्थिति अपडेट नहीं हो सकी।' : 'Could not update payment status.')
        );
      }
    } catch {
      setAdminActionMsg(
        language === 'hi' ? 'भुगतान स्थिति अपडेट करने में नेटवर्क त्रुटि।' : 'Network error updating payment status.'
      );
    }
  };

  const handleProcessRefund = async (refundId: string) => {
    const token = sessionStorage.getItem('kalakriti_admin_token');
    if (!token) return;
    try {
      const res = await fetch(`/api/admin/refunds/${refundId}/process`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-token': token,
        },
        body: JSON.stringify({ status: 'Refunded' }),
      });
      const data = await res.json();
      if (res.ok) {
        setAdminActionMsg(
          language === 'hi' ? `रिफंड ${refundId} सफलतापूर्वक पूर्ण हुआ।` : `Refund ${refundId} completed.`
        );
        if (data.order && onSyncOrderFromServer) {
          onSyncOrderFromServer(data.order);
        }
        await fetchAdminPayments();
      }
    } catch {
      setAdminActionMsg(language === 'hi' ? 'रिफंड पूर्ण करने में त्रुटि।' : 'Error completing refund.');
    }
  };

  // Search filtering for Orders & Products
  const q = searchQuery.trim().toLowerCase();

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      const matchesStatus =
        statusFilter === 'all' || o.status.toLowerCase().includes(statusFilter.toLowerCase());
      if (!matchesStatus) return false;
      if (!q) return true;
      return (
        (o.orderCode && o.orderCode.toLowerCase().includes(q)) ||
        (o.trackingId && o.trackingId.toLowerCase().includes(q)) ||
        (o.id && o.id.toLowerCase().includes(q)) ||
        (o.shippingDetails?.fullName && o.shippingDetails.fullName.toLowerCase().includes(q)) ||
        (o.upiTransactionId && o.upiTransactionId.toLowerCase().includes(q)) ||
        (o.items || []).some(
          (i) =>
            (i.productCode && i.productCode.toLowerCase().includes(q)) ||
            (i.name && i.name.toLowerCase().includes(q)) ||
            (i.artisanName && i.artisanName.toLowerCase().includes(q))
        )
      );
    });
  }, [orders, statusFilter, q]);

  const filteredProducts = useMemo(() => {
    if (!q) return products;
    return products.filter(
      (p) =>
        (p.productCode && p.productCode.toLowerCase().includes(q)) ||
        (p.name && p.name.toLowerCase().includes(q)) ||
        (p.artisanName && p.artisanName.toLowerCase().includes(q)) ||
        (p.category && p.category.toLowerCase().includes(q))
    );
  }, [products, q]);

  if (!isAuthenticated) {
    return (
      <div className="max-w-md mx-auto my-12 p-8 bg-white border border-[#E6D5C3] rounded-3xl shadow-xl space-y-6 text-center animate-in fade-in zoom-in-95 duration-200">
        <div className="w-16 h-16 bg-[#3E2723] text-[#E6D5C3] rounded-2xl flex items-center justify-center mx-auto shadow-sm">
          <Lock className="w-8 h-8" />
        </div>

        <div className="space-y-1.5">
          <h2 className="text-xl font-bold font-serif text-[#3E2723]">{t.adminPortalTitle}</h2>
          <p className="text-xs text-[#8C7355] leading-relaxed">{t.adminLockedNotice}</p>
        </div>

        {authError && (
          <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs flex items-center gap-2 text-left">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{authError}</span>
          </div>
        )}

        <form onSubmit={handleVerifyPasskey} className="space-y-4 text-left">
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-[#3E2723] flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-[#8B5E34]" />
              <span>{t.adminPasskeyLabel}</span>
            </label>
            <input
              type="password"
              value={passkeyInput}
              onChange={(e) => setPasskeyInput(e.target.value)}
              placeholder={t.adminPasskeyPlaceholder}
              autoFocus
              className="w-full p-3 text-xs bg-white border border-[#E6D5C3] rounded-xl focus:ring-2 focus:ring-[#8B5E34] text-[#3E2723]"
            />
          </div>

          <button
            type="submit"
            disabled={isVerifying}
            className="w-full py-3 px-4 text-xs font-bold text-white bg-[#3E2723] hover:bg-[#2A1A17] rounded-xl shadow-xs transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {isVerifying ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{language === 'hi' ? 'सत्यापित हो रहा है...' : 'Verifying Credentials...'}</span>
              </>
            ) : (
              <>
                <ShieldCheck className="w-4 h-4 text-[#E6D5C3]" />
                <span>{t.adminVerifyBtn}</span>
              </>
            )}
          </button>
        </form>

        {onExitAdmin && (
          <button
            type="button"
            onClick={onExitAdmin}
            className="text-xs font-semibold text-[#8B5E34] hover:underline cursor-pointer"
          >
            {language === 'hi' ? '← वापस जाएं' : '← Back to KalaKriti'}
          </button>
        )}
      </div>
    );
  }

  const totalVolume = orders.reduce((sum, o) => sum + (Number(o.totalAmount) || 0), 0);
  const verifiedSettledTotal = orders
    .filter((o) => o.paymentStatus === 'Successful')
    .reduce((s, o) => s + (Number(o.totalAmount) || 0), 0);
  const pendingVerificationCount = orders.filter(
    (o) => o.paymentStatus === 'Pending Verification'
  ).length;
  const underReviewCount = orders.filter(
    (o) => o.paymentStatus === 'Under Review'
  ).length;

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Header */}
      <div className="p-6 sm:p-8 bg-[#3E2723] text-white rounded-3xl shadow-md space-y-4 border border-[#8B5E34]/30">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#E6D5C3]" />
            <span className="text-xs uppercase tracking-wider font-bold text-[#E6D5C3]">
              {language === 'hi' ? 'कलाकृति बाज़ार प्रशासन एवं विश्वास केंद्र' : 'KalaKriti Marketplace Administration & Trust Center'}
            </span>
          </div>

          <button
            type="button"
            onClick={handleSignOut}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-white/10 hover:bg-white/20 text-[#E6D5C3] hover:text-white rounded-xl text-xs font-semibold transition-colors border border-white/15 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{t.adminSignOut}</span>
          </button>
        </div>

        <h1 className="text-2xl sm:text-3xl font-bold font-serif text-white">
          {language === 'hi' ? 'कारीगर क्लस्टर निगरानी एवं भुगतान सत्यापन लेजर' : 'Artisan Cluster Oversight, Product IDs & Payment Ledger'}
        </h1>

        {/* 4 Stat Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-white/10 text-xs">
          <div className="p-3 bg-white/10 rounded-2xl border border-white/10">
            <span className="text-[11px] text-[#E6D5C3] block">
              {language === 'hi' ? 'सकल ऑर्डर मूल्य' : 'Gross Order Volume'}
            </span>
            <span className="text-lg font-bold font-serif text-white mt-0.5 block">
              ₹{totalVolume.toLocaleString('en-IN')}
            </span>
          </div>

          <div className="p-3 bg-white/10 rounded-2xl border border-white/10">
            <span className="text-[11px] text-[#E6D5C3] block">
              {language === 'hi' ? 'सत्यापित प्राप्त राजस्व' : 'Verified Settled Revenue'}
            </span>
            <span className="text-lg font-bold font-serif text-emerald-200 mt-0.5 block">
              ₹{verifiedSettledTotal.toLocaleString('en-IN')}
            </span>
          </div>

          <div className="p-3 bg-white/10 rounded-2xl border border-white/10">
            <span className="text-[11px] text-[#E6D5C3] block">
              {language === 'hi' ? 'सत्यापन / समीक्षा लंबित' : 'Pending Verification / Review'}
            </span>
            <span className="text-lg font-bold font-serif text-amber-200 mt-0.5 block">
              {language === 'hi'
                ? `${pendingVerificationCount} लंबित · ${underReviewCount} समीक्षा`
                : `${pendingVerificationCount} pending · ${underReviewCount} review`}
            </span>
          </div>

          <div className="p-3 bg-white/10 rounded-2xl border border-white/10">
            <span className="text-[11px] text-[#E6D5C3] block">
              {language === 'hi' ? 'कैटलॉग पंजीकरण' : 'Catalog Registry'}
            </span>
            <span className="text-lg font-bold font-serif text-white mt-0.5 block">
              {language === 'hi'
                ? `${products.length} शिल्प · ${orders.length} ऑर्डर`
                : `${products.length} crafts · ${orders.length} orders`}
            </span>
          </div>
        </div>
      </div>

      {/* Unified Admin Search Bar & Sub-tabs */}
      <div className="p-4 bg-white border border-[#E6D5C3] rounded-3xl shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="w-4 h-4 text-[#8C7355] absolute left-3.5 top-3" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              language === 'hi'
                ? 'उत्पाद ID (KK-ART-...), ऑर्डर ID (KK-2026-...), UTR, ग्राहक या कारीगर से खोजें...'
                : 'Search by Product ID (KK-ART-...), Order ID (KK-2026-...), UTR, customer, or artisan...'
            }
            className="w-full pl-10 pr-4 py-2.5 bg-[#FAF9F7] border border-[#E6D5C3] rounded-xl text-xs text-[#3E2723] focus:outline-hidden focus:ring-2 focus:ring-[#8B5E34]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[#FAF9F7] border border-[#E6D5C3] rounded-2xl text-xs font-bold">
          <button
            type="button"
            onClick={() => setActiveAdminTab('overview')}
            className={`px-3.5 py-1.5 rounded-xl cursor-pointer ${
              activeAdminTab === 'overview' ? 'bg-[#8B5E34] text-white' : 'text-[#6D5843]'
            }`}
          >
            {language === 'hi' ? `ऑर्डर (${filteredOrders.length})` : `Orders (${filteredOrders.length})`}
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveAdminTab('automation');
              fetchAutomationMetrics();
            }}
            className={`px-3.5 py-1.5 rounded-xl cursor-pointer flex items-center gap-1 ${
              activeAdminTab === 'automation' ? 'bg-[#8B5E34] text-white' : 'text-[#6D5843]'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" /> {language === 'hi' ? 'स्वचालन व स्टॉक' : 'Automation & Inventory'}
          </button>
          <button
            type="button"
            onClick={() => setActiveAdminTab('payments')}
            className={`px-3.5 py-1.5 rounded-xl cursor-pointer flex items-center gap-1 ${
              activeAdminTab === 'payments' ? 'bg-[#8B5E34] text-white' : 'text-[#6D5843]'
            }`}
          >
            <CreditCard className="w-3.5 h-3.5" />{' '}
            {language === 'hi' ? `भुगतान व रिफंड (${serverPayments.length})` : `Payments & Refunds (${serverPayments.length})`}
          </button>
          <button
            type="button"
            onClick={() => setActiveAdminTab('catalog')}
            className={`px-3.5 py-1.5 rounded-xl cursor-pointer flex items-center gap-1 ${
              activeAdminTab === 'catalog' ? 'bg-[#8B5E34] text-white' : 'text-[#6D5843]'
            }`}
          >
            <Package className="w-3.5 h-3.5" />{' '}
            {language === 'hi' ? `उत्पाद ID सूची (${filteredProducts.length})` : `Product IDs (${filteredProducts.length})`}
          </button>
        </div>
      </div>

      {adminActionMsg && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-2xl text-xs font-medium flex items-center justify-between">
          <span>{adminActionMsg}</span>
          <button type="button" onClick={() => setAdminActionMsg('')} className="underline text-[11px] cursor-pointer">
            {language === 'hi' ? 'हटाएं' : 'Dismiss'}
          </button>
        </div>
      )}

      {/* TAB 1: OVERVIEW & ORDERS */}
      {activeAdminTab === 'overview' && (
        <>
          <div className="p-6 bg-white border border-[#E6D5C3] rounded-3xl shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-[#E6D5C3] pb-3">
              <h3 className="text-base font-bold font-serif text-[#3E2723] flex items-center gap-2">
                <Users className="w-4 h-4 text-[#8B5E34]" />{' '}
                {language === 'hi' ? 'पंजीकृत क्लस्टर मास्टर कारीगर' : 'Registered Cluster Master Artisans'}
              </h3>
              <span className="text-[10px] font-bold text-green-700 bg-green-50 border border-green-200 px-2.5 py-0.5 rounded-full flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3" />{' '}
                {language === 'hi' ? 'सभी VPA व अनुभव सत्यापित' : 'All VPAs & Experience Validated'}
              </span>
            </div>

            <div className="p-4 bg-[#FAF9F7] border border-[#E6D5C3] rounded-2xl flex flex-wrap items-center justify-between gap-4 text-xs">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-[#8B5E34] text-white flex items-center justify-center font-serif text-xl font-bold">
                  {artisanProfile.name.charAt(0)}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-[#3E2723] text-sm">{artisanProfile.name}</span>
                    <span className="text-[10px] font-bold bg-[#E6D5C3] text-[#3E2723] px-2 py-0.5 rounded-full">
                      {language === 'hi' ? 'सत्यापित मास्टर कारीगर' : 'Verified Master Artisan'}
                    </span>
                  </div>
                  <p className="text-[#8C7355] text-xs mt-0.5">
                    {artisanProfile.craft} ·{' '}
                    <strong>
                      {artisanProfile.experienceYears} {language === 'hi' ? 'वर्ष अनुभव' : 'Years Exp.'}
                    </strong>{' '}
                    · {artisanProfile.location}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs">
                <div className="space-y-0.5">
                  <span className="text-[10px] text-[#8C7355] block">
                    {language === 'hi' ? 'प्रत्यक्ष UPI VPA आईडी' : 'Direct UPI VPA ID'}
                  </span>
                  <span className="font-mono font-bold text-[#8B5E34] bg-white px-2.5 py-1 rounded-lg border border-[#E6D5C3] block">
                    {artisanProfile.upiId}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="p-6 bg-white border border-[#E6D5C3] rounded-3xl shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E6D5C3] pb-3">
              <h3 className="text-base font-bold font-serif text-[#3E2723] flex items-center gap-2">
                <Truck className="w-4 h-4 text-[#8B5E34]" />{' '}
                {language === 'hi' ? 'लाइव प्लेटफ़ॉर्म ऑर्डर एवं ID ऑडिट' : 'Live Platform Order & ID Audit'}
              </h3>

              <div className="flex items-center gap-1.5 text-xs flex-wrap">
                <Filter className="w-3.5 h-3.5 text-[#8C7355]" />
                {([
                  { key: 'all', labelEn: 'All Orders', labelHi: 'सभी ऑर्डर' },
                  { key: 'Placed', labelEn: 'Placed', labelHi: 'दर्ज' },
                  { key: 'Dispatched', labelEn: 'Dispatched', labelHi: 'रवाना' },
                  { key: 'Transit', labelEn: 'Transit', labelHi: 'रास्ते में' },
                  { key: 'Delivered', labelEn: 'Delivered', labelHi: 'डिलीवर' },
                  { key: 'Cancelled', labelEn: 'Cancelled', labelHi: 'रद्द' },
                ] as const).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setStatusFilter(item.key)}
                    className={`px-2.5 py-1 rounded-lg font-medium transition-all ${
                      statusFilter === item.key
                        ? 'bg-[#8B5E34] text-white shadow-2xs'
                        : 'bg-[#FAF9F7] text-[#6D5843] hover:text-[#3E2723] border border-[#E6D5C3]'
                    }`}
                  >
                    {language === 'hi' ? item.labelHi : item.labelEn}
                  </button>
                ))}
              </div>
            </div>

            {filteredOrders.length === 0 ? (
              <p className="text-xs text-[#8C7355] py-8 text-center">
                {language === 'hi' ? 'कोई मिलते-जुलते ऑर्डर नहीं मिले।' : 'No matching orders found.'}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-[#E6D5C3] text-[#8C7355] uppercase text-[10px]">
                      <th className="pb-3 font-bold">{language === 'hi' ? 'ऑर्डर ID व उत्पाद IDs' : 'Order ID & Product IDs'}</th>
                      <th className="pb-3 font-bold">{language === 'hi' ? 'ग्राहक व पता' : 'Customer & Shipping'}</th>
                      <th className="pb-3 font-bold">{language === 'hi' ? 'राशि' : 'Amount'}</th>
                      <th className="pb-3 font-bold">{language === 'hi' ? 'भुगतान स्थिति' : 'Payment Status'}</th>
                      <th className="pb-3 font-bold">{language === 'hi' ? 'डिलीवरी स्थिति' : 'Dispatch Status'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6D5C3]">
                    {filteredOrders.map((o) => (
                      <tr key={o.id} className="hover:bg-[#FAF9F7]/70 transition-colors">
                        <td className="py-3">
                          <p className="font-mono font-bold text-[#3E2723]">{o.orderCode || o.trackingId}</p>
                          <p className="text-[10px] font-mono text-[#8B5E34]">
                            {(o.items || []).map((i) => i.productCode || i.productId).join(', ')}
                          </p>
                        </td>
                        <td className="py-3">
                          <p className="font-bold text-[#3E2723]">
                            {o.shippingDetails?.fullName || (language === 'hi' ? 'ग्राहक' : 'Valued Customer')}
                          </p>
                          <p className="text-[10px] text-[#8C7355]">
                            {o.shippingDetails?.city || ''}{o.shippingDetails?.state ? `, ${o.shippingDetails.state}` : ''}
                          </p>
                        </td>
                        <td className="py-3 font-bold text-[#8B5E34]">₹{(Number(o.totalAmount) || 0).toLocaleString('en-IN')}</td>
                        <td className="py-3">
                          <span className="text-[10px] font-bold bg-[#F5F1EE] text-[#3E2723] border border-[#E6D5C3] px-2 py-0.5 rounded-md">
                            {translatePaymentMethod(o.paymentMethod, language)}: {translatePaymentStatus(o.paymentStatus, language)}
                          </span>
                        </td>
                        <td className="py-3">
                          <span className="text-[10px] font-bold bg-[#FAF9F7] text-[#8B5E34] border border-[#E6D5C3] px-2 py-0.5 rounded-md">
                            {translateOrderStatus(o.status, language)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* TAB 1B: ORDER AUTOMATION & INVENTORY RESERVATION MONITORING */}
      {activeAdminTab === 'automation' && (
        <div className="space-y-6">
          <div className="p-6 bg-white border border-[#E6D5C3] rounded-3xl shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-[#E6D5C3] pb-3">
              <h3 className="text-base font-bold font-serif text-[#3E2723] flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#8B5E34]" />{' '}
                {language === 'hi'
                  ? 'स्वचालित ऑर्डर स्वीकृति व स्टॉक लॉक मॉनिटर'
                  : 'Automated Order Acceptance & Inventory Lock Monitor'}
              </h3>
              <button
                type="button"
                onClick={fetchAutomationMetrics}
                disabled={loadingAutomation}
                className="px-3 py-1.5 text-xs font-bold bg-[#FAF9F7] hover:bg-[#F5F1EE] border border-[#E6D5C3] rounded-xl flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingAutomation ? 'animate-spin' : ''}`} />{' '}
                {language === 'hi' ? 'ताज़ा करें' : 'Refresh'}
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
              <div className="p-3 bg-[#FAF9F7] border border-[#E6D5C3] rounded-2xl">
                <span className="text-[10px] text-[#8C7355] block">
                  {language === 'hi' ? 'स्वतः स्वीकृत ऑर्डर' : 'Auto-Accepted Orders'}
                </span>
                <strong className="text-lg font-serif text-emerald-800">{automationMetrics?.totalAutoAccepted ?? 0}</strong>
              </div>
              <div className="p-3 bg-[#FAF9F7] border border-[#E6D5C3] rounded-2xl">
                <span className="text-[10px] text-[#8C7355] block">
                  {language === 'hi' ? 'जांच प्रतीक्षारत' : 'Awaiting Avail. Check'}
                </span>
                <strong className="text-lg font-serif text-[#3E2723]">{automationMetrics?.awaitingAvailabilityCheck ?? 0}</strong>
              </div>
              <div className="p-3 bg-[#FAF9F7] border border-[#E6D5C3] rounded-2xl">
                <span className="text-[10px] text-[#8C7355] block">
                  {language === 'hi' ? 'कारीगर पुष्टि आवश्यक' : 'Artisan Confirm Req.'}
                </span>
                <strong className="text-lg font-serif text-amber-800">{automationMetrics?.artisanConfirmationRequired ?? 0}</strong>
              </div>
              <div className="p-3 bg-[#FAF9F7] border border-[#E6D5C3] rounded-2xl">
                <span className="text-[10px] text-[#8C7355] block">
                  {language === 'hi' ? 'उपलब्धता रद्दीकरण' : 'Avail. Cancellations'}
                </span>
                <strong className="text-lg font-serif text-red-700">{automationMetrics?.availabilityCancellations ?? 0}</strong>
              </div>
              <div className="p-3 bg-[#FAF9F7] border border-[#E6D5C3] rounded-2xl">
                <span className="text-[10px] text-[#8C7355] block">
                  {language === 'hi' ? 'आरक्षण समस्याएं' : 'Reservation Issues'}
                </span>
                <strong className="text-lg font-serif text-red-800">{automationMetrics?.inventoryReservationIssues ?? 0}</strong>
              </div>
              <div className="p-3 bg-[#FAF9F7] border border-[#E6D5C3] rounded-2xl">
                <span className="text-[10px] text-[#8C7355] block">
                  {language === 'hi' ? 'स्वचालन त्रुटियां' : 'Automation Failures'}
                </span>
                <strong className="text-lg font-serif text-[#8B5E34]">{automationMetrics?.failedAutomationAttempts ?? 0}</strong>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="p-6 bg-white border border-[#E6D5C3] rounded-3xl shadow-xs space-y-3">
              <h4 className="text-sm font-bold font-serif text-[#3E2723] border-b border-[#E6D5C3] pb-2">
                {language === 'hi'
                  ? `इन्वेंटरी आरक्षण लेजर (${automationMetrics?.recentMovements?.length ?? 0})`
                  : `Inventory Movement Ledger (${automationMetrics?.recentMovements?.length ?? 0})`}
              </h4>
              {!automationMetrics?.recentMovements?.length ? (
                <p className="text-xs text-[#8C7355] py-4 text-center">
                  {language === 'hi' ? 'अभी तक कोई इन्वेंटरी आरक्षण गतिविधि दर्ज नहीं हुई।' : 'No inventory reservation movements logged yet.'}
                </p>
              ) : (
                <div className="max-h-72 overflow-y-auto space-y-2 text-[11px]">
                  {automationMetrics.recentMovements.map((m: any) => (
                    <div key={m.id} className="p-2.5 bg-[#FAF9F7] border border-[#E6D5C3] rounded-xl flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="font-mono font-bold text-[#8B5E34]">{m.movementType}</span>{' '}
                        <strong className="text-[#3E2723]">{m.orderCode}</strong>
                        <p className="text-[10px] text-[#6D5843] truncate">{m.reason}</p>
                      </div>
                      <div className="text-right shrink-0 font-mono">
                        <span className="font-bold text-[#3E2723]">Δ {m.quantityDelta}</span>
                        <span className="block text-[10px] text-[#8C7355]">
                          {language === 'hi' ? 'आरक्षित' : 'Res'}: {m.reservedBefore}→{m.reservedAfter} ·{' '}
                          {language === 'hi' ? 'मात्रा' : 'Qty'}: {m.stockBefore}→{m.stockAfter}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="p-6 bg-white border border-[#E6D5C3] rounded-3xl shadow-xs space-y-3">
              <h4 className="text-sm font-bold font-serif text-[#3E2723] border-b border-[#E6D5C3] pb-2">
                {language === 'hi'
                  ? `विफल स्वचालन व चेतावनी अलर्ट (${automationMetrics?.recentFailures?.length ?? 0})`
                  : `Failed Automation & Transition Alerts (${automationMetrics?.recentFailures?.length ?? 0})`}
              </h4>
              {!automationMetrics?.recentFailures?.length ? (
                <p className="text-xs text-[#8C7355] py-4 text-center">
                  {language === 'hi' ? 'कोई स्वचालन विसंगति दर्ज नहीं है।' : 'No automation anomalies recorded.'}
                </p>
              ) : (
                <div className="max-h-72 overflow-y-auto space-y-2 text-[11px]">
                  {automationMetrics.recentFailures.map((f: any) => (
                    <div key={f.id} className="p-2.5 bg-red-50/70 border border-red-200 rounded-xl space-y-0.5">
                      <div className="flex justify-between font-bold text-red-900">
                        <span>{f.reason}</span>
                        <span className="font-mono">{f.orderCode || 'N/A'}</span>
                      </div>
                      <p className="text-[10px] text-red-800 truncate">{JSON.stringify(f.details)}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: PAYMENT & REFUND MONITORING */}
      {activeAdminTab === 'payments' && (
        <div className="space-y-6">
          {duplicateUtrAlerts.length > 0 && (
            <div className="p-4 bg-red-50 border border-red-200 rounded-2xl space-y-2 text-xs text-red-900">
              <div className="flex items-center gap-2 font-bold">
                <AlertTriangle className="w-4 h-4 text-red-700" />
                <span>
                  {language === 'hi'
                    ? `डुप्लिकेट UTR दुरुपयोग चेतावनी (${duplicateUtrAlerts.length})`
                    : `Duplicate UTR Fraud / Reuse Alert (${duplicateUtrAlerts.length})`}
                </span>
              </div>
              {duplicateUtrAlerts.map((alert) => (
                <p key={alert.utr} className="text-[11px] font-mono">
                  UTR <strong>{alert.utr}</strong>{' '}
                  {language === 'hi' ? 'इन ऑर्डर में पुनः उपयोग हुआ:' : 'reused across orders:'} {alert.orderIds.join(', ')}
                </p>
              ))}
            </div>
          )}

          <div className="p-6 bg-white border border-[#E6D5C3] rounded-3xl shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-[#E6D5C3] pb-3">
              <h3 className="text-base font-bold font-serif text-[#3E2723] flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-[#8B5E34]" />{' '}
                {language === 'hi' ? 'सर्वर भुगतान लेजर व UTR सत्यापन कतार' : 'Server Payment Ledger & UTR Verification Queue'}
              </h3>
              <button
                type="button"
                onClick={fetchAdminPayments}
                disabled={loadingPayments}
                className="px-3 py-1.5 text-xs font-bold bg-[#FAF9F7] hover:bg-[#F5F1EE] border border-[#E6D5C3] rounded-xl flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingPayments ? 'animate-spin' : ''}`} />{' '}
                {language === 'hi' ? 'ताज़ा करें' : 'Refresh'}
              </button>
            </div>

            {serverPayments.length === 0 ? (
              <p className="text-xs text-[#8C7355] py-6 text-center">
                {language === 'hi'
                  ? 'वर्तमान सत्र में कोई सर्वर भुगतान लेनदेन दर्ज नहीं है।'
                  : 'No server payment transactions recorded in the current session yet.'}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-[#E6D5C3] text-[#8C7355] uppercase text-[10px]">
                      <th className="pb-3 font-bold">{language === 'hi' ? 'ऑर्डर कोड' : 'Order Code'}</th>
                      <th className="pb-3 font-bold">{language === 'hi' ? 'गेटवे / UTR' : 'Gateway / UTR'}</th>
                      <th className="pb-3 font-bold">{language === 'hi' ? 'राशि' : 'Amount'}</th>
                      <th className="pb-3 font-bold">{language === 'hi' ? 'स्थिति' : 'Status'}</th>
                      <th className="pb-3 font-bold">{language === 'hi' ? 'सत्यापन कार्रवाई' : 'Verification Action'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6D5C3]">
                    {serverPayments.map((p) => (
                      <tr key={p.id}>
                        <td className="py-3 font-mono font-bold text-[#3E2723]">{p.orderCode}</td>
                        <td className="py-3">
                          <span className="font-semibold">{p.gateway.toUpperCase()}</span>
                          {p.utrNumber && <span className="block text-[10px] font-mono text-[#8B5E34]">UTR: {p.utrNumber}</span>}
                          {p.gatewayPaymentId && <span className="block text-[10px] font-mono text-[#6D5843]">{p.gatewayPaymentId}</span>}
                        </td>
                        <td className="py-3 font-bold text-[#8B5E34]">₹{Math.round(p.amountPaise / 100).toLocaleString('en-IN')}</td>
                        <td className="py-3">
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                              p.status === 'Successful'
                                ? 'bg-green-50 text-green-800 border-green-200'
                                : p.status === 'Under Review' || p.status === 'Failed'
                                ? 'bg-red-50 text-red-800 border-red-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}
                          >
                            {translatePaymentStatus(p.status, language)}
                          </span>
                        </td>
                        <td className="py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {p.status !== 'Successful' && p.status !== 'Refunded' && (
                              <button
                                type="button"
                                onClick={() => handleAdminPaymentDecision(p.id, 'Successful')}
                                className="px-2.5 py-1 text-[10px] font-bold text-white bg-[#244238] hover:bg-[#1A3129] rounded-lg cursor-pointer"
                              >
                                {language === 'hi' ? 'भुगतान सत्यापित करें' : 'Verify Paid'}
                              </button>
                            )}
                            {p.status !== 'Under Review' && p.status !== 'Successful' && (
                              <button
                                type="button"
                                onClick={() => handleAdminPaymentDecision(p.id, 'Under Review')}
                                className="px-2.5 py-1 text-[10px] font-bold text-amber-900 bg-amber-100 hover:bg-amber-200 rounded-lg cursor-pointer"
                              >
                                {language === 'hi' ? 'समीक्षा में डालें' : 'Flag Review'}
                              </button>
                            )}
                            {p.status !== 'Failed' && p.status !== 'Successful' && (
                              <button
                                type="button"
                                onClick={() => handleAdminPaymentDecision(p.id, 'Failed')}
                                className="px-2.5 py-1 text-[10px] font-bold text-red-800 bg-red-100 hover:bg-red-200 rounded-lg cursor-pointer"
                              >
                                {language === 'hi' ? 'अस्वीकार करें' : 'Reject'}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Refunds Queue */}
          <div className="p-6 bg-white border border-[#E6D5C3] rounded-3xl shadow-xs space-y-4">
            <h3 className="text-base font-bold font-serif text-[#3E2723] flex items-center gap-2 border-b border-[#E6D5C3] pb-3">
              <RotateCcw className="w-4 h-4 text-[#8B5E34]" />{' '}
              {language === 'hi' ? `रिफंड कतार (${serverRefunds.length})` : `Refunds Queue (${serverRefunds.length})`}
            </h3>
            {serverRefunds.length === 0 ? (
              <p className="text-xs text-[#8C7355] py-4 text-center">
                {language === 'hi' ? 'कोई रिफंड कतार में नहीं है।' : 'No refunds queued.'}
              </p>
            ) : (
              <div className="space-y-2 text-xs">
                {serverRefunds.map((r) => (
                  <div key={r.id} className="p-3 bg-[#FAF9F7] border border-[#E6D5C3] rounded-2xl flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-mono font-bold text-[#3E2723]">{r.orderCode}</span> ·{' '}
                      <strong className="text-[#8B5E34]">₹{Math.round(r.amountPaise / 100).toLocaleString('en-IN')}</strong>
                      <p className="text-[11px] text-[#8C7355]">{r.reason}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-white border border-[#E6D5C3]">
                        {translateRefundStatus(r.status, language)}
                      </span>
                      {r.status === 'Refund Pending' && (
                        <button
                          type="button"
                          onClick={() => handleProcessRefund(r.id)}
                          className="px-3 py-1 text-[11px] font-bold text-white bg-[#8B5E34] hover:bg-[#734B26] rounded-lg cursor-pointer"
                        >
                          {language === 'hi' ? 'रिफंड पूर्ण चिह्नित करें' : 'Mark Refunded'}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Audit Logs */}
          {auditLogs.length > 0 && (
            <div className="p-6 bg-white border border-[#E6D5C3] rounded-3xl shadow-xs space-y-3">
              <h3 className="text-sm font-bold font-serif text-[#3E2723] flex items-center gap-2">
                <FileText className="w-4 h-4 text-[#8B5E34]" />{' '}
                {language === 'hi' ? 'हाल के भुगतान ऑडिट लॉग' : 'Recent Payment Audit Logs'}
              </h3>
              <div className="max-h-56 overflow-y-auto space-y-1.5 text-[11px]">
                {auditLogs.slice(0, 20).map((log) => (
                  <div key={log.id} className="p-2 bg-[#FAF9F7] border border-[#E6D5C3] rounded-xl flex justify-between gap-2">
                    <span className="font-mono font-bold text-[#3E2723]">{log.action}</span>
                    <span className="text-[#8C7355]">{new Date(log.createdAt).toLocaleTimeString(language === 'hi' ? 'hi-IN' : 'en-IN')}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: SEARCHABLE PRODUCT ID REGISTRY */}
      {activeAdminTab === 'catalog' && (
        <div className="p-6 bg-white border border-[#E6D5C3] rounded-3xl shadow-xs space-y-4">
          <h3 className="text-base font-bold font-serif text-[#3E2723] flex items-center gap-2 border-b border-[#E6D5C3] pb-3">
            <Package className="w-4 h-4 text-[#8B5E34]" />{' '}
            {language === 'hi' ? 'स्थायी उत्पाद ID रजिस्ट्री (KK-ART)' : 'Permanent Product ID Registry (KK-ART)'}
          </h3>

          {filteredProducts.length === 0 ? (
            <p className="text-xs text-[#8C7355] py-8 text-center">
              {language === 'hi' ? 'कैटलॉग में कोई मिलता-जुलता उत्पाद नहीं मिला।' : 'No matching products found in catalog.'}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-[#E6D5C3] text-[#8C7355] uppercase text-[10px]">
                    <th className="pb-3 font-bold">{language === 'hi' ? 'उत्पाद ID' : 'Product ID'}</th>
                    <th className="pb-3 font-bold">{language === 'hi' ? 'उत्पाद का नाम' : 'Product Name'}</th>
                    <th className="pb-3 font-bold">{language === 'hi' ? 'श्रेणी' : 'Category'}</th>
                    <th className="pb-3 font-bold">{language === 'hi' ? 'कारीगर' : 'Artisan'}</th>
                    <th className="pb-3 font-bold">{language === 'hi' ? 'मूल्य' : 'Price'}</th>
                    <th className="pb-3 font-bold">{language === 'hi' ? 'स्टॉक / स्थिति' : 'Stock / Status'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6D5C3]">
                  {filteredProducts.map((p) => (
                    <tr key={p.id} className="hover:bg-[#FAF9F7]/70">
                      <td className="py-3 font-mono font-bold text-[#8B5E34]">{p.productCode || p.id}</td>
                      <td className="py-3 font-bold text-[#3E2723]">{p.name}</td>
                      <td className="py-3 text-[#6D5843]">{translateCategory(p.category, language)}</td>
                      <td className="py-3 text-[#6D5843]">{p.artisanName}</td>
                      <td className="py-3 font-bold text-[#3E2723]">₹{(Number(p.price) || 0).toLocaleString('en-IN')}</td>
                      <td className="py-3">
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#FAF9F7] border border-[#E6D5C3]">
                          {p.madeToOrder
                            ? language === 'hi'
                              ? `ऑर्डर पर निर्मित (~${p.estimatedPrepHours || 72} घंटे)`
                              : `Made-to-Order (~${p.estimatedPrepHours || 72}h)`
                            : language === 'hi'
                            ? `${Math.max(0, (p.quantity || 0) - (p.reservedQuantity || 0))}/${p.quantity} उपलब्ध (${p.reservedQuantity || 0} आरक्षित)`
                            : `${Math.max(0, (p.quantity || 0) - (p.reservedQuantity || 0))}/${p.quantity} avail (${p.reservedQuantity || 0} res)`}{' '}
                          ·{' '}
                          {language === 'hi'
                            ? p.status === 'published'
                              ? 'प्रकाशित'
                              : p.status === 'draft'
                              ? 'ड्राफ्ट'
                              : p.status
                            : p.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
