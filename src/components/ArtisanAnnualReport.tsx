import React, { useState, useMemo } from 'react';
import { ArtisanProfile, Product, Order, ProductReview } from '../types';
import { useLanguage } from '../context/LanguageContext';
import { translateCategory } from '../data/translations';
import {
  Award,
  Calendar,
  Package,
  Printer,
  CheckCircle2,
  Sparkles,
  MapPin,
  Star,
  ShieldCheck,
  Clock,
  ArrowUpRight,
  BarChart3,
  Eye,
  X,
  Loader2,
  AlertCircle,
} from 'lucide-react';

interface ArtisanAnnualReportProps {
  profile: ArtisanProfile;
  products: Product[];
  orders: Order[];
  reviews?: ProductReview[];
  onEditProfile?: () => void;
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_NAMES_HI = ['जन', 'फर', 'मार्च', 'अप्रै', 'मई', 'जून', 'जुला', 'अग', 'सितं', 'अक्टू', 'नवं', 'दिसं'];
const QUARTER_LABELS = ['Q1 (Jan-Mar)', 'Q2 (Apr-Jun)', 'Q3 (Jul-Sep)', 'Q4 (Oct-Dec)'];
const QUARTER_LABELS_HI = ['तिमाही 1 (जन-मार्च)', 'तिमाही 2 (अप्रै-जून)', 'तिमाही 3 (जुला-सितं)', 'तिमाही 4 (अक्टू-दिसं)'];

export const ArtisanAnnualReport: React.FC<ArtisanAnnualReportProps> = ({
  profile,
  products,
  orders,
  reviews = [],
  onEditProfile,
}) => {
  const { language } = useLanguage();
  const [selectedYear, setSelectedYear] = useState<'2026' | '2025' | '2024'>('2026');
  const [progressionMode, setProgressionMode] = useState<'monthly' | 'quarterly'>('monthly');
  const [showCertificateModal, setShowCertificateModal] = useState(false);

  // AI Business Insights state
  const [aiInsights, setAiInsights] = useState<string[] | null>(null);
  const [aiInsightsLoading, setAiInsightsLoading] = useState(false);
  const [aiInsightsError, setAiInsightsError] = useState<string | null>(null);

  const analytics = useMemo(() => {
    const myProducts = products.filter(
      (p) => p.artisanId === profile.id || p.artisanName === profile.name
    );
    const myProductIds = new Set(myProducts.map((p) => p.id));
    const productById = new Map(myProducts.map((p) => [p.id, p]));

    const targetYearNum = parseInt(selectedYear, 10);

    interface AttributedOrder {
      order: Order;
      createdDate: Date;
      monthIndex: number; // 0..11
      quarterIndex: number; // 0..3
      lineRevenue: number;
      units: number;
      items: Order['items'];
      isCancelledOrFailed: boolean;
      isRefunded: boolean;
      isVerifiedPaid: boolean;
      isPendingOrCod: boolean;
    }

    const yearOrders: AttributedOrder[] = [];

    for (const order of orders) {
      const artisanItems = (order.items || []).filter(
        (i) =>
          i.artisanId === profile.id ||
          i.artisanName === profile.name ||
          myProductIds.has(i.productId)
      );
      if (artisanItems.length === 0) continue;

      const createdDate = new Date(order.createdAt || Date.now());
      if (createdDate.getFullYear() !== targetYearNum) continue;

      const lineRevenue = artisanItems.reduce((sum, i) => {
        if (typeof i.lineTotalPaise === 'number' && i.lineTotalPaise >= 0) {
          return sum + i.lineTotalPaise / 100;
        }
        return sum + (Number(i.price) || 0) * (Number(i.qty) || 1);
      }, 0);

      const units = artisanItems.reduce((sum, i) => sum + (Number(i.qty) || 1), 0);
      const isCancelledOrFailed =
        order.status === 'Cancelled' ||
        order.paymentStatus === 'Failed' ||
        order.paymentStatus === 'Cancelled';
      const isRefunded =
        order.status === 'Returned & Refunded' ||
        order.paymentStatus === 'Refunded' ||
        order.refundStatus === 'Refunded';
      const isVerifiedPaid = !isCancelledOrFailed && !isRefunded && order.paymentStatus === 'Successful';
      const isPendingOrCod = !isCancelledOrFailed && !isRefunded && !isVerifiedPaid;

      const monthIndex = createdDate.getMonth();
      const quarterIndex = Math.floor(monthIndex / 3);

      yearOrders.push({
        order,
        createdDate,
        monthIndex,
        quarterIndex,
        lineRevenue,
        units,
        items: artisanItems,
        isCancelledOrFailed,
        isRefunded,
        isVerifiedPaid,
        isPendingOrCod,
      });
    }

    // Core totals
    let grossOrderValue = 0;
    let verifiedPaidRevenue = 0;
    let pendingCodRevenue = 0;
    let refundedAmount = 0;
    let totalOrders = yearOrders.length;
    let deliveredOrders = 0;
    let pendingOrders = 0;
    let cancelledRefundedOrders = 0;
    let unitsSold = 0;

    const productSales = new Map<string, { name: string; units: number; revenue: number }>();
    const categorySales = new Map<string, number>();
    const statesSet = new Set<string>();

    for (const entry of yearOrders) {
      if (entry.isCancelledOrFailed || entry.isRefunded) {
        cancelledRefundedOrders += 1;
        if (entry.isRefunded) {
          refundedAmount += entry.lineRevenue;
        }
        continue;
      }

      grossOrderValue += entry.lineRevenue;
      unitsSold += entry.units;

      if (entry.isVerifiedPaid) {
        verifiedPaidRevenue += entry.lineRevenue;
      } else if (entry.isPendingOrCod) {
        pendingCodRevenue += entry.lineRevenue;
      }

      if (entry.order.status === 'Delivered') {
        deliveredOrders += 1;
      } else {
        pendingOrders += 1;
      }

      const st = entry.order.shippingDetails?.state?.trim();
      if (st) statesSet.add(st);

      for (const item of entry.items) {
        const rev =
          typeof item.lineTotalPaise === 'number'
            ? item.lineTotalPaise / 100
            : (Number(item.price) || 0) * (Number(item.qty) || 1);
        const qty = Number(item.qty) || 1;
        const existing = productSales.get(item.productId) || {
          name: item.name,
          units: 0,
          revenue: 0,
        };
        existing.units += qty;
        existing.revenue += rev;
        productSales.set(item.productId, existing);

        const cat = item.category || productById.get(item.productId)?.category || 'Handicrafts';
        categorySales.set(cat, (categorySales.get(cat) || 0) + rev);
      }
    }

    const activeOrdersCount = totalOrders - cancelledRefundedOrders;
    const netEarnedRevenue = Math.max(0, verifiedPaidRevenue);
    const averageOrderValue = activeOrdersCount > 0 ? Math.round(grossOrderValue / activeOrdersCount) : 0;
    const zeroCommissionSaved = Math.round(verifiedPaidRevenue * 0.18);

    // Best-selling product & category
    const sortedProducts = Array.from(productSales.values()).sort(
      (a, b) => b.revenue - a.revenue || b.units - a.units
    );
    const bestSellingProduct = sortedProducts[0]?.name || 'No sales yet';

    const sortedCategories = Array.from(categorySales.entries()).sort((a, b) => b[1] - a[1]);
    const bestCategory = sortedCategories[0]?.[0] || 'No sales yet';

    // Product views & conversion
    const totalProductViews = myProducts.reduce((sum, p) => sum + (Number(p.views) || 0), 0);
    const conversionRate =
      totalProductViews > 0 ? ((activeOrdersCount / totalProductViews) * 100).toFixed(1) : null;

    // Customer Reviews
    const myReviews = reviews.filter((r) => myProductIds.has(r.productId));
    const avgRating =
      myReviews.length > 0
        ? Math.round((myReviews.reduce((s, r) => s + r.rating, 0) / myReviews.length) * 10) / 10
        : null;

    // Build Monthly breakdown (Jan–Dec)
    const monthlyRows = MONTH_NAMES.map((label, idx) => {
      const bucket = yearOrders.filter((o) => o.monthIndex === idx);
      let gross = 0;
      let paid = 0;
      let pending = 0;
      let refunded = 0;
      let units = 0;
      let activeCount = 0;
      const topMap = new Map<string, number>();

      for (const e of bucket) {
        if (e.isCancelledOrFailed || e.isRefunded) {
          if (e.isRefunded) refunded += e.lineRevenue;
          continue;
        }
        activeCount += 1;
        gross += e.lineRevenue;
        units += e.units;
        if (e.isVerifiedPaid) paid += e.lineRevenue;
        else pending += e.lineRevenue;
        for (const it of e.items) {
          const r =
            typeof it.lineTotalPaise === 'number'
              ? it.lineTotalPaise / 100
              : (Number(it.price) || 0) * (Number(it.qty) || 1);
          topMap.set(it.name, (topMap.get(it.name) || 0) + r);
        }
      }
      const topProd =
        Array.from(topMap.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || '—';

      return {
        label,
        orders: activeCount,
        totalPeriodOrders: bucket.length,
        units,
        gross,
        paid,
        pending,
        refunded,
        topProduct: topProd,
      };
    });

    // Build Quarterly breakdown (Q1–Q4)
    const quarterlyRows = QUARTER_LABELS.map((label, qIdx) => {
      const slice = monthlyRows.slice(qIdx * 3, qIdx * 3 + 3);
      const bucket = yearOrders.filter((o) => o.quarterIndex === qIdx);
      const topMap = new Map<string, number>();
      for (const e of bucket) {
        if (e.isCancelledOrFailed || e.isRefunded) continue;
        for (const it of e.items) {
          const r =
            typeof it.lineTotalPaise === 'number'
              ? it.lineTotalPaise / 100
              : (Number(it.price) || 0) * (Number(it.qty) || 1);
          topMap.set(it.name, (topMap.get(it.name) || 0) + r);
        }
      }
      const topProd =
        Array.from(topMap.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || '—';

      return {
        label,
        orders: slice.reduce((s, r) => s + r.orders, 0),
        totalPeriodOrders: slice.reduce((s, r) => s + r.totalPeriodOrders, 0),
        units: slice.reduce((s, r) => s + r.units, 0),
        gross: slice.reduce((s, r) => s + r.gross, 0),
        paid: slice.reduce((s, r) => s + r.paid, 0),
        pending: slice.reduce((s, r) => s + r.pending, 0),
        refunded: slice.reduce((s, r) => s + r.refunded, 0),
        topProduct: topProd,
      };
    });

    // MoM & QoQ growth
    const calcGrowth = (rows: typeof monthlyRows): string => {
      const nonZeroIndices = rows
        .map((r, i) => ({ gross: r.gross, i }))
        .filter((x) => x.gross > 0);
      if (nonZeroIndices.length < 2) return 'N/A (No prior period)';
      const last = nonZeroIndices[nonZeroIndices.length - 1];
      const prev = nonZeroIndices[nonZeroIndices.length - 2];
      if (prev.gross <= 0) return 'N/A';
      const pct = ((last.gross - prev.gross) / prev.gross) * 100;
      return `${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%`;
    };

    const momGrowth = calcGrowth(monthlyRows);
    const qoqGrowth = calcGrowth(quarterlyRows);

    // Real guild progression score based on products, delivered orders, and experience
    const guildScore = Math.min(
      100,
      Math.round(
        Math.min(30, profile.experienceYears * 2) +
          Math.min(30, myProducts.filter((p) => p.status === 'published').length * 6) +
          Math.min(40, deliveredOrders * 8)
      )
    );

    const deliveryCompletionRate =
      activeOrdersCount > 0 ? Math.round((deliveredOrders / activeOrdersCount) * 100) : null;

    return {
      myProducts,
      totalOrders,
      activeOrdersCount,
      deliveredOrders,
      pendingOrders,
      cancelledRefundedOrders,
      unitsSold,
      grossOrderValue,
      verifiedPaidRevenue,
      pendingCodRevenue,
      refundedAmount,
      netEarnedRevenue,
      averageOrderValue,
      zeroCommissionSaved,
      bestSellingProduct,
      bestCategory,
      totalProductViews,
      conversionRate,
      avgRating,
      reviewsCount: myReviews.length,
      statesList: Array.from(statesSet),
      monthlyRows,
      quarterlyRows,
      momGrowth,
      qoqGrowth,
      guildScore,
      deliveryCompletionRate,
    };
  }, [profile, products, orders, reviews, selectedYear]);

  const activeRows =
    progressionMode === 'monthly' ? analytics.monthlyRows : analytics.quarterlyRows;
  const maxBarValue = Math.max(
    1,
    ...activeRows.map((r) => Math.max(r.gross, r.paid + r.pending))
  );

  const handleGenerateInsights = async () => {
    setAiInsightsLoading(true);
    setAiInsightsError(null);
    try {
      const res = await fetch('/api/gemini/insights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          analyticsMetrics: {
            year: selectedYear,
            grossOrderValue: analytics.grossOrderValue,
            verifiedPaidRevenue: analytics.verifiedPaidRevenue,
            pendingCodRevenue: analytics.pendingCodRevenue,
            refundedAmount: analytics.refundedAmount,
            activeOrdersCount: analytics.activeOrdersCount,
            deliveredOrders: analytics.deliveredOrders,
            pendingOrders: analytics.pendingOrders,
            cancelledRefundedOrders: analytics.cancelledRefundedOrders,
            averageOrderValue: analytics.averageOrderValue,
            bestSellingProduct: analytics.bestSellingProduct,
            bestCategory: analytics.bestCategory,
            totalProductViews: analytics.totalProductViews,
            conversionRate: analytics.conversionRate,
            momGrowth: analytics.momGrowth,
            qoqGrowth: analytics.qoqGrowth,
            reviewsCount: analytics.reviewsCount,
            avgRating: analytics.avgRating,
          },
          catalogSummary: analytics.myProducts.map((p) => ({
            name: p.name,
            category: p.category,
            price: p.price,
            quantity: p.quantity,
            views: p.views,
            sold: p.sold,
          })),
          language,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAiInsightsError(
          data.error ||
            (language === 'hi'
              ? 'अभी AI अंतर्दृष्टि उत्पन्न नहीं हो सकी। कृपया GEMINI_API_KEY सेटिंग जांचें।'
              : 'Could not generate AI insights right now. Ensure GEMINI_API_KEY is configured.')
        );
        return;
      }
      setAiInsights(Array.isArray(data.insights) ? data.insights : []);
    } catch (err: any) {
      setAiInsightsError(
        err?.message ||
          (language === 'hi'
            ? 'AI व्यावसायिक अंतर्दृष्टि प्राप्त करने में विफल।'
            : 'Failed to fetch AI business insights.')
      );
    } finally {
      setAiInsightsLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Bar & Year Switcher */}
      <div className="p-6 bg-white border border-[#E6D5C3] rounded-3xl shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs uppercase tracking-wider font-bold text-[#8B5E34] flex items-center gap-1.5">
              <BarChart3 className="w-4 h-4" />
              {language === 'hi'
                ? 'वार्षिक प्रगति एवं वास्तविक आय रिपोर्ट'
                : 'Artisan Annual Progress & Performance Report'}
            </span>
            <span className="text-[10px] font-bold bg-[#FAF9F7] text-[#8B5E34] border border-[#E6D5C3] px-2.5 py-0.5 rounded-full">
              {language === 'hi' ? 'लाइव लेजर' : 'Live Ledger'}
            </span>
          </div>
          <h2 className="text-2xl font-bold font-serif text-[#3E2723] mt-1">
            {profile.name} — {selectedYear} {language === 'hi' ? 'वार्षिक समीक्षा' : 'Craft Ledger'}
          </h2>
          <p className="text-xs text-[#8C7355] mt-0.5">
            {language === 'hi'
              ? `कुल अनुभव: ${profile.experienceYears} वर्ष · वास्तविक ऑर्डर और सत्यापित भुगतान आधारित विश्लेषण।`
              : `${profile.experienceYears} Years Craft Heritage · Computed strictly from your attributed orders, verified payments, and catalog views.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center p-1 bg-[#FAF9F7] border border-[#E6D5C3] rounded-2xl text-xs font-bold">
            {(['2026', '2025', '2024'] as const).map((yr) => (
              <button
                key={yr}
                type="button"
                onClick={() => setSelectedYear(yr)}
                className={`px-3.5 py-1.5 rounded-xl transition-all ${
                  selectedYear === yr
                    ? 'bg-[#8B5E34] text-white shadow-2xs'
                    : 'text-[#6D5843] hover:text-[#3E2723]'
                }`}
              >
                {yr}
              </button>
            ))}
          </div>

          {onEditProfile && (
            <button
              type="button"
              onClick={onEditProfile}
              className="px-4 py-2 text-xs font-bold text-[#8B5E34] bg-[#FAF9F7] hover:bg-[#F5F1EE] border border-[#E6D5C3] rounded-xl flex items-center gap-1.5 transition-colors shadow-2xs"
            >
              <Sparkles className="w-4 h-4 text-[#8B5E34]" />
              {language === 'hi' ? 'प्रोफ़ाइल विवरण संपादित करें' : 'Edit Profile'}
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowCertificateModal(true)}
            className="px-4 py-2 text-xs font-bold text-[#8B5E34] bg-[#FAF9F7] hover:bg-[#F5F1EE] border border-[#E6D5C3] rounded-xl flex items-center gap-1.5 transition-colors shadow-2xs"
          >
            <Award className="w-4 h-4 text-[#8B5E34]" />
            {language === 'hi' ? 'प्रमाणपत्र देखें' : 'View Certificate'}
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="px-4 py-2 text-xs font-bold text-white bg-[#8B5E34] hover:bg-[#734B26] rounded-xl flex items-center gap-1.5 transition-colors shadow-xs"
          >
            <Printer className="w-4 h-4" />
            {language === 'hi' ? 'रिपोर्ट प्रिंट / डाउनलोड' : 'Print / Export Report'}
          </button>
        </div>
      </div>

      {/* Master Craftsman Progress Card (Dynamic Real Score) */}
      <div className="p-6 bg-gradient-to-r from-[#3E2723] via-[#5C381E] to-[#8B5E34] text-white rounded-3xl shadow-md space-y-4 border border-[#E6D5C3]/20">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-white/10 flex items-center justify-center text-xl font-bold border border-white/20">
              🏅
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs uppercase tracking-wider font-bold text-[#E6D5C3]">
                  {language === 'hi' ? 'शिल्पकार श्रेणी स्तर' : 'Craft Guild Progress'}
                </span>
                <span className="text-[10px] bg-[#E6D5C3] text-[#3E2723] font-bold px-2 py-0.5 rounded-full">
                  {analytics.deliveredOrders >= 10
                    ? language === 'hi'
                      ? 'मास्टर कारीगर'
                      : 'Master Artisan'
                    : analytics.myProducts.length > 0
                    ? language === 'hi'
                      ? 'सक्रिय गिल्ड सदस्य'
                      : 'Active Guild Member'
                    : language === 'hi'
                    ? 'प्रारंभिक कारीगर'
                    : 'Onboarding Artisan'}
                </span>
              </div>
              <h3 className="text-lg font-bold font-serif text-white">
                {language === 'hi'
                  ? 'प्रत्यक्ष बाज़ार प्रदर्शन एवं शिल्प प्रगति'
                  : 'Direct Marketplace Presence & Fulfillment Progress'}
              </h3>
            </div>
          </div>

          <div className="text-right">
            <span className="text-2xl font-bold font-serif text-[#E6D5C3]">{analytics.guildScore}%</span>
            <span className="text-xs text-[#F5F1EE]/80 block">
              {language === 'hi'
                ? `${analytics.deliveredOrders} डिलीवर · ${analytics.myProducts.filter((p) => p.status === 'published').length} लाइव लिस्टिंग`
                : `${analytics.deliveredOrders} delivered · ${analytics.myProducts.filter((p) => p.status === 'published').length} live listings`}
            </span>
          </div>
        </div>

        <div className="w-full bg-black/30 rounded-full h-3.5 p-0.5 border border-white/20">
          <div
            className="bg-gradient-to-r from-[#E6D5C3] to-white h-full rounded-full transition-all duration-500 shadow-sm"
            style={{ width: `${analytics.guildScore}%` }}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between text-xs text-[#F5F1EE]/90 pt-1 gap-2">
          <span>
            ✓ {profile.experienceYears} {language === 'hi' ? 'वर्ष शिल्प अनुभव' : 'Years Craft Experience'}
          </span>
          <span>
            ✓ {language === 'hi' ? 'UPI पंजीकरण:' : 'UPI Registry:'}{' '}
            {profile.upiId || (language === 'hi' ? 'कॉन्फ़िगर नहीं' : 'Not Configured')}
          </span>
          <span>
            ✓ {language === 'hi' ? 'शीर्ष श्रेणी:' : 'Best Category:'}{' '}
            {analytics.bestCategory === 'No sales yet'
              ? language === 'hi'
                ? 'अभी कोई बिक्री नहीं'
                : 'No sales yet'
              : translateCategory(analytics.bestCategory, language)}
          </span>
          <span>
            ✓ {language === 'hi' ? 'शीर्ष उत्पाद:' : 'Best Seller:'}{' '}
            {analytics.bestSellingProduct === 'No sales yet'
              ? language === 'hi'
                ? 'अभी कोई बिक्री नहीं'
                : 'No sales yet'
              : analytics.bestSellingProduct}
          </span>
        </div>
      </div>

      {/* 6 Real Key Performance Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {/* Metric 1: Verified Net Revenue vs Gross & Pending/COD */}
        <div className="p-5 bg-white border border-[#E6D5C3] rounded-3xl shadow-xs space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs text-[#8C7355] font-medium">
              {language === 'hi' ? 'सत्यापित शुद्ध आय (Verified Paid)' : 'Net Verified Paid Revenue'}
            </span>
            <span className="text-[11px] font-bold text-[#8B5E34] bg-[#FAF6F0] px-2 py-0.5 rounded-md border border-[#E6D5C3] flex items-center gap-0.5">
              <ArrowUpRight className="w-3.5 h-3.5" /> {language === 'hi' ? 'मासिक:' : 'MoM:'}{' '}
              {analytics.momGrowth.startsWith('N/A')
                ? language === 'hi'
                  ? 'उपलब्ध नहीं'
                  : analytics.momGrowth
                : analytics.momGrowth}
            </span>
          </div>
          <div className="text-3xl font-bold font-serif text-[#3E2723]">
            ₹{analytics.netEarnedRevenue.toLocaleString('en-IN')}
          </div>
          <div className="text-[11px] text-[#6D5843] border-t border-[#FAF9F7] pt-2 space-y-0.5">
            <p className="flex justify-between">
              <span>{language === 'hi' ? 'कुल सक्रिय ऑर्डर:' : 'Gross Active Orders:'}</span>
              <strong>₹{analytics.grossOrderValue.toLocaleString('en-IN')}</strong>
            </p>
            <p className="flex justify-between">
              <span>{language === 'hi' ? 'लंबित / COD निपटान शेष:' : 'Pending / COD Awaiting Settlement:'}</span>
              <strong className="text-amber-700">₹{analytics.pendingCodRevenue.toLocaleString('en-IN')}</strong>
            </p>
            <p className="flex justify-between">
              <span>{language === 'hi' ? 'रिफंड राशि:' : 'Refunded:'}</span>
              <strong className="text-red-700">₹{analytics.refundedAmount.toLocaleString('en-IN')}</strong>
            </p>
          </div>
        </div>

        {/* Metric 2: Orders Fulfilled & Order Breakdown */}
        <div className="p-5 bg-white border border-[#E6D5C3] rounded-3xl shadow-xs space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs text-[#8C7355] font-medium">
              {language === 'hi' ? 'ऑर्डर विवरण एवं पूर्ति' : 'Orders & Fulfillment Breakdown'}
            </span>
            <Package className="w-4 h-4 text-[#8B5E34]" />
          </div>
          <div className="text-3xl font-bold font-serif text-[#3E2723]">
            {analytics.totalOrders}{' '}
            <span className="text-sm font-sans font-normal text-[#8C7355]">
              {language === 'hi' ? `ऑर्डर (${analytics.unitsSold} इकाई)` : `orders (${analytics.unitsSold} units)`}
            </span>
          </div>
          <div className="text-[11px] text-[#6D5843] border-t border-[#FAF9F7] pt-2 space-y-0.5">
            <p className="flex justify-between">
              <span>{language === 'hi' ? 'डिलीवर / पूर्ण:' : 'Delivered / Completed:'}</span>
              <strong className="text-emerald-700">
                {analytics.deliveredOrders}
                {analytics.deliveryCompletionRate !== null ? ` (${analytics.deliveryCompletionRate}%)` : ''}
              </strong>
            </p>
            <p className="flex justify-between">
              <span>{language === 'hi' ? 'प्रगति पर / लंबित:' : 'In Progress / Pending:'}</span>
              <strong className="text-amber-700">{analytics.pendingOrders}</strong>
            </p>
            <p className="flex justify-between">
              <span>{language === 'hi' ? 'रद्द / रिफंड:' : 'Cancelled / Refunded:'}</span>
              <strong className="text-red-700">{analytics.cancelledRefundedOrders}</strong>
            </p>
          </div>
        </div>

        {/* Metric 3: AOV & Zero-Commission Savings */}
        <div className="p-5 bg-white border border-[#E6D5C3] rounded-3xl shadow-xs space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs text-[#8C7355] font-medium">
              {language === 'hi' ? 'औसत ऑर्डर मूल्य (AOV)' : 'Average Order Value (AOV)'}
            </span>
            <ShieldCheck className="w-4 h-4 text-[#8B5E34]" />
          </div>
          <div className="text-3xl font-bold font-serif text-[#3E2723]">
            ₹{analytics.averageOrderValue.toLocaleString('en-IN')}
          </div>
          <div className="text-[11px] text-[#6D5843] border-t border-[#FAF9F7] pt-2 space-y-0.5">
            <p className="flex justify-between">
              <span>{language === 'hi' ? 'तिमाही राजस्व वृद्धि:' : 'QoQ Revenue Growth:'}</span>
              <strong>
                {analytics.qoqGrowth.startsWith('N/A')
                  ? language === 'hi'
                    ? 'उपलब्ध नहीं'
                    : analytics.qoqGrowth
                  : analytics.qoqGrowth}
              </strong>
            </p>
            <p className="flex justify-between">
              <span>{language === 'hi' ? '0% शुल्क बचत (बनाम 18%):' : '0% Fee Saved (vs 18%):'}</span>
              <strong className="text-emerald-700">₹{analytics.zeroCommissionSaved.toLocaleString('en-IN')}</strong>
            </p>
          </div>
        </div>

        {/* Metric 4: Real Customer Satisfaction */}
        <div className="p-5 bg-white border border-[#E6D5C3] rounded-3xl shadow-xs space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs text-[#8C7355] font-medium">
              {language === 'hi' ? 'ग्राहक रेटिंग एवं समीक्षाएँ' : 'Verified Buyer Ratings'}
            </span>
            <Star className="w-4 h-4 fill-amber-400 text-amber-500" />
          </div>
          <div className="text-3xl font-bold font-serif text-[#3E2723]">
            {analytics.avgRating !== null ? (
              <>
                {analytics.avgRating.toFixed(1)}{' '}
                <span className="text-sm font-sans font-normal text-[#8C7355]">/ 5.0</span>
              </>
            ) : (
              <span className="text-xl text-[#8C7355]">
                {language === 'hi' ? 'अभी कोई समीक्षा नहीं' : 'No reviews yet'}
              </span>
            )}
          </div>
          <p className="text-[11px] text-[#8C7355] border-t border-[#FAF9F7] pt-2 flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#8B5E34]" />
            <span>
              {language === 'hi'
                ? `${analytics.reviewsCount} सत्यापित खरीदार समीक्षाएँ`
                : `${analytics.reviewsCount} verified purchase review${analytics.reviewsCount === 1 ? '' : 's'}`}
            </span>
          </p>
        </div>

        {/* Metric 5: Views & Conversion Rate */}
        <div className="p-5 bg-white border border-[#E6D5C3] rounded-3xl shadow-xs space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs text-[#8C7355] font-medium">
              {language === 'hi' ? 'कैटलॉग व्यूज़ व रूपांतरण' : 'Catalog Views & Conversion'}
            </span>
            <Eye className="w-4 h-4 text-[#8B5E34]" />
          </div>
          <div className="text-3xl font-bold font-serif text-[#3E2723]">
            {analytics.totalProductViews.toLocaleString('en-IN')}{' '}
            <span className="text-sm font-sans font-normal text-[#8C7355]">
              {language === 'hi' ? 'व्यूज़' : 'views'}
            </span>
          </div>
          <p className="text-[11px] text-[#8C7355] border-t border-[#FAF9F7] pt-2 flex items-center justify-between">
            <span>{language === 'hi' ? 'व्यू-से-ऑर्डर रूपांतरण:' : 'View-to-Order Conversion:'}</span>
            <strong className="text-[#3E2723]">
              {analytics.conversionRate !== null
                ? `${analytics.conversionRate}%`
                : language === 'hi'
                ? 'उपलब्ध नहीं'
                : 'N/A'}
            </strong>
          </p>
        </div>

        {/* Metric 6: Geographic Reach */}
        <div className="p-5 bg-white border border-[#E6D5C3] rounded-3xl shadow-xs space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs text-[#8C7355] font-medium">
              {language === 'hi' ? 'ग्राहक राज्य पहुंच' : 'States Reached'}
            </span>
            <MapPin className="w-4 h-4 text-[#8B5E34]" />
          </div>
          <div className="text-3xl font-bold font-serif text-[#3E2723]">
            {analytics.statesList.length}{' '}
            <span className="text-sm font-sans font-normal text-[#8C7355]">
              {language === 'hi' ? 'राज्य' : analytics.statesList.length === 1 ? 'State' : 'States'}
            </span>
          </div>
          <p className="text-[11px] text-[#8C7355] border-t border-[#FAF9F7] pt-2 truncate">
            {analytics.statesList.length > 0
              ? analytics.statesList.join(', ')
              : language === 'hi'
              ? 'इस वर्ष अभी तक कोई शिपमेंट गंतव्य दर्ज नहीं हुआ'
              : 'No shipped destinations recorded for this year yet'}
          </p>
        </div>
      </div>

      {/* UPGRADED SECTION: Monthly & Quarterly Revenue Progression */}
      <div className="p-6 bg-white border border-[#E6D5C3] rounded-3xl shadow-xs space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E6D5C3] pb-4">
          <div>
            <h3 className="text-base font-bold font-serif text-[#3E2723] flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#8B5E34]" />
              {language === 'hi'
                ? 'मासिक एवं त्रैमासिक वित्तीय विवरण'
                : 'Monthly & Quarterly Revenue Progression'}
            </h3>
            <p className="text-xs text-[#8C7355]">
              {language === 'hi'
                ? 'सत्यापित भुगतान, लंबित/COD और रिफंड सहित वास्तविक मासिक व त्रैमासिक प्रगति।'
                : 'Live line-item breakdown comparing Verified Paid, Pending/COD, and Refunded amounts.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Monthly vs Quarterly Switcher */}
            <div className="flex items-center p-1 bg-[#FAF9F7] border border-[#E6D5C3] rounded-xl text-xs font-bold">
              <button
                type="button"
                onClick={() => setProgressionMode('monthly')}
                className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${
                  progressionMode === 'monthly'
                    ? 'bg-[#8B5E34] text-white shadow-2xs'
                    : 'text-[#6D5843] hover:text-[#3E2723]'
                }`}
              >
                {language === 'hi' ? 'मासिक (जन–दिसं)' : 'Monthly (Jan–Dec)'}
              </button>
              <button
                type="button"
                onClick={() => setProgressionMode('quarterly')}
                className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${
                  progressionMode === 'quarterly'
                    ? 'bg-[#8B5E34] text-white shadow-2xs'
                    : 'text-[#6D5843] hover:text-[#3E2723]'
                }`}
              >
                {language === 'hi' ? 'त्रैमासिक (Q1–Q4)' : 'Quarterly (Q1–Q4)'}
              </button>
            </div>

            <button
              type="button"
              onClick={handleGenerateInsights}
              disabled={aiInsightsLoading}
              className="px-3.5 py-1.5 bg-[#FAF6F0] hover:bg-[#F5F1EE] text-[#8B5E34] border border-[#8B5E34]/40 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {aiInsightsLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>{language === 'hi' ? 'AI व्यावसायिक सुझाव पाएं' : 'Generate AI Insights'}</span>
            </button>
          </div>
        </div>

        {/* AI Business Insights Panel */}
        {aiInsightsError && (
          <div className="p-3 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-800 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{aiInsightsError}</span>
          </div>
        )}
        {aiInsights && aiInsights.length > 0 && (
          <div className="p-4 bg-[#FAF6F0] border border-[#E6D5C3] rounded-2xl space-y-2">
            <h4 className="text-xs font-bold text-[#8B5E34] flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />{' '}
              {language === 'hi'
                ? `AI व्यावसायिक अंतर्दृष्टि (${selectedYear} के आंकड़ों पर आधारित)`
                : `AI Business Insights (Based on Your ${selectedYear} Metrics)`}
            </h4>
            <ul className="space-y-1.5 text-xs text-[#3E2723]">
              {aiInsights.map((tip, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="font-bold text-[#8B5E34]">•</span>
                  <span>{tip}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Honest Empty State vs Progression Chart + Table */}
        {analytics.totalOrders === 0 ? (
          <div className="p-10 text-center bg-[#FAF9F7] border border-[#E6D5C3] rounded-2xl space-y-2">
            <Clock className="w-8 h-8 mx-auto text-[#8B5E34]/50" />
            <h4 className="text-sm font-bold font-serif text-[#3E2723]">
              {language === 'hi'
                ? `${selectedYear} में 0 ऑर्डर दर्ज हुए`
                : `0 orders recorded in ${selectedYear}`}
            </h4>
            <p className="text-xs text-[#8C7355] max-w-md mx-auto">
              {language === 'hi'
                ? `जब ग्राहक ${selectedYear} में आपके हस्तनिर्मित उत्पाद ऑर्डर करेंगे, तो मासिक और त्रैमासिक आय चार्ट स्वतः यहाँ दिखेंगे।`
                : `Once customers place orders for your handcrafted items in ${selectedYear}, monthly and quarterly revenue progression bars will automatically appear here.`}
            </p>
          </div>
        ) : (
          <>
            {/* Interactive Bar Progression Chart */}
            <div className="p-4 bg-[#FAF9F7] border border-[#E6D5C3] rounded-2xl space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#6D5843]">
                <span className="font-bold text-[#3E2723]">
                  {progressionMode === 'monthly'
                    ? language === 'hi'
                      ? 'मासिक राजस्व बार चार्ट'
                      : 'Monthly Revenue Bar Chart'
                    : language === 'hi'
                    ? 'त्रैमासिक राजस्व बार चार्ट'
                    : 'Quarterly Revenue Bar Chart'}
                </span>
                <div className="flex items-center gap-4">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#8B5E34]" />{' '}
                    {language === 'hi' ? 'सत्यापित भुगतान' : 'Verified Paid'}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#D8962B]" />{' '}
                    {language === 'hi' ? 'लंबित / COD' : 'Pending / COD'}
                  </span>
                </div>
              </div>

              <div
                className={`grid gap-2 items-end h-40 pt-4 ${
                  progressionMode === 'monthly' ? 'grid-cols-12' : 'grid-cols-4'
                }`}
              >
                {activeRows.map((row, idx) => {
                  const paidPct = Math.round((row.paid / maxBarValue) * 100);
                  const pendingPct = Math.round((row.pending / maxBarValue) * 100);
                  const displayLabel =
                    language === 'hi'
                      ? progressionMode === 'monthly'
                        ? MONTH_NAMES_HI[idx] || row.label
                        : QUARTER_LABELS_HI[idx] || row.label
                      : row.label;
                  return (
                    <div
                      key={row.label}
                      className="flex flex-col items-center justify-end h-full gap-1 group"
                      title={
                        language === 'hi'
                          ? `${displayLabel}: सत्यापित भुगतान ₹${row.paid.toLocaleString('en-IN')} | लंबित/COD ₹${row.pending.toLocaleString('en-IN')} | ${row.orders} ऑर्डर`
                          : `${row.label}: Verified Paid ₹${row.paid.toLocaleString('en-IN')} | Pending/COD ₹${row.pending.toLocaleString('en-IN')} | ${row.orders} orders`
                      }
                    >
                      <span className="text-[9px] font-bold text-[#3E2723] opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap">
                        ₹{row.gross.toLocaleString('en-IN')}
                      </span>
                      <div className="w-full max-w-[34px] flex-1 flex flex-col justify-end bg-white border border-[#E6D5C3] rounded-lg overflow-hidden p-0.5">
                        {row.pending > 0 && (
                          <div
                            className="w-full bg-[#D8962B] rounded-t-xs transition-all"
                            style={{ height: `${Math.max(4, pendingPct)}%` }}
                          />
                        )}
                        {row.paid > 0 && (
                          <div
                            className="w-full bg-[#8B5E34] rounded-b-xs transition-all"
                            style={{ height: `${Math.max(4, paidPct)}%` }}
                          />
                        )}
                      </div>
                      <span className="text-[10px] font-semibold text-[#6D5843] truncate max-w-full">
                        {progressionMode === 'monthly' ? displayLabel : displayLabel.split(' ')[0]}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Detailed Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-[#E6D5C3] text-[#8C7355] uppercase text-[10px]">
                    <th className="pb-3 font-bold">{language === 'hi' ? 'अवधि' : 'Period'}</th>
                    <th className="pb-3 font-bold">{language === 'hi' ? 'ऑर्डर' : 'Orders'}</th>
                    <th className="pb-3 font-bold">{language === 'hi' ? 'इकाई' : 'Units'}</th>
                    <th className="pb-3 font-bold">{language === 'hi' ? 'सत्यापित भुगतान' : 'Verified Paid'}</th>
                    <th className="pb-3 font-bold">{language === 'hi' ? 'लंबित / COD' : 'Pending / COD'}</th>
                    <th className="pb-3 font-bold">{language === 'hi' ? 'रिफंड' : 'Refunded'}</th>
                    <th className="pb-3 font-bold">{language === 'hi' ? 'शीर्ष उत्पाद' : 'Top Product'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6D5C3]">
                  {activeRows.map((row, idx) => {
                    const displayLabel =
                      language === 'hi'
                        ? progressionMode === 'monthly'
                          ? MONTH_NAMES_HI[idx] || row.label
                          : QUARTER_LABELS_HI[idx] || row.label
                        : row.label;
                    return (
                      <tr key={row.label} className="hover:bg-[#FAF9F7]/70 transition-colors">
                        <td className="py-3 font-bold text-[#3E2723]">{displayLabel}</td>
                        <td className="py-3 text-[#3E2723]">{row.orders}</td>
                        <td className="py-3 text-[#6D5843]">{row.units}</td>
                        <td className="py-3 font-bold font-serif text-[#8B5E34]">
                          ₹{row.paid.toLocaleString('en-IN')}
                        </td>
                        <td className="py-3 text-amber-700 font-semibold">
                          ₹{row.pending.toLocaleString('en-IN')}
                        </td>
                        <td className="py-3 text-red-700">
                          ₹{row.refunded.toLocaleString('en-IN')}
                        </td>
                        <td className="py-3 text-[#3E2723]">
                          {row.topProduct !== '—' ? (
                            <span className="bg-[#F5F1EE] text-[#8B5E34] font-medium px-2 py-0.5 rounded-md border border-[#E6D5C3]">
                              {row.topProduct}
                            </span>
                          ) : (
                            <span className="text-[#A68B6D]">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Real Milestones Card */}
      <div className="p-6 bg-white border border-[#E6D5C3] rounded-3xl shadow-xs space-y-4">
        <h3 className="text-base font-bold font-serif text-[#3E2723] flex items-center gap-2 border-b border-[#E6D5C3] pb-3">
          <Award className="w-4 h-4 text-[#8B5E34]" />
          {language === 'hi' ? 'सत्यापित शिल्पकार उपलब्धियां' : 'Verified Artisan Milestones'}
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="p-4 bg-[#FAF9F7] border border-[#E6D5C3] rounded-2xl flex items-start gap-3">
            <span className="w-9 h-9 rounded-xl bg-white border border-[#E6D5C3] flex items-center justify-center font-bold text-[#8B5E34]">
              ₹
            </span>
            <div>
              <h4 className="font-bold text-[#3E2723]">
                {language === 'hi' ? 'प्रत्यक्ष UPI शून्य-कमीशन रजिस्ट्री' : 'Direct UPI Zero-Commission Registry'}
              </h4>
              <p className="text-[11px] text-[#8C7355] mt-0.5">
                {profile.upiId
                  ? language === 'hi'
                    ? `सक्रिय VPA: ${profile.upiId} · 18% बाज़ार शुल्क की तुलना में ₹${analytics.zeroCommissionSaved.toLocaleString('en-IN')} की बचत।`
                    : `Active VPA: ${profile.upiId} · ₹${analytics.zeroCommissionSaved.toLocaleString('en-IN')} saved vs 18% marketplace cut.`
                  : language === 'hi'
                  ? 'ग्राहकों से सीधे QR भुगतान पाने के लिए कारीगर प्रोफ़ाइल में अपना UPI VPA जोड़ें।'
                  : 'Add your UPI VPA in Artisan Profile Details to enable direct buyer QR payments.'}
              </p>
            </div>
          </div>

          <div className="p-4 bg-[#FAF9F7] border border-[#E6D5C3] rounded-2xl flex items-start gap-3">
            <span className="w-9 h-9 rounded-xl bg-white border border-[#E6D5C3] flex items-center justify-center font-bold text-[#8B5E34]">
              ★
            </span>
            <div>
              <h4 className="font-bold text-[#3E2723]">
                {language === 'hi' ? 'कैटलॉग एवं डिलीवरी रिकॉर्ड' : 'Catalog & Fulfillment Track Record'}
              </h4>
              <p className="text-[11px] text-[#8C7355] mt-0.5">
                {language === 'hi'
                  ? `${analytics.myProducts.length} उत्पाद सूचीबद्ध · ${analytics.statesList.length} राज्यों में ${analytics.deliveredOrders} ऑर्डर डिलीवर किए गए।`
                  : `${analytics.myProducts.length} products listed · ${analytics.deliveredOrders} orders delivered across ${analytics.statesList.length} state${analytics.statesList.length === 1 ? '' : 's'}.`}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Official Certificate Modal */}
      {showCertificateModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-8 border-4 border-[#8B5E34] shadow-2xl relative space-y-6">
            <button
              type="button"
              onClick={() => setShowCertificateModal(false)}
              className="absolute top-4 right-4 p-2 text-[#8C7355] hover:text-[#3E2723] bg-[#FAF9F7] rounded-full border border-[#E6D5C3]"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="text-center space-y-2 border-b-2 border-[#E6D5C3] pb-6">
              <div className="w-14 h-14 mx-auto rounded-full bg-[#8B5E34] text-white flex items-center justify-center text-2xl shadow-md">
                🏛️
              </div>
              <span className="text-[11px] uppercase tracking-widest font-bold text-[#8B5E34] block">
                {language === 'hi' ? 'कलाकृति मास्टर शिल्पकार गिल्ड रजिस्ट्री' : 'KalaKriti Master Craftsman Guild Registry'}
              </span>
              <h2 className="text-2xl font-bold font-serif text-[#3E2723]">
                {language === 'hi' ? 'शिल्प कौशल एवं आय सारांश प्रमाणपत्र' : 'Certificate of Craftsmanship & Ledger Summary'}
              </h2>
              <p className="text-xs text-[#8C7355]">
                {language === 'hi'
                  ? `सत्यापित प्लेटफ़ॉर्म सारांश · वर्ष ${selectedYear}`
                  : `Verified Platform Summary · Year ${selectedYear}`}
              </p>
            </div>

            <div className="text-center space-y-4 py-2">
              <p className="text-xs text-[#8C7355]">
                {language === 'hi' ? 'यह प्रमाणित किया जाता है कि' : 'This certifies that'}
              </p>
              <h3 className="text-3xl font-bold font-serif text-[#8B5E34]">{profile.name}</h3>
              <p className="text-xs text-[#3E2723] max-w-lg mx-auto leading-relaxed">
                {language === 'hi' ? (
                  <>
                    {profile.location} में <strong>{profile.experienceYears} वर्षों के अनुभव</strong> के साथ{' '}
                    <strong>{profile.craft}</strong> शिल्प का निर्माण करते हैं। वर्ष {selectedYear} में{' '}
                    <strong>{analytics.deliveredOrders} डिलीवर ऑर्डर</strong> ({analytics.activeOrdersCount} सक्रिय ऑर्डर में से) व{' '}
                    <strong>₹{analytics.netEarnedRevenue.toLocaleString('en-IN')}</strong> का सत्यापित भुगतान राजस्व दर्ज किया गया
                    {analytics.avgRating !== null
                      ? ` तथा ${analytics.reviewsCount} सत्यापित समीक्षाओं से ${analytics.avgRating.toFixed(1)}/5.0 रेटिंग प्राप्त हुई।`
                      : '।'}
                  </>
                ) : (
                  <>
                    practices <strong>{profile.craft}</strong> with{' '}
                    <strong>{profile.experienceYears} Years of Experience</strong> in {profile.location}. In{' '}
                    {selectedYear}, recorded <strong>{analytics.deliveredOrders} delivered orders</strong>{' '}
                    (out of {analytics.activeOrdersCount} active orders) with verified paid revenue of{' '}
                    <strong>₹{analytics.netEarnedRevenue.toLocaleString('en-IN')}</strong>
                    {analytics.avgRating !== null
                      ? ` and a ${analytics.avgRating.toFixed(1)}/5.0 rating from ${analytics.reviewsCount} verified reviews.`
                      : '.'}
                  </>
                )}
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-4 border-t border-[#E6D5C3]">
              <button
                type="button"
                onClick={() => window.print()}
                className="px-5 py-2 text-xs font-bold text-white bg-[#8B5E34] hover:bg-[#734B26] rounded-xl flex items-center gap-1.5 shadow-xs"
              >
                <Printer className="w-4 h-4" /> {language === 'hi' ? 'प्रमाणपत्र प्रिंट करें' : 'Print Certificate'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

