import React, { useState, useEffect, useMemo } from 'react';
import { Order, OrderStatus, ArtisanProfile, Product, AiFulfillmentMeta } from '../types';
import {
  Package,
  Truck,
  CheckCircle2,
  Phone,
  MapPin,
  Printer,
  User,
  MessageCircle,
  ExternalLink,
  Clock,
  RotateCcw,
  RefreshCw,
  AlertTriangle,
  ShieldCheck,
  Sparkles,
  Info,
  ArrowUpDown,
} from 'lucide-react';

interface ArtisanOrderManagementProps {
  orders: Order[];
  profile: ArtisanProfile;
  products?: Product[];
  onUpdateProfile?: (updated: ArtisanProfile) => void;
  onUpdateOrderStatus: (orderId: string, newStatus: OrderStatus, courierPartner?: string, note?: string, trackingId?: string) => void;
  onViewProduct?: (productId: string) => void;
}

export const ArtisanOrderManagement: React.FC<ArtisanOrderManagementProps> = ({
  orders,
  profile,
  products = [],
  onUpdateProfile,
  onUpdateOrderStatus,
  onViewProduct,
}) => {
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [filterStatus, setFilterStatus] = useState<string>('All');
  const [sortByPriority, setSortByPriority] = useState<boolean>(true);
  const [aiMetaMap, setAiMetaMap] = useState<Record<string, AiFulfillmentMeta>>({});
  const [dispatchModalOrder, setDispatchModalOrder] = useState<Order | null>(null);
  const [courierName, setCourierName] = useState('Manual Artisan Dispatch');
  const [trackingNumber, setTrackingNumber] = useState('');
  const [dispatchNote, setDispatchNote] = useState('');
  const [capacityInput, setCapacityInput] = useState<number>(profile.productionCapacity ?? 5);

  const autoAcceptEnabled = profile.autoAcceptOrders !== false;
  const ordersPaused = Boolean(profile.ordersPaused);

  const myProducts = useMemo(
    () => products.filter((p) => p.artisanId === profile.id || p.artisanName === profile.name),
    [products, profile.id, profile.name]
  );

  const totalReservedUnits = useMemo(
    () => myProducts.reduce((sum, p) => sum + (p.reservedQuantity || 0), 0),
    [myProducts]
  );

  const lowStockProducts = useMemo(
    () =>
      myProducts.filter((p) => {
        if (p.madeToOrder) return false;
        const available = Math.max(0, (p.quantity || 0) - (p.reservedQuantity || 0));
        return available <= 2;
      }),
    [myProducts]
  );

  const syncAutomationSettings = (patch: Partial<ArtisanProfile>) => {
    const updatedProfile: ArtisanProfile = { ...profile, ...patch };
    onUpdateProfile?.(updatedProfile);
    fetch('/api/artisan/automation-settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        artisanId: profile.id,
        autoAcceptOrders: updatedProfile.autoAcceptOrders !== false,
        ordersPaused: Boolean(updatedProfile.ordersPaused),
        artisanAvailable: updatedProfile.artisanAvailable !== false,
        productionCapacity: updatedProfile.productionCapacity ?? 5,
      }),
    }).catch(() => undefined);
  };

  // Filter orders relevant to this artisan
  const relevantOrders = useMemo(
    () =>
      orders.filter((o) =>
        (o.items || []).some(
          (item) =>
            item.artisanId === profile.id ||
            item.artisanName === profile.name ||
            products.some((p) => p.id === item.productId && (p.artisanId === profile.id || p.artisanName === profile.name))
        )
      ),
    [orders, profile.id, profile.name, products]
  );

  // Fetch AI Fulfillment Intelligence (Prep Time, Delay Risk, Priority)
  useEffect(() => {
    const activeToScore = relevantOrders.filter(
      (o) => o.status !== 'Delivered' && o.status !== 'Cancelled'
    );
    if (activeToScore.length === 0) return;

    let cancelled = false;
    fetch('/api/gemini/order-intelligence', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orders: activeToScore.slice(0, 15) }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data?.estimates) {
          setAiMetaMap((prev) => ({ ...prev, ...data.estimates }));
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [relevantOrders]);

  const pendingProductionOrdersCount = useMemo(
    () =>
      relevantOrders.filter(
        (o) =>
          o.items.some((i) => i.madeToOrder) &&
          ['Confirmed', 'Production Confirmed', 'Artisan Confirmation Required', 'Preparing', 'Ready for Dispatch'].includes(o.status)
      ).length,
    [relevantOrders]
  );

  const filteredOrders = useMemo(() => {
    const base = relevantOrders.filter((o) => {
      if (filterStatus === 'All') return true;
      if (filterStatus === 'Needs Confirmation') {
        return o.status === 'Artisan Confirmation Required' || o.status === 'Availability Check Pending';
      }
      if (filterStatus === 'Auto-Accepted') {
        return o.autoAccepted || o.status === 'Confirmed' || o.status === 'Production Confirmed';
      }
      if (filterStatus === 'Preparing') {
        return o.status === 'Preparing' || o.status === 'Ready for Dispatch' || o.status === 'Accepted by Artisan';
      }
      if (filterStatus === 'Availability Issue') {
        return o.status === 'Availability Issue';
      }
      if (filterStatus === 'Dispatched') {
        return o.status === 'Shipped' || o.status === 'Packed & Dispatched' || o.status === 'In Transit' || o.status === 'Out for Delivery';
      }
      if (filterStatus === 'Delivered') return o.status === 'Delivered';
      if (filterStatus === 'Returns/Exchanges') {
        return (
          o.status === 'Return Requested' ||
          o.status === 'Return In Transit' ||
          o.status === 'Returned & Refunded' ||
          o.status === 'Exchange Requested' ||
          o.status === 'Exchange In Progress' ||
          o.status === 'Exchanged'
        );
      }
      if (filterStatus === 'Cancelled') return o.status === 'Cancelled';
      return true;
    });

    if (!sortByPriority) return base;
    return [...base].sort((a, b) => {
      const scoreA = (aiMetaMap[a.id] || a.aiFulfillmentMeta)?.priorityScore || 0;
      const scoreB = (aiMetaMap[b.id] || b.aiFulfillmentMeta)?.priorityScore || 0;
      if (scoreB !== scoreA) return scoreB - scoreA;
      return b.createdAt - a.createdAt;
    });
  }, [relevantOrders, filterStatus, sortByPriority, aiMetaMap]);

  const handleOpenDispatch = (order: Order) => {
    setDispatchModalOrder(order);
    setTrackingNumber(order.trackingId || 'KKTRK' + Math.floor(Math.random() * 900000 + 100000));
    setCourierName(
      order.courierPartner && order.courierPartner !== 'Pending Availability Resolution'
        ? order.courierPartner
        : order.liveCourierEnabled
        ? 'BlueDart Live API'
        : 'India Post Speed Post (Auto-Assigned · Manual Tracking)'
    );
    setDispatchNote('Dispatched in secure tamper-proof packaging.');
  };

  const handleConfirmDispatch = () => {
    if (!dispatchModalOrder) return;
    onUpdateOrderStatus(
      dispatchModalOrder.id,
      'Shipped',
      courierName,
      `Courier: ${courierName} (Waybill: ${trackingNumber}). ${dispatchNote}`,
      trackingNumber
    );
    setDispatchModalOrder(null);
  };

  return (
    <div className="space-y-6">
      {/* Header & Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4 p-6 bg-white border border-[#E6D5C3] rounded-3xl shadow-xs">
        <div>
          <span className="text-xs uppercase tracking-wider font-bold text-[#8B5E34]">
            Artisan Order Fulfillment, AI Prioritization & Dispatch
          </span>
          <h2 className="text-2xl font-bold font-serif text-[#3E2723] mt-1">
            Customer Orders & Delivery Details
          </h2>
          <p className="text-xs text-[#8C7355]">
            View permanent KK-2026 Order IDs, AI preparation estimates, customer delivery details, and manual dispatch status updates.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSortByPriority((s) => !s)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold border flex items-center gap-1.5 transition-colors cursor-pointer ${
              sortByPriority
                ? 'bg-[#244238] text-white border-[#244238]'
                : 'bg-[#FAF9F7] text-[#3E2723] border-[#E6D5C3]'
            }`}
          >
            <ArrowUpDown className="w-3.5 h-3.5" />
            <span>{sortByPriority ? 'AI Priority Sorted' : 'Sort by AI Priority'}</span>
          </button>

          {/* Status Filter Tabs */}
          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[#FAF9F7] border border-[#E6D5C3] rounded-2xl text-xs font-semibold">
            {[
              'All',
              'Needs Confirmation',
              'Auto-Accepted',
              'Preparing',
              'Availability Issue',
              'Dispatched',
              'Delivered',
              'Returns/Exchanges',
              'Cancelled',
            ].map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setFilterStatus(status)}
                className={`px-3 py-1.5 rounded-xl transition-all ${
                  filterStatus === status
                    ? 'bg-[#8B5E34] text-white shadow-xs'
                    : 'text-[#8C7355] hover:text-[#3E2723] hover:bg-[#F5F1EE]'
                }`}
              >
                {status}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Workshop Automation Controls & Inventory Reservation Strip */}
      <div className="p-4 bg-white border border-[#E6D5C3] rounded-3xl shadow-xs flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 cursor-pointer font-semibold text-[#3E2723]">
            <input
              type="checkbox"
              checked={autoAcceptEnabled}
              onChange={(e) => syncAutomationSettings({ autoAcceptOrders: e.target.checked })}
              className="accent-[#8B5E34] w-4 h-4 cursor-pointer"
            />
            <span>Auto-Accept Eligible Orders</span>
          </label>

          <label className="flex items-center gap-2 cursor-pointer font-semibold text-[#3E2723]">
            <input
              type="checkbox"
              checked={ordersPaused}
              onChange={(e) => syncAutomationSettings({ ordersPaused: e.target.checked })}
              className="accent-red-700 w-4 h-4 cursor-pointer"
            />
            <span className={ordersPaused ? 'text-red-700 font-bold' : ''}>
              Pause Order Acceptance {ordersPaused ? '(Paused)' : ''}
            </span>
          </label>

          <div className="flex items-center gap-2">
            <span className="font-semibold text-[#6D5843]">Made-to-Order Capacity:</span>
            <input
              type="number"
              min={0}
              max={100}
              value={capacityInput}
              onChange={(e) => {
                const v = Math.max(0, parseInt(e.target.value, 10) || 0);
                setCapacityInput(v);
              }}
              onBlur={() => syncAutomationSettings({ productionCapacity: capacityInput })}
              className="w-16 px-2 py-1 bg-[#FAF9F7] border border-[#E6D5C3] rounded-lg font-mono font-bold text-[#3E2723]"
            />
            <button
              type="button"
              onClick={() => syncAutomationSettings({ productionCapacity: capacityInput })}
              className="px-2.5 py-1 bg-[#FAF9F7] hover:bg-[#F5F1EE] border border-[#E6D5C3] rounded-lg font-bold text-[#8B5E34] cursor-pointer"
            >
              Save
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="px-2.5 py-1 rounded-full bg-[#FAF6F0] border border-[#E6D5C3] font-bold text-[#3E2723]">
            Reserved Stock: {totalReservedUnits} units
          </span>
          <span className="px-2.5 py-1 rounded-full bg-[#FAF6F0] border border-[#E6D5C3] font-bold text-[#3E2723]">
            Pending Production: {pendingProductionOrdersCount}/{profile.productionCapacity ?? capacityInput}
          </span>
          {lowStockProducts.length > 0 && (
            <span className="px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 font-bold text-amber-900">
              ⚠️ {lowStockProducts.length} Low-Stock Listing{lowStockProducts.length === 1 ? '' : 's'}
            </span>
          )}
        </div>
      </div>

      {/* Honest Manual Courier Notice */}
      <div className="p-3.5 bg-[#FAF9F7] border border-[#E6D5C3] rounded-2xl text-xs text-[#6D5843] flex items-center gap-2">
        <Info className="w-4 h-4 text-[#8B5E34] shrink-0" />
        <span>
          <strong>Manual Courier Updates Active:</strong> Live external courier API integration is not configured — please update dispatch, waybill, and delivery statuses manually when handing parcels to your courier partner.
        </span>
      </div>

      {/* Orders List */}
      {filteredOrders.length === 0 ? (
        <div className="p-12 text-center bg-white border border-[#E6D5C3] rounded-3xl space-y-3">
          <Package className="w-12 h-12 text-[#A68B6D] mx-auto opacity-70" />
          <h3 className="text-lg font-bold font-serif text-[#3E2723]">No Customer Orders Found</h3>
          <p className="text-xs text-[#8C7355] max-w-md mx-auto">
            When a customer purchases one of your handmade products or requests a return/exchange, it will appear here immediately.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {filteredOrders.map((order) => {
            const aiMeta = aiMetaMap[order.id] || order.aiFulfillmentMeta;
            const isPaymentRisk =
              order.paymentStatus === 'Pending Verification' ||
              order.paymentStatus === 'Under Review' ||
              order.paymentStatus === 'Failed';

            return (
              <div
                key={order.id}
                className="p-6 bg-white border border-[#E6D5C3] rounded-3xl shadow-xs hover:border-[#8B5E34]/50 transition-all space-y-5"
              >
                {/* Order Card Top Banner */}
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E6D5C3]">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-[#F5F1EE] border border-[#E6D5C3] text-[#8B5E34] flex items-center justify-center font-bold">
                      <Package className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-sm text-[#3E2723]">
                          Order {order.orderCode || `#${order.trackingId}`}
                        </span>
                        <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                          order.status === 'Cancelled' || order.status === 'Availability Issue'
                            ? 'bg-red-100 text-red-800 border border-red-200'
                            : order.status === 'Artisan Confirmation Required' || order.status === 'Return Requested' || order.status === 'Return In Transit' || order.status === 'Returned & Refunded'
                            ? 'bg-amber-100 text-amber-800 border border-amber-200'
                            : order.status === 'Confirmed' || order.status === 'Production Confirmed'
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : order.status === 'Exchange Requested' || order.status === 'Exchange In Progress' || order.status === 'Exchanged'
                            ? 'bg-blue-100 text-blue-800 border border-blue-200'
                            : order.status === 'Delivered'
                            ? 'bg-[#F5F1EE] text-[#8B5E34] border border-[#E6D5C3]'
                            : 'bg-[#FAF9F7] text-[#8B5E34] border border-[#E6D5C3]'
                        }`}>
                          {order.status}
                        </span>
                        {order.autoAccepted && (
                          <span
                            title={
                              order.autoAcceptedAt
                                ? `Auto-accepted at ${new Date(order.autoAcceptedAt).toLocaleString('en-IN')}`
                                : 'Automatically confirmed by availability rules'
                            }
                            className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 flex items-center gap-1"
                          >
                            <Sparkles className="w-3 h-3" /> AI Auto-Accepted
                          </span>
                        )}
                        {aiMeta && order.status !== 'Delivered' && order.status !== 'Cancelled' && order.status !== 'Availability Issue' && (
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full border flex items-center gap-1 ${
                              aiMeta.priority === 'Urgent'
                                ? 'bg-red-50 text-red-800 border-red-200'
                                : aiMeta.priority === 'High'
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            }`}
                          >
                            <Sparkles className="w-3 h-3" /> {aiMeta.priority} Priority
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#8C7355] mt-0.5">
                        Tracking: <span className="font-mono font-semibold text-[#3E2723]">{order.trackingId}</span> · Received:{' '}
                        {new Date(order.createdAt).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`text-xs font-semibold px-2.5 py-1 rounded-lg border ${
                        order.paymentStatus === 'Successful'
                          ? 'bg-green-50 text-green-800 border-green-200'
                          : isPaymentRisk
                          ? 'bg-amber-50 text-amber-900 border-amber-200'
                          : 'bg-[#F5F1EE] text-[#8B5E34] border-[#E6D5C3]'
                      }`}
                    >
                      {order.paymentMethod}: {order.paymentStatus}
                    </span>
                    <span className="text-base font-bold font-serif text-[#8B5E34]">
                      ₹{order.totalAmount.toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>

                {/* AI Preparation & Delay Risk Strip */}
                {aiMeta && order.status !== 'Delivered' && order.status !== 'Cancelled' && (
                  <div className="p-3 bg-[#FAF6F0] border border-[#E6D5C3] rounded-2xl flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 text-[#3E2723]">
                      <Sparkles className="w-4 h-4 text-[#8B5E34] shrink-0" />
                      <span>
                        <strong>Est. Prep Time:</strong> {aiMeta.estimatedPrepText}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-[11px] font-bold px-2 py-0.5 rounded-md border ${
                          aiMeta.delayRisk === 'High'
                            ? 'bg-red-50 text-red-800 border-red-200'
                            : aiMeta.delayRisk === 'Medium'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-green-50 text-green-800 border-green-200'
                        }`}
                      >
                        Delay Risk: {aiMeta.delayRisk}
                      </span>
                      <span className="text-[11px] text-[#6D5843]">{aiMeta.delayReason}</span>
                    </div>
                  </div>
                )}

                {/* Manual UPI Verification Warning */}
                {(order.paymentStatus === 'Pending Verification' || order.paymentStatus === 'Under Review') && (
                  <div className="p-3 bg-amber-50/80 border border-amber-200 rounded-2xl text-xs text-amber-900 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>
                      <strong>Payment Verification Hold:</strong> Customer submitted manual UTR{' '}
                      <span className="font-mono font-bold">{order.upiTransactionId || order.transactionId}</span> (
                      {order.paymentStatus}). Confirm bank credit or check Admin Ledger before dispatch.
                    </span>
                  </div>
                )}

                {/* Cancellation Banner for Artisan */}
                {order.status === 'Cancelled' && order.cancellationDetails && (
                  <div className="p-4 bg-red-50/80 border border-red-200 rounded-2xl space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-bold text-red-900">
                      <span className="flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4 text-red-700" />
                        Customer Cancelled Order Before Delivery
                      </span>
                      <span className="text-[10px] bg-red-100 text-red-800 px-2 py-0.5 rounded">Do Not Dispatch</span>
                    </div>
                    <p className="text-xs text-red-800">
                      <strong>Reason:</strong> {order.cancellationDetails.reason}
                      {order.cancellationDetails.comments && ` — "${order.cancellationDetails.comments}"`}
                    </p>
                  </div>
                )}

                {/* Return Banner for Artisan */}
                {(order.status === 'Return Requested' || order.status === 'Return In Transit' || order.status === 'Returned & Refunded') && order.returnDetails && (
                  <div className="p-4 bg-amber-50/80 border border-amber-200 rounded-2xl space-y-2">
                    <div className="flex items-center justify-between text-xs font-bold text-amber-900">
                      <span className="flex items-center gap-1.5">
                        <RotateCcw className="w-4 h-4 text-amber-700" />
                        Return Request from Customer
                      </span>
                      <span className="text-[10px] bg-amber-100 text-amber-900 px-2 py-0.5 rounded">{order.status}</span>
                    </div>
                    <p className="text-xs text-amber-800">
                      <strong>Reason:</strong> {order.returnDetails.reason}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {order.status === 'Return Requested' && (
                        <button
                          type="button"
                          onClick={() => onUpdateOrderStatus(order.id, 'Return In Transit', 'Manual Reverse Pickup', 'Reverse pickup scheduled from customer address.')}
                          className="px-3 py-1.5 text-xs font-bold text-amber-900 bg-amber-200/80 hover:bg-amber-300 rounded-lg transition-colors flex items-center gap-1"
                        >
                          <Truck className="w-3.5 h-3.5" /> Approve & Schedule Reverse Pickup
                        </button>
                      )}
                      {order.status === 'Return In Transit' && (
                        <button
                          type="button"
                          onClick={() => onUpdateOrderStatus(order.id, 'Returned & Refunded', order.courierPartner, 'Item received back in artisan workshop and refund settled.')}
                          className="px-3 py-1.5 text-xs font-bold text-white bg-green-700 hover:bg-green-800 rounded-lg transition-colors flex items-center gap-1"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" /> Confirm Item Received & Settle Refund
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* Exchange Banner for Artisan */}
                {(order.status === 'Exchange Requested' || order.status === 'Exchange In Progress' || order.status === 'Exchanged') && order.exchangeDetails && (
                  <div className="p-4 bg-blue-50/80 border border-blue-200 rounded-2xl space-y-2">
                    <div className="flex items-center justify-between text-xs font-bold text-blue-900">
                      <span className="flex items-center gap-1.5">
                        <RefreshCw className="w-4 h-4 text-blue-700" />
                        Exchange Replacement Request
                      </span>
                      <span className="text-[10px] bg-blue-100 text-blue-900 px-2 py-0.5 rounded">{order.status}</span>
                    </div>
                    <p className="text-xs text-blue-800">
                      <strong>Reason:</strong> {order.exchangeDetails.reason}
                    </p>
                    <p className="text-xs text-blue-900 bg-white/80 p-2 rounded-lg border border-blue-200">
                      <strong>Customer wants:</strong> {order.exchangeDetails.exchangeItemDetails}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {order.status === 'Exchange Requested' && (
                        <button
                          type="button"
                          onClick={() => onUpdateOrderStatus(order.id, 'Exchange In Progress', 'Manual Exchange Dispatch', 'Replacement craft item prepared and reverse pickup arranged.')}
                          className="px-3 py-1.5 text-xs font-bold text-blue-900 bg-blue-200/80 hover:bg-blue-300 rounded-lg transition-colors flex items-center gap-1"
                        >
                          <Package className="w-3.5 h-3.5" /> Accept Exchange & Prepare Replacement
                        </button>
                      )}
                      {order.status === 'Exchange In Progress' && (
                        <button
                          type="button"
                          onClick={() => onUpdateOrderStatus(order.id, 'Exchanged', order.courierPartner, 'Replacement handed over and delivered successfully.')}
                          className="px-3 py-1.5 text-xs font-bold text-white bg-green-700 hover:bg-green-800 rounded-lg transition-colors flex items-center gap-1"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Mark Exchange Complete
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* Order Content: Two Columns */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* Left: Ordered Items */}
                  <div className="space-y-3 p-4 bg-[#FAF9F7] border border-[#E6D5C3] rounded-2xl">
                    <h4 className="text-xs font-bold text-[#8B5E34] uppercase tracking-wider">
                      Ordered Products To Prepare
                    </h4>
                    <div className="space-y-3">
                      {order.items.map((item, idx) => (
                        <div key={idx} className="flex items-center gap-3">
                          <div className="w-12 h-12 rounded-xl bg-white border border-[#E6D5C3] overflow-hidden flex items-center justify-center shrink-0">
                            {item.image ? (
                              <img src={item.image} alt={item.name} className="w-full h-full object-cover" />
                            ) : (
                              <span className="text-2xl">{item.emoji}</span>
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-bold text-[#3E2723] truncate">{item.name}</p>
                            <p className="text-[11px] text-[#8C7355]">
                              {item.productCode && (
                                <span className="font-mono font-bold text-[#8B5E34] mr-1">{item.productCode}</span>
                              )}
                              · {item.category}
                            </p>
                            <p className="text-xs font-bold font-serif text-[#8B5E34]">
                              ₹{item.price.toLocaleString('en-IN')} × {item.qty} pcs
                            </p>
                          </div>
                          {onViewProduct && (
                            <button
                              type="button"
                              onClick={() => onViewProduct(item.productId)}
                              className="text-xs text-[#8B5E34] hover:underline"
                            >
                              <ExternalLink className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Right: Customer Delivery Details */}
                  <div className="space-y-2.5 p-4 bg-white border border-[#E6D5C3] rounded-2xl shadow-xs">
                    <div className="flex items-center justify-between pb-1.5 border-b border-[#E6D5C3]">
                      <h4 className="text-xs font-bold text-[#8B5E34] uppercase tracking-wider flex items-center gap-1.5">
                        <MapPin className="w-4 h-4" /> Where to Deliver (Customer Shipping Details)
                      </h4>
                    </div>

                    <div className="text-xs space-y-1.5 text-[#3E2723]">
                      <div className="flex items-center gap-2">
                        <User className="w-3.5 h-3.5 text-[#8C7355]" />
                        <span>Customer: <strong className="text-sm">{order.shippingDetails?.fullName || 'Valued Customer'}</strong></span>
                      </div>

                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Phone className="w-3.5 h-3.5 text-[#8C7355]" />
                          <span>Contact: <strong>{order.shippingDetails?.phone || 'N/A'}</strong></span>
                        </div>
                        {order.shippingDetails?.phone && (
                          <a
                            href={`https://wa.me/${order.shippingDetails.phone.replace(/[^0-9]/g, '')}?text=${encodeURIComponent(`Namaste ${order.shippingDetails.fullName || 'Customer'}, this is ${profile.name} from KalaKriti regarding your order ${order.orderCode || '#' + order.trackingId}.`)}`}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[11px] font-bold text-[#8B5E34] bg-[#F5F1EE] px-2 py-0.5 rounded-md border border-[#E6D5C3] flex items-center gap-1 hover:bg-[#E6D5C3]"
                          >
                            <MessageCircle className="w-3 h-3" /> WhatsApp
                          </a>
                        )}
                      </div>

                      <div className="p-2.5 bg-[#FAF9F7] rounded-xl border border-[#E6D5C3] text-xs leading-relaxed">
                        <p className="font-semibold text-[#8B5E34]">{order.shippingDetails?.addressLine1 || 'Delivery Address'}</p>
                        {order.shippingDetails?.addressLine2 && <p>{order.shippingDetails.addressLine2}</p>}
                        <p className="font-bold text-[#3E2723] mt-0.5">
                          {order.shippingDetails?.city || ''}{order.shippingDetails?.state ? `, ${order.shippingDetails.state}` : ''}{order.shippingDetails?.pincode ? ` — PIN: ${order.shippingDetails.pincode}` : ''}
                        </p>
                        {order.shippingDetails?.landmark && (
                          <p className="text-[11px] text-[#8C7355] mt-0.5">Landmark: {order.shippingDetails.landmark}</p>
                        )}
                      </div>

                      {order.shippingDetails?.deliveryNotes && (
                        <p className="text-[11px] text-[#6D5843] bg-[#FAF9F7] p-2 rounded-lg border border-[#E6D5C3]">
                          <strong className="text-[#3E2723]">Delivery Note:</strong> {order.shippingDetails.deliveryNotes}
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                {/* Action Buttons for Artisan */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#E6D5C3]">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#8C7355]">
                    <Clock className="w-3.5 h-3.5 text-[#8B5E34]" />
                    <span>
                      Courier: <strong className="text-[#3E2723]">{order.courierPartner}</strong>
                      {order.courierAutoAssigned && (
                        <span className="ml-1.5 text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                          Auto-Assigned
                        </span>
                      )}
                      {order.courierHub ? ` · ${order.courierHub}` : ''} ({order.estimatedDelivery})
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {order.status === 'Artisan Confirmation Required' && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateOrderStatus(
                              order.id,
                              order.items.some((i) => i.madeToOrder) ? 'Production Confirmed' : 'Confirmed',
                              order.courierPartner,
                              'Artisan confirmed production capacity and accepted order.'
                            )
                          }
                          className="px-4 py-2 text-xs font-bold text-white bg-[#244238] hover:bg-[#1A3129] rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
                        >
                          <CheckCircle2 className="w-4 h-4" /> Confirm Order / Production
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateOrderStatus(
                              order.id,
                              'Availability Issue',
                              order.courierPartner,
                              'Artisan marked workshop capacity unavailable for this item.'
                            )
                          }
                          className="px-3.5 py-2 text-xs font-bold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-xl transition-colors cursor-pointer"
                        >
                          Flag Availability Issue
                        </button>
                      </>
                    )}

                    {(order.status === 'Confirmed' || order.status === 'Production Confirmed' || order.status === 'Order Placed') && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateOrderStatus(
                            order.id,
                            'Preparing',
                            order.courierPartner,
                            'Artisan started crafting & packaging preparation.'
                          )
                        }
                        className="px-4 py-2 text-xs font-bold text-white bg-[#8B5E34] hover:bg-[#734B26] rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
                      >
                        <Package className="w-4 h-4" /> Start Preparing
                      </button>
                    )}

                    {(order.status === 'Preparing' || order.status === 'Accepted by Artisan') && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateOrderStatus(
                            order.id,
                            'Ready for Dispatch',
                            order.courierPartner,
                            'Handcrafted items packed and ready for courier pickup.'
                          )
                        }
                        className="px-4 py-2 text-xs font-bold text-[#3E2723] bg-[#FAF9F7] hover:bg-[#F5F1EE] border border-[#E6D5C3] rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4 text-[#8B5E34]" /> Ready for Dispatch
                      </button>
                    )}

                    {(order.status === 'Confirmed' ||
                      order.status === 'Production Confirmed' ||
                      order.status === 'Preparing' ||
                      order.status === 'Ready for Dispatch' ||
                      order.status === 'Order Placed' ||
                      order.status === 'Accepted by Artisan') && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateOrderStatus(
                              order.id,
                              'Shipped',
                              order.courierPartner,
                              `Dispatched automatically via ${order.courierPartner} (Waybill: ${order.trackingId}).`,
                              order.trackingId
                            )
                          }
                          className="px-4 py-2 text-xs font-bold text-white bg-[#8B5E34] hover:bg-[#734B26] rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
                        >
                          <Truck className="w-4 h-4" /> Auto-Dispatch Now
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenDispatch(order)}
                          className="px-3 py-2 text-xs font-semibold text-[#8B5E34] bg-[#FAF9F7] hover:bg-[#F5F1EE] border border-[#E6D5C3] rounded-xl transition-colors cursor-pointer"
                        >
                          Edit Courier Details
                        </button>
                      </>
                    )}

                    {(order.status === 'Shipped' || order.status === 'Packed & Dispatched') && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateOrderStatus(order.id, 'In Transit', order.courierPartner, 'Shipment in transit between regional hubs.')
                        }
                        className="px-4 py-2 text-xs font-bold text-[#3E2723] bg-[#FAF9F7] hover:bg-[#F5F1EE] border border-[#E6D5C3] rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
                      >
                        <Truck className="w-4 h-4 text-[#8B5E34]" /> Mark In Transit
                      </button>
                    )}

                    {(order.status === 'Shipped' || order.status === 'Packed & Dispatched' || order.status === 'In Transit') && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateOrderStatus(order.id, 'Out for Delivery', order.courierPartner, 'Courier out for final doorstep delivery.')
                        }
                        className="px-4 py-2 text-xs font-bold text-[#3E2723] bg-[#FAF9F7] hover:bg-[#F5F1EE] border border-[#E6D5C3] rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
                      >
                        <MapPin className="w-4 h-4 text-[#8B5E34]" /> Out for Delivery
                      </button>
                    )}

                    {(order.status === 'Shipped' || order.status === 'Packed & Dispatched' || order.status === 'In Transit' || order.status === 'Out for Delivery') && (
                      <button
                        type="button"
                        onClick={() => onUpdateOrderStatus(order.id, 'Delivered', order.courierPartner, 'Delivered safely to customer.')}
                        className="px-4 py-2 text-xs font-bold text-white bg-[#244238] hover:bg-[#1A3129] rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4" /> Mark Order as Delivered
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setSelectedOrder(order)}
                      className="px-3 py-2 text-xs font-semibold text-[#3E2723] bg-[#FAF9F7] border border-[#E6D5C3] hover:bg-[#F5F1EE] rounded-xl flex items-center gap-1 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5 text-[#8B5E34]" /> View Packing Slip
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Dispatch Modal */}
      {dispatchModalOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#3E2723]/60 backdrop-blur-xs">
          <div className="w-full max-w-lg bg-white border border-[#E6D5C3] rounded-3xl shadow-2xl overflow-hidden p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#E6D5C3]">
              <h3 className="text-base font-bold font-serif text-[#3E2723] flex items-center gap-2">
                <Truck className="w-5 h-5 text-[#8B5E34]" /> Dispatch Order {dispatchModalOrder.orderCode || `#${dispatchModalOrder.trackingId}`}
              </h3>
              <button
                type="button"
                onClick={() => setDispatchModalOrder(null)}
                className="text-[#8C7355] hover:text-[#3E2723]"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-[#3E2723] block mb-1">Courier Partner / Logistics Provider (Manual Entry)</label>
                <select
                  value={courierName}
                  onChange={(e) => setCourierName(e.target.value)}
                  className="w-full p-2.5 bg-white border border-[#E6D5C3] rounded-xl text-[#3E2723] focus:ring-1 focus:ring-[#8B5E34]"
                >
                  {courierName &&
                    ![
                      'India Post Speed Post (Manual)',
                      'BlueDart Express (Manual)',
                      'Delhivery Logistics (Manual)',
                      'DTDC Courier (Manual)',
                      'Ekart Logistics (Manual)',
                      'Local Artisan Direct Delivery',
                    ].includes(courierName) && <option value={courierName}>{courierName}</option>}
                  <option>India Post Speed Post (Manual)</option>
                  <option>BlueDart Express (Manual)</option>
                  <option>Delhivery Logistics (Manual)</option>
                  <option>DTDC Courier (Manual)</option>
                  <option>Ekart Logistics (Manual)</option>
                  <option>Local Artisan Direct Delivery</option>
                </select>
              </div>

              <div>
                <label className="font-bold text-[#3E2723] block mb-1">Waybill / Courier Tracking ID</label>
                <input
                  type="text"
                  value={trackingNumber}
                  onChange={(e) => setTrackingNumber(e.target.value)}
                  placeholder="e.g. BD948201 or IP392019IN"
                  className="w-full p-2.5 bg-white border border-[#E6D5C3] rounded-xl font-mono text-[#3E2723]"
                />
              </div>

              <div>
                <label className="font-bold text-[#3E2723] block mb-1">Dispatch Note (Shown to Customer)</label>
                <textarea
                  value={dispatchNote}
                  onChange={(e) => setDispatchNote(e.target.value)}
                  placeholder="e.g. Packed with handmade authenticity tag and bubble wrap..."
                  rows={2}
                  className="w-full p-2.5 bg-white border border-[#E6D5C3] rounded-xl text-[#3E2723]"
                />
              </div>

              <div className="p-3 bg-[#FAF9F7] rounded-xl text-[11px] text-[#8C7355] border border-[#E6D5C3]">
                <strong className="text-[#3E2723]">Recipient:</strong> {dispatchModalOrder.shippingDetails?.fullName || 'Customer'} — {dispatchModalOrder.shippingDetails?.city || ''}, {dispatchModalOrder.shippingDetails?.state || ''} (PIN: {dispatchModalOrder.shippingDetails?.pincode || 'N/A'})
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#E6D5C3]">
              <button
                type="button"
                onClick={() => setDispatchModalOrder(null)}
                className="px-4 py-2 text-xs font-semibold text-[#8C7355] hover:bg-[#F5F1EE] rounded-xl"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDispatch}
                className="px-5 py-2.5 text-xs font-bold text-white bg-[#8B5E34] hover:bg-[#734B26] rounded-xl shadow-xs"
              >
                Confirm Dispatch & Notify Customer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Printable Shipping Packing Slip Modal */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#3E2723]/60 backdrop-blur-xs">
          <div className="w-full max-w-xl bg-white border border-[#E6D5C3] rounded-3xl shadow-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-[#E6D5C3]">
              <div>
                <h3 className="text-base font-bold font-serif text-[#3E2723]">KalaKriti Shipping Label & Packing Slip</h3>
                <p className="text-xs text-[#8C7355]">
                  Order {selectedOrder.orderCode || `#${selectedOrder.trackingId}`} · Tracking {selectedOrder.trackingId}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="text-[#8C7355] hover:text-[#3E2723]"
              >
                ✕
              </button>
            </div>

            <div className="p-5 border-2 border-dashed border-[#E6D5C3] rounded-2xl bg-[#FAF9F7] space-y-4 text-xs">
              <div className="flex items-center justify-between border-b border-[#E6D5C3] pb-2">
                <span className="font-serif font-bold text-lg text-[#3E2723]">KALAKRITI ARTISAN SHIPMENT</span>
                <span className="font-mono font-bold text-[#8B5E34]">{selectedOrder.orderCode || selectedOrder.trackingId}</span>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <strong className="text-[10px] uppercase text-[#8C7355] block">SHIP FROM (Artisan):</strong>
                  <p className="font-bold text-sm text-[#8B5E34]">{profile.name}</p>
                  <p>{profile.craft}</p>
                  <p>{profile.location}</p>
                  <p>Ph: {profile.phone || '+91 98765 43210'}</p>
                </div>

                <div>
                  <strong className="text-[10px] uppercase text-[#8C7355] block">SHIP TO (Customer):</strong>
                  <p className="font-bold text-sm text-[#3E2723]">{selectedOrder.shippingDetails?.fullName || 'Customer'}</p>
                  <p>{selectedOrder.shippingDetails?.addressLine1 || 'Delivery Address'}</p>
                  {selectedOrder.shippingDetails?.addressLine2 && <p>{selectedOrder.shippingDetails.addressLine2}</p>}
                  <p className="font-bold">{selectedOrder.shippingDetails?.city || ''}{selectedOrder.shippingDetails?.state ? `, ${selectedOrder.shippingDetails.state}` : ''}{selectedOrder.shippingDetails?.pincode ? ` - ${selectedOrder.shippingDetails.pincode}` : ''}</p>
                  <p>Ph: {selectedOrder.shippingDetails?.phone || 'N/A'}</p>
                </div>
              </div>

              <div className="border-t border-[#E6D5C3] pt-2 grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                <div>
                  <strong className="text-[#8C7355] uppercase text-[10px] block">Courier Partner:</strong>
                  <span className="font-bold text-[#3E2723]">{selectedOrder.courierPartner}</span>
                </div>
                <div>
                  <strong className="text-[#8C7355] uppercase text-[10px] block">Waybill / Tracking ID:</strong>
                  <span className="font-mono font-bold text-[#8B5E34]">{selectedOrder.trackingId}</span>
                </div>
                {selectedOrder.courierHub && (
                  <div className="sm:col-span-2 text-[#6D5843]">
                    Route: <strong>{selectedOrder.courierHub}</strong>
                  </div>
                )}
              </div>

              <div className="border-t border-[#E6D5C3] pt-2 space-y-1">
                <strong>Package Contents:</strong>
                {(selectedOrder.items || []).map((i, idx) => (
                  <p key={idx}>
                    • {i.productCode ? `[${i.productCode}] ` : ''}{i.name} (Qty: {i.qty}) — ₹{(Number(i.price) || 0) * (Number(i.qty) || 1)}
                  </p>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="px-4 py-2 text-xs font-bold text-white bg-[#8B5E34] rounded-xl flex items-center gap-1"
              >
                <Printer className="w-4 h-4" /> Print Shipping Label
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
