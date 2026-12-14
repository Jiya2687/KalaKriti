import { supabase, isSupabaseConfigured } from './lib/supabase';
import React, { useState, useEffect, useCallback } from 'react';
import {
  Role,
  Product,
  ArtisanProfile,
  Order,
  OrderStatus,
  AppNotification,
  CartItem,
  ShippingDetails,
  CustomizationRequest,
  AuthSession,
  CustomerType,
  ProductReview,
  UserActivityEvent,
} from './types';
import {
  INITIAL_PRODUCTS,
  INITIAL_ARTISAN_PROFILE,
  INITIAL_ORDERS,
  INITIAL_NOTIFICATIONS,
  INITIAL_CUSTOMIZATIONS,
} from './data/initialData';
import { normalizeLegacyProducts, normalizeLegacyOrders } from './lib/ids';
import { loadUserActivity, recordUserActivity } from './lib/activity';
import { Navbar } from './components/Navbar';
import { CustomerShop } from './components/CustomerShop';
import { CustomerOrdersView } from './components/CustomerOrdersView';
import { ArtisanDashboardView } from './components/ArtisanDashboardView';
import { ProductDetailModal } from './components/ProductDetailModal';
import { CartDrawer } from './components/CartDrawer';
import { CheckoutView } from './components/CheckoutView';
import { B2BView } from './components/B2BView';
import { WebCatalogView } from './components/WebCatalogView';
import { AdminView } from './components/AdminView';
import { NotificationCenter } from './components/NotificationCenter';
import { AskKalaKritiAiModal } from './components/AskKalaKritiAiModal';
import { KalaKritiLogo } from './components/KalaKritiLogo';
import { KalaKritiLoginView } from './components/KalaKritiLoginView';
import { Sparkles, Bot, ShoppingBag, Truck, Heart, ArrowUp, ShieldAlert } from 'lucide-react';

export default function App() {
  useEffect(() => {
  const testSupabase = async () => {
    const { data, error } = await supabase
      .from('categories')
      .select('*');

    console.log('SUPABASE TEST:', { data, error });
  };

  testSupabase();
}, []);
  // Authentication & Session Persistence
  const [authSession, setAuthSession] = useState<AuthSession | null>(() => {
    try {
      const saved = localStorage.getItem('kalakriti_auth_session');
      if (saved) {
        const parsed: AuthSession = JSON.parse(saved);
        if (parsed && parsed.isAuthenticated) {
          return parsed;
        }
      }
    } catch {
      // ignore
    }
    return null;
  });

  // Calculate default view based on authenticated session
  const getInitialView = (session: AuthSession | null): string => {
    if (!session || !session.isAuthenticated) return 'login';
    if (session.role === 'artisan') return 'artisan-dashboard';
    if (session.role === 'customer') {
      if (!session.customerType) return 'customer-type-select';
      if (session.customerType === 'b2b') return 'b2b';
      return 'home';
    }
    return 'login';
  };

  const [activeView, setActiveView] = useState<string>(() => {
    // Check saved session on boot
    try {
      const saved = localStorage.getItem('kalakriti_auth_session');
      if (saved) {
        const parsed: AuthSession = JSON.parse(saved);
        return getInitialView(parsed);
      }
    } catch {
      // ignore
    }
    return 'login';
  });

  const [currentRole, setCurrentRole] = useState<Role>(() => {
    try {
      const saved = localStorage.getItem('kalakriti_auth_session');
      if (saved) {
        const parsed: AuthSession = JSON.parse(saved);
        if (parsed?.role === 'artisan') return 'artisan';
        if (parsed?.role === 'customer') {
          return parsed.customerType === 'b2b' ? 'b2b' : 'customer';
        }
      }
    } catch {
      // ignore
    }
    return 'customer';
  });

  const [searchQuery, setSearchQuery] = useState<string>('');

  // Domain State with Clean Reset for Artisan Profile & Orders & Requests (per user request)
  const [products, setProducts] = useState<Product[]>(() => {
    try {
      const isReset = localStorage.getItem('kalakriti_artisan_clean_reset_v5');
      if (!isReset) {
        localStorage.setItem('kalakriti_artisan_clean_reset_v5', 'true');
        localStorage.setItem('kalakriti_products', JSON.stringify([]));
        localStorage.setItem('kalakriti_orders', JSON.stringify([]));
        localStorage.setItem('kalakriti_customizations', JSON.stringify([]));
        localStorage.setItem('kalakriti_notifications', JSON.stringify([]));
        return [];
      }
      const saved = localStorage.getItem('kalakriti_products');
      const parsed: Product[] = saved ? JSON.parse(saved) : [];
      const deletedRaw = localStorage.getItem('kalakriti_deleted_product_ids');
      const deletedIds: string[] = deletedRaw ? JSON.parse(deletedRaw) : [];
      return normalizeLegacyProducts(parsed.filter((p) => !deletedIds.includes(p.id))).items;
    } catch {
      return [];
    }
  });

  const [artisanProfile, setArtisanProfile] = useState<ArtisanProfile>(() => {
    const saved = localStorage.getItem('kalakriti_artisan_profile');
    return saved ? JSON.parse(saved) : INITIAL_ARTISAN_PROFILE;
  });

  const [orders, setOrders] = useState<Order[]>(() => {
    try {
      const isReset = localStorage.getItem('kalakriti_artisan_clean_reset_v5');
      if (!isReset) {
        return [];
      }
      const saved = localStorage.getItem('kalakriti_orders');
      return saved ? normalizeLegacyOrders(JSON.parse(saved), []).items : [];
    } catch {
      return [];
    }
  });

  const [notifications, setNotifications] = useState<AppNotification[]>(() => {
    const isReset = localStorage.getItem('kalakriti_artisan_clean_reset_v5');
    if (!isReset) {
      return [];
    }
    const saved = localStorage.getItem('kalakriti_notifications');
    return saved ? JSON.parse(saved) : [];
  });

  const [cart, setCart] = useState<CartItem[]>(() => {
    const saved = localStorage.getItem('kalakriti_cart');
    return saved ? JSON.parse(saved) : [];
  });

  const [wishlistIds, setWishlistIds] = useState<string[]>(() => {
    try {
      const savedSess = localStorage.getItem('kalakriti_auth_session');
      const uid = savedSess ? JSON.parse(savedSess)?.userId || 'guest' : 'guest';
      const saved = localStorage.getItem(`kalakriti_wishlist_${uid}`);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [savedForLater, setSavedForLater] = useState<CartItem[]>(() => {
    try {
      const savedSess = localStorage.getItem('kalakriti_auth_session');
      const uid = savedSess ? JSON.parse(savedSess)?.userId || 'guest' : 'guest';
      const saved = localStorage.getItem(`kalakriti_saved_for_later_${uid}`);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [reviews, setReviews] = useState<ProductReview[]>(() => {
    try {
      const saved = localStorage.getItem('kalakriti_reviews');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [activityEvents, setActivityEvents] = useState<UserActivityEvent[]>(() => {
    try {
      const savedSess = localStorage.getItem('kalakriti_auth_session');
      const uid = savedSess ? JSON.parse(savedSess)?.userId || 'guest' : 'guest';
      return loadUserActivity(uid);
    } catch {
      return [];
    }
  });

  const [customizations, setCustomizations] = useState<CustomizationRequest[]>(() => {
    const isReset = localStorage.getItem('kalakriti_artisan_clean_reset_v5');
    if (!isReset) {
      return [];
    }
    const saved = localStorage.getItem('kalakriti_customizations');
    return saved ? JSON.parse(saved) : [];
  });


  const [savedShippingDetails, setSavedShippingDetails] = useState<ShippingDetails>(() => {
    const saved = localStorage.getItem('kalakriti_shipping_details');
    return saved
      ? JSON.parse(saved)
      : {
          fullName: 'Pooja Sharma',
          phone: '+91 98234 56789',
          email: 'pooja.sharma@example.com',
          addressLine1: 'Flat 402, Lotus Residency, 14th Main Road',
          addressLine2: 'Indiranagar 2nd Stage',
          city: 'Bengaluru',
          state: 'Karnataka',
          pincode: '560038',
          landmark: 'Near BDA Complex & Starbucks',
          deliveryNotes: 'Please ring bell twice or leave at security.',
        };
  });

  // UI Modal State
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isAskAiOpen, setIsAskAiOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const applyCatalogSnapshot = useCallback(
    (
      snapshot?: Array<{
        id: string;
        quantity: number;
        reservedQuantity: number;
        madeToOrder?: boolean;
        estimatedPrepHours?: number;
      }>
    ) => {
      if (!Array.isArray(snapshot) || snapshot.length === 0) return;
      const snapMap = new Map(snapshot.map((s) => [s.id, s]));
      setProducts((prev) => {
        let changed = false;
        const next = prev.map((p) => {
          const s = snapMap.get(p.id);
          if (!s) return p;
          if (
            p.quantity !== s.quantity ||
            (p.reservedQuantity || 0) !== (s.reservedQuantity || 0)
          ) {
            changed = true;
            return {
              ...p,
              quantity: s.quantity,
              reservedQuantity: s.reservedQuantity,
            };
          }
          return p;
        });
        return changed ? next : prev;
      });
    },
    []
  );

  // Sync to localStorage & Backend Server Authoritative Catalog + Artisan Automation Settings
  useEffect(() => {
    localStorage.setItem('kalakriti_products', JSON.stringify(products));
    fetch('/api/catalog/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        products,
        artisanSettings: {
          artisanId: artisanProfile.id,
          autoAcceptOrders: artisanProfile.autoAcceptOrders !== false,
          ordersPaused: Boolean(artisanProfile.ordersPaused),
          artisanAvailable: artisanProfile.artisanAvailable !== false,
          productionCapacity: artisanProfile.productionCapacity ?? 5,
        },
      }),
    }).catch(() => undefined);
  }, [
    products,
    artisanProfile.id,
    artisanProfile.autoAcceptOrders,
    artisanProfile.ordersPaused,
    artisanProfile.artisanAvailable,
    artisanProfile.productionCapacity,
  ]);

  useEffect(() => {
    localStorage.setItem('kalakriti_artisan_profile', JSON.stringify(artisanProfile));
  }, [artisanProfile]);

  useEffect(() => {
    localStorage.setItem('kalakriti_orders', JSON.stringify(orders));
  }, [orders]);

  useEffect(() => {
    localStorage.setItem('kalakriti_notifications', JSON.stringify(notifications));
  }, [notifications]);

  useEffect(() => {
    localStorage.setItem('kalakriti_cart', JSON.stringify(cart));
  }, [cart]);

  useEffect(() => {
    localStorage.setItem('kalakriti_customizations', JSON.stringify(customizations));
  }, [customizations]);

  useEffect(() => {
    localStorage.setItem('kalakriti_reviews', JSON.stringify(reviews));
  }, [reviews]);

  // Reload per-user wishlist, save-for-later & activity whenever authenticated user changes
  useEffect(() => {
    const uid = authSession?.userId || 'guest';
    try {
      const savedWish = localStorage.getItem(`kalakriti_wishlist_${uid}`);
      setWishlistIds(savedWish ? JSON.parse(savedWish) : []);
      const savedLater = localStorage.getItem(`kalakriti_saved_for_later_${uid}`);
      setSavedForLater(savedLater ? JSON.parse(savedLater) : []);
    } catch {
      // ignore
    }
    setActivityEvents(loadUserActivity(uid));
  }, [authSession?.userId]);

  useEffect(() => {
    const uid = authSession?.userId || 'guest';
    localStorage.setItem(`kalakriti_wishlist_${uid}`, JSON.stringify(wishlistIds));
  }, [wishlistIds, authSession?.userId]);

  useEffect(() => {
    const uid = authSession?.userId || 'guest';
    localStorage.setItem(`kalakriti_saved_for_later_${uid}`, JSON.stringify(savedForLater));
  }, [savedForLater, authSession?.userId]);

  // Load customizations from Supabase, respecting user role scoping and synchronization
  const refreshCustomizations = useCallback(async () => {
    if (!supabase) return;
    try {
      let query = supabase.from('customization_requests').select('*');
      if (authSession?.role === 'customer' && authSession?.userId) {
        query = query.eq('customer_id', authSession.userId);
      } else if (authSession?.role === 'artisan' && artisanProfile?.id) {
        query = query.eq('artisan_id', artisanProfile.id);
      }
      const { data, error } = await query.order('created_at', { ascending: false });
      if (!error && data && data.length > 0) {
        const mapped: CustomizationRequest[] = data.map((d: any) => ({
          id: d.id,
          productId: d.product_id,
          productName: d.product_name,
          productPrice: d.product_price,
          productImage: d.product_image,
          productEmoji: d.product_emoji || '🧵',
          artisanId: d.artisan_id,
          artisanName: d.artisan_name,
          artisanLocation: d.artisan_location,
          customerId: d.customer_id,
          customerName: d.customer_name,
          customerPhone: d.customer_phone,
          customerEmail: d.customer_email,
          color: d.color,
          pattern: d.pattern,
          printDesign: d.print_design,
          shape: d.shape,
          size: d.size,
          quantity: d.quantity || 1,
          referenceImage: d.reference_image_url,
          message: d.message,
          status: d.status || 'Pending',
          createdAt: d.created_at ? new Date(d.created_at).getTime() : Date.now(),
          artisanResponse: d.artisan_response,
          estimatedDays: d.estimated_days,
          estimatedPrice: d.estimated_price,
        }));

        setCustomizations((prev) => {
          const map = new Map<string, CustomizationRequest>();
          for (const item of mapped) {
            map.set(item.id, item);
          }
          for (const item of prev) {
            if (!map.has(item.id)) {
              map.set(item.id, item);
            }
          }
          return Array.from(map.values()).sort((a, b) => b.createdAt - a.createdAt);
        });
      }
    } catch (err) {
      console.warn('Could not fetch Supabase customization_requests:', err);
    }
  }, [authSession?.userId, authSession?.role, artisanProfile?.id]);

  useEffect(() => {
    refreshCustomizations();
  }, [refreshCustomizations, activeView]);

  useEffect(() => {
    localStorage.setItem('kalakriti_shipping_details', JSON.stringify(savedShippingDetails));
  }, [savedShippingDetails]);

  // Trigger temporary toast notification
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Login Handler
  const handleLoginSuccess = (session: AuthSession) => {
    setAuthSession(session);
    localStorage.setItem('kalakriti_auth_session', JSON.stringify(session));

    if (session.role === 'artisan') {
      setCurrentRole('artisan');
      setActiveView('artisan-dashboard');
      showToast('✓ Welcome back, Radhaben! Signed in to Artisan Workshop.');
    } else if (session.role === 'customer') {
      if (!session.customerType) {
        setCurrentRole('customer');
        setActiveView('customer-type-select');
      } else if (session.customerType === 'b2b') {
        setCurrentRole('b2b');
        setActiveView('b2b');
        showToast(`✓ Welcome back, ${session.userName}! Signed in to B2B Wholesale.`);
      } else {
        setCurrentRole('customer');
        setActiveView('home');
        showToast(`✓ Welcome back, ${session.userName}! Enjoy handcrafted shopping.`);
      }
    }
  };

  // Logout Handler
  const handleLogout = () => {
    localStorage.removeItem('kalakriti_auth_session');
    setAuthSession(null);
    setCurrentRole('customer');
    setActiveView('login');
    showToast('✓ Logged out successfully.');
  };

  // Customer Type Switcher (Only for customers)
  const handleSwitchCustomerType = (newType: CustomerType) => {
    if (!authSession || authSession.role !== 'customer') return;
    const updated: AuthSession = {
      ...authSession,
      customerType: newType,
    };
    setAuthSession(updated);
    localStorage.setItem('kalakriti_auth_session', JSON.stringify(updated));

    if (newType === 'b2b') {
      setCurrentRole('b2b');
      setActiveView('b2b');
      showToast('✓ Switched to B2B Wholesale Portal.');
    } else {
      setCurrentRole('customer');
      setActiveView('home');
      showToast('✓ Switched to Personal Shopping Marketplace.');
    }
  };

  // STRICT Central Route Guard
  const handleGuardedNavigate = (requestedView: string, params?: any) => {
    // 1. Not Authenticated
    if (!authSession || !authSession.isAuthenticated) {
      if (requestedView !== 'login' && requestedView !== 'customer-type-select') {
        showToast('⚠️ Please sign in to access KalaKriti.');
        setActiveView('login');
        return;
      }
      setActiveView(requestedView);
      return;
    }

    // 2. Logged in as Artisan
    if (authSession.role === 'artisan') {
      if (requestedView === 'artisan-dashboard') {
        setActiveView('artisan-dashboard');
        return;
      }
      // Strictly prevent artisan from accessing customer shop, b2b, or admin
      showToast('⚠️ Access restricted: Artisans can only access the Artisan Workshop.');
      setActiveView('artisan-dashboard');
      return;
    }

    // 3. Logged in as Customer
    if (authSession.role === 'customer') {
      // Strictly prevent customer from accessing artisan dashboard or admin
      if (requestedView === 'artisan-dashboard' || requestedView === 'admin') {
        showToast('⚠️ Access restricted: Customer accounts cannot access the Artisan portal.');
        setActiveView(authSession.customerType === 'b2b' ? 'b2b' : 'home');
        return;
      }

      if (requestedView === 'customer-type-select') {
        setActiveView('customer-type-select');
        return;
      }

      if (authSession.customerType === 'b2b') {
        if (requestedView === 'b2b' || requestedView === 'catalog') {
          setActiveView(requestedView);
        } else {
          showToast('Notice: Active as B2B Buyer. Switch customer profile for retail shopping.');
          setActiveView('b2b');
        }
        return;
      }

      // Individual Customer
      if (['home', 'my-orders', 'checkout', 'catalog'].includes(requestedView)) {
        setActiveView(requestedView);
      } else {
        setActiveView('home');
      }
    }
  };

  const handleLandingSearch = (query: string) => {
    setSearchQuery(query);
    if (authSession?.role === 'customer' && authSession.customerType === 'individual') {
      setActiveView('home');
    }
  };


  // Track User Activity for Personalized AI Recommendations
  const trackActivity = useCallback(
    (event: Omit<UserActivityEvent, 'id' | 'userId' | 'timestamp'>) => {
      const uid = authSession?.userId || 'guest';
      setActivityEvents((prev) => recordUserActivity(uid, event, prev));
    },
    [authSession?.userId]
  );

  // Open Product Detail + increment views + record view activity
  const handleSelectProduct = useCallback(
    (p: Product) => {
      setSelectedProduct(p);
      setProducts((prev) =>
        prev.map((item) => (item.id === p.id ? { ...item, views: (item.views || 0) + 1 } : item))
      );
      trackActivity({
        eventType: 'view',
        productId: p.id,
        category: p.category,
        price: p.price,
      });
    },
    [trackActivity]
  );

  // Wishlist Toggle (Prevents duplicates, persists per user)
  const handleToggleWishlist = (product: Product) => {
    const uid = authSession?.userId || 'guest';
    const isCurrentlySaved = wishlistIds.includes(product.id);
    if (isCurrentlySaved) {
      setWishlistIds((prev) => prev.filter((id) => id !== product.id));
      if (isSupabaseConfigured && uid !== 'guest') {
        supabase.from('wishlists').delete().eq('user_id', uid).eq('product_id', product.id).then(() => undefined, () => undefined);
      }
      showToast(`Removed "${product.name.slice(0, 22)}..." from Wishlist.`);
    } else {
      setWishlistIds((prev) => (prev.includes(product.id) ? prev : [product.id, ...prev]));
      trackActivity({
        eventType: 'wishlist_add',
        productId: product.id,
        category: product.category,
        price: product.price,
      });
      if (isSupabaseConfigured && uid !== 'guest') {
        supabase
          .from('wishlists')
          .upsert({ user_id: uid, product_id: product.id, created_at: new Date().toISOString() })
          .then(() => undefined, () => undefined);
      }
      showToast(`❤️ Saved "${product.name.slice(0, 22)}..." to Wishlist!`);
    }
  };

  // Save for Later (Cart <-> Save for Later)
  const handleSaveForLater = (productId: string) => {
    const target = cart.find((c) => c.product.id === productId);
    if (!target) return;
    setCart((prev) => prev.filter((c) => c.product.id !== productId));
    setSavedForLater((prev) => {
      if (prev.some((s) => s.product.id === productId)) return prev;
      return [target, ...prev];
    });
    showToast(`Saved "${target.product.name.slice(0, 22)}..." for later.`);
  };

  const handleMoveToCart = (productId: string) => {
    const target = savedForLater.find((s) => s.product.id === productId);
    if (!target) return;
    setSavedForLater((prev) => prev.filter((s) => s.product.id !== productId));
    setCart((prev) => {
      const existing = prev.find((c) => c.product.id === productId);
      if (existing) {
        return prev.map((c) =>
          c.product.id === productId ? { ...c, quantity: c.quantity + target.quantity } : c
        );
      }
      return [...prev, target];
    });
    showToast(`Moved "${target.product.name.slice(0, 22)}..." back to bag.`);
  };

  const handleRemoveSaved = (productId: string) => {
    setSavedForLater((prev) => prev.filter((s) => s.product.id !== productId));
  };

  // Verified Purchase Reviews Handlers
  const handleAddReview = async (
    reviewData: Omit<ProductReview, 'id' | 'createdAt' | 'verifiedPurchase'>
  ) => {
    const uid = authSession?.userId;
    if (!uid) {
      throw new Error('Please sign in to submit a review.');
    }
    const deliveredOrder = orders.find(
      (o) =>
        o.id === reviewData.orderId &&
        o.status === 'Delivered' &&
        (o.customerId === uid || o.buyerId === uid) &&
        o.items.some((i) => i.productId === reviewData.productId)
    );
    if (!deliveredOrder) {
      throw new Error('Only verified customers with a Delivered order can review this product.');
    }
    const duplicate = reviews.some(
      (r) =>
        r.orderId === reviewData.orderId &&
        r.productId === reviewData.productId &&
        r.customerId === uid
    );
    if (duplicate) {
      throw new Error('Duplicate review prevented: you have already reviewed this purchase.');
    }

    const newReview: ProductReview = {
      ...reviewData,
      id: `rev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      verifiedPurchase: true,
      createdAt: Date.now(),
    };
    setReviews((prev) => [newReview, ...prev]);

    if (isSupabaseConfigured) {
      supabase
        .from('product_reviews')
        .insert({
          id: newReview.id,
          product_id: newReview.productId,
          order_id: newReview.orderId,
          customer_id: newReview.customerId,
          customer_name: newReview.customerName,
          rating: newReview.rating,
          comment: newReview.comment,
          photo_url: newReview.photoUrl || null,
          verified_purchase: true,
          created_at: new Date(newReview.createdAt).toISOString(),
        })
        .then(() => undefined, () => undefined);
    }

    showToast('★ Thank you! Your Verified Purchase review has been published.');
  };

  const handleEditReview = (
    reviewId: string,
    rating: number,
    comment: string,
    photoUrl?: string | null
  ) => {
    const uid = authSession?.userId;
    const target = reviews.find((r) => r.id === reviewId);
    if (!target || !uid || target.customerId !== uid) {
      showToast('⚠️ Unauthorized: you can only edit your own review.');
      return;
    }
    setReviews((prev) =>
      prev.map((r) =>
        r.id === reviewId
          ? { ...r, rating, comment, photoUrl: photoUrl !== undefined ? photoUrl : r.photoUrl, updatedAt: Date.now() }
          : r
      )
    );
    showToast('✓ Review updated.');
  };

  const handleDeleteReview = (reviewId: string) => {
    const uid = authSession?.userId;
    const target = reviews.find((r) => r.id === reviewId);
    if (!target || !uid || target.customerId !== uid) {
      showToast('⚠️ Unauthorized: you can only delete your own review.');
      return;
    }
    setReviews((prev) => prev.filter((r) => r.id !== reviewId));
    showToast('Review deleted.');
  };

  const handleArtisanReplyReview = (reviewId: string, replyText: string) => {
    if (authSession?.role !== 'artisan') {
      showToast('⚠️ Only the product artisan can reply to reviews.');
      return;
    }
    const target = reviews.find((r) => r.id === reviewId);
    const prod = target ? products.find((p) => p.id === target.productId) : null;
    if (
      !prod ||
      (prod.artisanId !== artisanProfile.id && prod.artisanName !== artisanProfile.name)
    ) {
      showToast('⚠️ You can only respond to reviews on your own products.');
      return;
    }
    setReviews((prev) =>
      prev.map((r) =>
        r.id === reviewId
          ? { ...r, artisanReply: replyText, artisanReplyAt: Date.now() }
          : r
      )
    );
    showToast('✓ Artisan response posted.');
  };

  // Cart Operations
  const handleAddToCart = (e: React.MouseEvent | null, product: Product) => {
    if (e) e.stopPropagation();

    // Prevent artisan buying own product
    if (
      currentRole === 'artisan' &&
      (product.artisanId === artisanProfile.id || product.artisanName === artisanProfile.name)
    ) {
      showToast('⚠️ You cannot purchase your own product listing.');
      return;
    }

    setCart((prev) => {
      const existing = prev.find((item) => item.product.id === product.id);
      if (existing) {
        return prev.map((item) =>
          item.product.id === product.id ? { ...item, quantity: item.quantity + 1 } : item
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
    trackActivity({
      eventType: 'cart_add',
      productId: product.id,
      category: product.category,
      price: product.price,
    });
    showToast(`🛍️ Added "${product.name.slice(0, 25)}..." to bag`);
  };

  const handleUpdateCartQty = (productId: string, newQty: number) => {
    if (newQty <= 0) {
      handleRemoveCartItem(productId);
      return;
    }
    setCart((prev) =>
      prev.map((item) => (item.product.id === productId ? { ...item, quantity: newQty } : item))
    );
  };

  const handleRemoveCartItem = (productId: string) => {
    setCart((prev) => prev.filter((item) => item.product.id !== productId));
  };

  const handleDirectBuyNow = (product: Product) => {
    // Prevent artisan buying own product
    if (
      currentRole === 'artisan' &&
      (product.artisanId === artisanProfile.id || product.artisanName === artisanProfile.name)
    ) {
      showToast('⚠️ You cannot purchase your own product listing.');
      return;
    }

    setSelectedProduct(null);
    setCart([{ product, quantity: 1 }]);
    setActiveView('checkout');
  };

  // Dual Notification Dispatch upon Order Placement & Server Reservation Sync
  const handleOrderPlaced = (newOrder: Order, catalogSnapshot?: any[]) => {
    const normalized = normalizeLegacyOrders([newOrder], products).items[0];
    setOrders((prev) => [normalized, ...prev.filter((o) => o.id !== normalized.id)]);
    setCart([]);
    setActiveView('my-orders');

    if (Array.isArray(catalogSnapshot) && catalogSnapshot.length > 0) {
      applyCatalogSnapshot(catalogSnapshot);
    }

    if (normalized.status !== 'Availability Issue' && normalized.status !== 'Cancelled') {
      setProducts((prev) =>
        prev.map((p) => {
          const bought = normalized.items
            .filter((i) => i.productId === p.id)
            .reduce((s, i) => s + i.qty, 0);
          if (bought <= 0) return p;
          return {
            ...p,
            sold: (p.sold || 0) + bought,
          };
        })
      );

      // Record purchase activity per ordered item
      normalized.items.forEach((item) => {
        trackActivity({
          eventType: 'purchase',
          productId: item.productId,
          category: item.category,
          price: item.price,
        });
      });
    }

    const displayOrderRef = normalized.orderCode || normalized.trackingId;
    const prepInfo = normalized.expectedPrepText ? ` Est. prep: ${normalized.expectedPrepText}.` : '';
    const etaInfo = normalized.estimatedDelivery ? ` Est. delivery: ${normalized.estimatedDelivery}.` : '';
    const courierInfo =
      normalized.courierPartner && normalized.courierPartner !== 'Pending Availability Resolution'
        ? ` Courier: ${normalized.courierPartner} (Tracking: ${normalized.trackingId}).`
        : '';

    let buyerTitle = 'Order Placed!';
    let buyerMsg = `Your order ${displayOrderRef} for ₹${normalized.totalAmount.toLocaleString('en-IN')} (${normalized.paymentStatus}) has been created.${prepInfo}${etaInfo}`;
    let sellerTitle = '🎉 New Customer Order Received!';
    let sellerMsg = `Order ${displayOrderRef}: ${normalized.shippingDetails.fullName} from ${normalized.shippingDetails.city} ordered from your collection (${normalized.paymentStatus}).`;

    if (normalized.status === 'Confirmed') {
      buyerTitle = '✨ Order Confirmed & Stock Reserved!';
      buyerMsg = `Your order ${displayOrderRef} was automatically confirmed after inventory verification.${prepInfo}${courierInfo}${etaInfo}`;
      sellerTitle = '✨ AI Auto-Accepted Order Reserved!';
      sellerMsg = `Order ${displayOrderRef} from ${normalized.shippingDetails.fullName} (${normalized.shippingDetails.city}) passed stock verification and was automatically confirmed.${prepInfo}${courierInfo}`;
    } else if (normalized.status === 'Production Confirmed') {
      buyerTitle = '🎨 Made-to-Order Production Confirmed!';
      buyerMsg = `Artisan capacity verified for ${displayOrderRef}. Crafting has started.${prepInfo}${courierInfo}${etaInfo}`;
      sellerTitle = '🎨 Made-to-Order Production Confirmed!';
      sellerMsg = `Order ${displayOrderRef} was auto-confirmed within your production capacity.${prepInfo}${courierInfo}`;
    } else if (normalized.status === 'Artisan Confirmation Required') {
      buyerTitle = '⏳ Order Awaiting Artisan Confirmation';
      buyerMsg = `Order ${displayOrderRef} is queued for artisan confirmation due to current workshop schedule or capacity.`;
      sellerTitle = '⚠️ Confirmation Required for New Order';
      sellerMsg = `Order ${displayOrderRef} requires your manual confirmation before preparation can begin.`;
    } else if (normalized.status === 'Availability Issue') {
      buyerTitle = '⚠️ Availability Issue on Order';
      buyerMsg = `Order ${displayOrderRef} could not be auto-confirmed because one or more items lack available inventory.`;
      sellerTitle = '⚠️ Low Stock Blocked Order';
      sellerMsg = `Order ${displayOrderRef} encountered an availability issue due to insufficient inventory.`;
    }

    // 1. Notification to the Buyer (Customer)
    const buyerNotification: AppNotification = {
      id: 'notif_buyer_' + Date.now(),
      recipientRole: 'customer',
      recipientId: normalized.customerId,
      title: buyerTitle,
      message: buyerMsg,
      type: 'order_placed',
      orderId: normalized.id,
      timestamp: Date.now(),
      read: false,
    };

    // 2. Notification to the Seller (Artisan)
    const uniqueArtisans = Array.from(new Set(normalized.items.map((i) => i.artisanName)));
    const sellerNotifications: AppNotification[] = uniqueArtisans.map((_artisanName, idx) => ({
      id: `notif_seller_${Date.now()}_${idx}`,
      recipientRole: 'artisan',
      recipientId: artisanProfile.id,
      title: sellerTitle,
      message: sellerMsg,
      type: 'order_received',
      orderId: normalized.id,
      timestamp: Date.now() + 10,
      read: false,
    }));

    setNotifications((prev) => [buyerNotification, ...sellerNotifications, ...prev]);
    showToast(`✨ Order ${displayOrderRef}: ${normalized.status}`);
  };

  // Customer Cancel Order Handler (Refund initiated ONLY if verified payment was Successful)
  const handleCancelOrder = (orderId: string, reason: string, comments?: string) => {
    const cancelledAt = new Date().toISOString();
    const targetOrder = orders.find((o) => o.id === orderId);
    const isVerifiedPaid = targetOrder?.paymentStatus === 'Successful';
    const refundStatus = isVerifiedPaid ? 'Refund Pending' : 'Not Applicable';

    // Sync cancellation to backend commerce store & release reserved inventory
    fetch(`/api/orders/${encodeURIComponent(orderId)}/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason, comments }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.catalogSnapshot) {
          applyCatalogSnapshot(data.catalogSnapshot);
        }
        if (data?.order) {
          setOrders((prev) =>
            prev.map((o) => (o.id === orderId ? { ...o, ...data.order } : o))
          );
        }
      })
      .catch(() => undefined);

    setOrders((prev) =>
      prev.map((o) => {
        if (o.id !== orderId) return o;
        const paid = o.paymentStatus === 'Successful';
        const rStatus = paid ? 'Refund Pending' : 'Not Applicable';
        return {
          ...o,
          status: 'Cancelled' as OrderStatus,
          paymentStatus: paid ? 'Refund Pending' : 'Cancelled',
          refundStatus: rStatus,
          cancellationDetails: {
            reason,
            comments,
            cancelledAt,
            refundStatus: rStatus,
          },
          trackingTimeline: [
            ...(o.trackingTimeline || []),
            {
              date: new Date().toLocaleDateString('en-IN', {
                day: 'numeric',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
              }),
              location: `${o.shippingDetails.city} Hub`,
              title: 'Order Cancelled',
              description: `Cancelled by customer. Reason: ${reason}. ${
                paid ? 'Refund queued for verification.' : 'No online settlement refund required.'
              }`,
              completed: true,
              current: true,
            },
          ],
        };
      })
    );

    if (targetOrder) {
      const displayRef = targetOrder.orderCode || targetOrder.trackingId;
      const artisanNotif: AppNotification = {
        id: 'notif_artisan_cancel_' + Date.now(),
        recipientRole: 'artisan',
        recipientId: artisanProfile.id,
        title: '⚠️ Order Cancelled by Customer',
        message: `Order ${displayRef} was cancelled by ${targetOrder.shippingDetails.fullName}. Reason: ${reason}. Do not dispatch.`,
        type: 'order_received',
        orderId: targetOrder.id,
        timestamp: Date.now(),
        read: false,
      };

      const buyerNotif: AppNotification = {
        id: 'notif_buyer_cancel_' + Date.now(),
        recipientRole: 'customer',
        recipientId: targetOrder.customerId,
        title: isVerifiedPaid ? '✓ Order Cancelled & Refund Pending' : '✓ Order Cancelled',
        message: isVerifiedPaid
          ? `Order ${displayRef} cancelled. Verified payment refund of ₹${targetOrder.totalAmount.toLocaleString('en-IN')} is now Pending.`
          : `Order ${displayRef} has been cancelled. No refund required because no verified payment was settled.`,
        type: 'order_received',
        orderId: targetOrder.id,
        timestamp: Date.now() + 5,
        read: false,
      };

      setNotifications((prev) => [buyerNotif, artisanNotif, ...prev]);
    }
    showToast(
      isVerifiedPaid
        ? '✓ Order cancelled. Verified payment refund is now Refund Pending.'
        : `✓ Order cancelled (${refundStatus}).`
    );
  };

  // Customer Return Request Handler
  const handleRequestReturn = (
    orderId: string,
    reason: string,
    refundMethod: string,
    comments?: string
  ) => {
    const requestedAt = new Date().toISOString();
    const pickupTrackingId = 'REV-BD' + Math.floor(Math.random() * 900000 + 100000);

    setOrders((prev) =>
      prev.map((o) => {
        if (o.id !== orderId) return o;
        return {
          ...o,
          status: 'Return Requested' as OrderStatus,
          returnDetails: {
            reason,
            comments,
            refundMethod,
            requestedAt,
            pickupTrackingId,
          },
          trackingTimeline: [
            ...(o.trackingTimeline || []),
            {
              date: new Date().toLocaleDateString('en-IN', {
                day: 'numeric',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
              }),
              location: `${o.shippingDetails.city} Doorstep`,
              title: 'Return Request Registered',
              description: `Doorstep reverse pickup initiated via ${pickupTrackingId}. Reason: ${reason}`,
              completed: true,
              current: true,
            },
          ],
        };
      })
    );

    const targetOrder = orders.find((o) => o.id === orderId);
    if (targetOrder) {
      // Notify Artisan
      const artisanNotif: AppNotification = {
        id: 'notif_artisan_ret_' + Date.now(),
        recipientRole: 'artisan',
        recipientId: artisanProfile.id,
        title: '🔄 Return Request Received',
        message: `Customer ${targetOrder.shippingDetails.fullName} requested return for Order #${targetOrder.trackingId}. Reason: ${reason}.`,
        type: 'order_received',
        orderId: targetOrder.id,
        timestamp: Date.now(),
        read: false,
      };

      // Notify Buyer
      const buyerNotif: AppNotification = {
        id: 'notif_buyer_ret_' + Date.now(),
        recipientRole: 'customer',
        recipientId: targetOrder.customerId,
        title: '✓ Return Request Registered',
        message: `Doorstep return pickup assigned (${pickupTrackingId}). Refund of ₹${targetOrder.totalAmount.toLocaleString('en-IN')} via ${refundMethod}.`,
        type: 'order_received',
        orderId: targetOrder.id,
        timestamp: Date.now() + 5,
        read: false,
      };

      setNotifications((prev) => [buyerNotif, artisanNotif, ...prev]);
    }
    showToast('✓ Return request registered! Doorstep reverse pickup scheduled.');
  };

  // Customer Exchange Request Handler
  const handleRequestExchange = (
    orderId: string,
    reason: string,
    exchangeDetails: string,
    comments?: string
  ) => {
    const requestedAt = new Date().toISOString();
    const exchangeTrackingId = 'EXCH-BD' + Math.floor(Math.random() * 900000 + 100000);

    setOrders((prev) =>
      prev.map((o) => {
        if (o.id !== orderId) return o;
        return {
          ...o,
          status: 'Exchange Requested' as OrderStatus,
          exchangeDetails: {
            reason,
            exchangeItemDetails: exchangeDetails,
            comments,
            requestedAt,
            exchangeTrackingId,
          },
          trackingTimeline: [
            ...(o.trackingTimeline || []),
            {
              date: new Date().toLocaleDateString('en-IN', {
                day: 'numeric',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
              }),
              location: `${o.shippingDetails.city} Artisan Workshop`,
              title: 'Exchange Request Registered',
              description: `Replacement requested: ${exchangeDetails}. Reason: ${reason}`,
              completed: true,
              current: true,
            },
          ],
        };
      })
    );

    const targetOrder = orders.find((o) => o.id === orderId);
    if (targetOrder) {
      // Notify Artisan
      const artisanNotif: AppNotification = {
        id: 'notif_artisan_exch_' + Date.now(),
        recipientRole: 'artisan',
        recipientId: artisanProfile.id,
        title: '🔁 Product Exchange Requested',
        message: `Customer ${targetOrder.shippingDetails.fullName} requested exchange for Order #${targetOrder.trackingId}. Preferred replacement: ${exchangeDetails}.`,
        type: 'order_received',
        orderId: targetOrder.id,
        timestamp: Date.now(),
        read: false,
      };

      // Notify Buyer
      const buyerNotif: AppNotification = {
        id: 'notif_buyer_exch_' + Date.now(),
        recipientRole: 'customer',
        recipientId: targetOrder.customerId,
        title: '✓ Exchange Request Registered',
        message: `Your exchange request for Order #${targetOrder.trackingId} has been sent to the artisan. Replacement tracking: ${exchangeTrackingId}.`,
        type: 'order_received',
        orderId: targetOrder.id,
        timestamp: Date.now() + 5,
        read: false,
      };

      setNotifications((prev) => [buyerNotif, artisanNotif, ...prev]);
    }
    showToast('✓ Exchange request registered! Artisan has been notified.');
  };

  // Artisan Order Status Update & Notification to Buyer
  const handleUpdateOrderStatus = async (
    orderId: string,
    newStatus: OrderStatus,
    courierPartner?: string,
    note?: string,
    trackingId?: string
  ) => {
    const targetOrder = orders.find((o) => o.id === orderId);
    const displayRef = targetOrder ? targetOrder.orderCode || targetOrder.trackingId : orderId;
    const effectiveCourier = courierPartner || targetOrder?.courierPartner;
    let resolvedOrderMeta: Order | undefined = targetOrder;

    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus, courierPartner: effectiveCourier, trackingId, note }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 400 || res.status === 409) {
        showToast(`⚠️ ${data?.error || 'Order status transition rejected by server.'}`);
        return;
      }
      if (data?.catalogSnapshot) {
        applyCatalogSnapshot(data.catalogSnapshot);
      }
      if (data?.order) {
        resolvedOrderMeta = { ...(targetOrder || {}), ...data.order };
        setOrders((prev) =>
          prev.map((o) => (o.id === orderId ? { ...o, ...data.order } : o))
        );
      } else {
        setOrders((prev) =>
          prev.map((o) => {
            if (o.id !== orderId) return o;
            const updatedTimeline = [
              ...(o.trackingTimeline || []),
              {
                date: new Date().toLocaleDateString('en-IN', {
                  day: 'numeric',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                }),
                location: o.courierHub || `${o.shippingDetails.city} Regional Hub`,
                title: `Status: ${newStatus}`,
                description: note || `Order updated by artisan to ${newStatus}.`,
                completed: true,
                current: true,
              },
            ];
            return {
              ...o,
              status: newStatus,
              courierPartner: effectiveCourier || o.courierPartner,
              trackingId: trackingId || o.trackingId,
              trackingTimeline: updatedTimeline,
            };
          })
        );
      }
    } catch {
      // Fallback if server was temporarily unavailable for legacy local orders
      setOrders((prev) =>
        prev.map((o) =>
          o.id === orderId
            ? {
                ...o,
                status: newStatus,
                courierPartner: effectiveCourier || o.courierPartner,
                trackingId: trackingId || o.trackingId,
              }
            : o
        )
      );
    }

    if (resolvedOrderMeta) {
      const notifCourier = resolvedOrderMeta.courierPartner || effectiveCourier || 'Manual Artisan Dispatch';
      const notifTrack = resolvedOrderMeta.trackingId ? ` (Tracking: ${resolvedOrderMeta.trackingId})` : '';
      const customerNotif: AppNotification = {
        id: 'notif_cust_status_' + Date.now(),
        recipientRole: 'customer',
        recipientId: resolvedOrderMeta.customerId,
        title: `🚚 Order ${displayRef} ${newStatus}`,
        message: `Your handmade order has been updated to "${newStatus}" by ${artisanProfile.name}. Courier: ${notifCourier}${notifTrack}.`,
        type: newStatus === 'Delivered' ? 'order_delivered' : 'order_dispatched',
        orderId: resolvedOrderMeta.id,
        timestamp: Date.now(),
        read: false,
      };

      setNotifications((prev) => [customerNotif, ...prev]);
      showToast(`Order ${displayRef} updated to "${newStatus}". Customer notified!`);
    }
  };

  // Publish / Edit Product
  const handleProductPublished = (newProd: Product) => {
    // Unmark from deleted list if ID was reused
    try {
      const deletedRaw = localStorage.getItem('kalakriti_deleted_product_ids');
      const deletedIds: string[] = deletedRaw ? JSON.parse(deletedRaw) : [];
      const updated = deletedIds.filter((id) => id !== newProd.id);
      localStorage.setItem('kalakriti_deleted_product_ids', JSON.stringify(updated));
    } catch {
      // Ignore
    }

    setProducts((prev) => {
      const exists = prev.some((p) => p.id === newProd.id);
      if (exists) {
        return prev.map((p) => (p.id === newProd.id ? newProd : p));
      }
      return [newProd, ...prev];
    });

    // Real-time Notification for Product Publication
    const pubNotif: AppNotification = {
      id: 'notif_pub_' + Date.now(),
      recipientRole: 'artisan',
      recipientId: artisanProfile.id,
      title: '🎉 Product Published to Catalog!',
      message: `"${newProd.name}" is now live in the Master Catalog & Customer Marketplace.`,
      type: 'order_placed',
      timestamp: Date.now(),
      read: false,
    };
    setNotifications((prev) => [pubNotif, ...prev]);
    showToast(`✨ Product "${newProd.name.slice(0, 25)}..." published successfully!`);
  };

  // Persistent Delete Product & Associated Delivery/Order Requests
  const handleDeleteProduct = (productId: string) => {
    const targetProduct = products.find((p) => p.id === productId);
    const prodName = targetProduct?.name;

    setProducts((prev) => prev.filter((p) => p.id !== productId));
    setCart((prev) => prev.filter((item) => item.product.id !== productId));

    // Cascade delete: Remove orders and delivery requests containing this product
    setOrders((prev) =>
      prev.filter((order) => !order.items.some((item) => item.productId === productId))
    );

    // Cascade delete: Remove customization requests for this product
    setCustomizations((prev) =>
      prev.filter((cust) => cust.productId !== productId)
    );

    // Cascade delete: Clean up notifications referencing this product
    setNotifications((prev) =>
      prev.filter((notif) => {
        if (prodName && notif.message.includes(prodName)) return false;
        return true;
      })
    );

    // Persist to deleted IDs set so it NEVER reappears
    try {
      const deletedRaw = localStorage.getItem('kalakriti_deleted_product_ids');
      const deletedIds: string[] = deletedRaw ? JSON.parse(deletedRaw) : [];
      if (!deletedIds.includes(productId)) {
        deletedIds.push(productId);
        localStorage.setItem('kalakriti_deleted_product_ids', JSON.stringify(deletedIds));
      }
    } catch {
      // Ignore
    }

    setSelectedProduct(null);
    showToast('🗑️ Product and associated delivery & order requests deleted.');
  };

  // Customization Request Handlers
  const handleRequestCustomization = async (
    reqData: Omit<CustomizationRequest, 'id' | 'createdAt' | 'status'>
  ) => {
    const newReq: CustomizationRequest = {
      ...reqData,
      id: 'cust_' + Date.now(),
      createdAt: Date.now(),
      status: 'Pending',
    };

    // Supabase sync (with strict field validation & error reporting)
    if (supabase) {
      try {
        const nowIso = new Date(newReq.createdAt).toISOString();
        const payload = {
          id: newReq.id,
          product_id: newReq.productId,
          product_name: newReq.productName,
          product_price: newReq.productPrice,
          product_image: newReq.productImage || null,
          product_emoji: newReq.productEmoji || '🧵',
          artisan_id: newReq.artisanId,
          artisan_name: newReq.artisanName,
          artisan_location: newReq.artisanLocation || null,
          customer_id: newReq.customerId,
          customer_name: newReq.customerName,
          customer_phone: newReq.customerPhone || null,
          customer_email: newReq.customerEmail || null,
          color: newReq.color,
          pattern: newReq.pattern,
          print_design: newReq.printDesign || null,
          shape: newReq.shape || null,
          size: newReq.size,
          quantity: newReq.quantity || 1,
          reference_image_url: newReq.referenceImage || null,
          message: newReq.message || '',
          status: 'Pending',
          created_at: nowIso,
          updated_at: nowIso,
        };

        const { error } = await supabase.from('customization_requests').insert([payload]);
        if (error) {
          console.error('[Supabase Error] Failed to insert customization request:', error);
          throw new Error(error.message || 'Unable to send customization request. Please try again.');
        }
      } catch (err) {
        console.error('[Supabase Error] Exception saving customization request:', err);
        throw err;
      }
    }

    // State synchronization after successful insert (deduplicated)
    setCustomizations((prev) => [newReq, ...prev.filter((p) => p.id !== newReq.id)]);
    await refreshCustomizations();

    // Notify Artisan
    const artisanNotif: AppNotification = {
      id: 'notif_artisan_cust_' + Date.now(),
      recipientRole: 'artisan',
      recipientId: reqData.artisanId,
      title: '✨ New Custom Craft Request',
      message: `${reqData.customerName} requested a custom variant for "${reqData.productName}" (Color: ${reqData.color}, Size: ${reqData.size}, Qty: ${reqData.quantity || 1}).`,
      type: 'order_received',
      timestamp: Date.now(),
      read: false,
    };

    // Notify Buyer
    const buyerNotif: AppNotification = {
      id: 'notif_buyer_cust_' + Date.now(),
      recipientRole: 'customer',
      title: '✓ Customization Request Sent',
      message: `Your custom craft request for "${reqData.productName}" was delivered directly to ${reqData.artisanName}.`,
      type: 'order_received',
      timestamp: Date.now() + 2,
      read: false,
    };

    setNotifications((prev) => [buyerNotif, artisanNotif, ...prev]);
    showToast('✓ Custom craft request sent directly to artisan!');
  };

  const handleUpdateCustomizationStatus = async (
    id: string,
    status: 'Accepted' | 'Declined' | 'Changes Requested',
    details?: { agreedPrice?: number; estimatedDays?: number; estimatedPrice?: number; artisanResponse?: string }
  ) => {
    const estPrice = details?.estimatedPrice ?? details?.agreedPrice;
    setCustomizations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, status, ...details, estimatedPrice: estPrice ?? c.estimatedPrice } : c))
    );

    // Sync to Supabase
    if (supabase) {
      try {
        await supabase
          .from('customization_requests')
          .update({
            status,
            artisan_response: details?.artisanResponse,
            estimated_days: details?.estimatedDays,
            estimated_price: estPrice,
            updated_at: new Date().toISOString(),
          })
          .eq('id', id);
      } catch (err) {
        console.warn('Supabase status update error:', err);
      }
    }

    const targetReq = customizations.find((c) => c.id === id);
    if (targetReq) {
      const buyerNotif: AppNotification = {
        id: 'notif_cust_update_' + Date.now(),
        recipientRole: 'customer',
        title:
          status === 'Accepted'
            ? '✨ Customization Request Accepted!'
            : status === 'Changes Requested'
            ? '🎨 Artisan Suggested Adjustments'
            : 'Customization Request Update',
        message:
          status === 'Accepted'
            ? `${targetReq.artisanName} accepted your custom craft request for "${targetReq.productName}"! Estimated time: ~${details?.estimatedDays || 7} days.`
            : status === 'Changes Requested'
            ? `${targetReq.artisanName} reviewed your request for "${targetReq.productName}" and suggested modifications: "${details?.artisanResponse || 'Please check requested adjustments'}".`
            : `${targetReq.artisanName} was unable to accept your request: "${details?.artisanResponse || 'Capacity reached'}".`,
        type: 'order_received',
        timestamp: Date.now(),
        read: false,
      };

      setNotifications((prev) => [buyerNotif, ...prev]);
    }

    showToast(
      status === 'Accepted'
        ? '✓ Custom craft request accepted!'
        : status === 'Changes Requested'
        ? '✓ Modification proposal sent to customer!'
        : 'Custom request declined.'
    );
  };

  const handleNotificationClick = (notif: AppNotification) => {
    // Mark as read
    setNotifications((prev) =>
      prev.map((n) => (n.id === notif.id ? { ...n, read: true } : n))
    );
    setIsNotificationsOpen(false);

    if (notif.orderId) {
      if (currentRole === 'artisan') {
        setActiveView('artisan-dashboard');
      } else {
        setActiveView('my-orders');
      }
    }
  };

  // 0. Dedicated Admin Portal Route (accessible from Login screen, protected by server Admin Passkey)
  if (activeView === 'admin') {
    return (
      <div className="min-h-screen bg-[#F8F5F2] text-[#3E2723] p-4 sm:p-8">
        <div className="max-w-7xl mx-auto">
          <AdminView
            products={products}
            orders={orders}
            artisanProfile={artisanProfile}
            onSyncOrderFromServer={(updatedOrder, catalogSnapshot) => {
              if (catalogSnapshot) {
                applyCatalogSnapshot(catalogSnapshot);
              }
              setOrders((prev) =>
                prev.map((o) => (o.id === updatedOrder.id ? { ...o, ...updatedOrder } : o))
              );
              if (updatedOrder.paymentStatus === 'Successful') {
                const ref = updatedOrder.orderCode || updatedOrder.trackingId;
                const payNotif: AppNotification = {
                  id: 'notif_pay_verified_' + Date.now(),
                  recipientRole: 'customer',
                  recipientId: updatedOrder.customerId,
                  title: '✓ Payment Verified',
                  message: `Payment for order ${ref} (₹${updatedOrder.totalAmount.toLocaleString('en-IN')}) has been verified.`,
                  type: 'order_placed',
                  orderId: updatedOrder.id,
                  timestamp: Date.now(),
                  read: false,
                };
                setNotifications((prev) => [payNotif, ...prev]);
              }
            }}
            onExitAdmin={() => setActiveView(getInitialView(authSession))}
          />
        </div>
      </div>
    );
  }

  // 1. Unauthenticated or Explicit Login View
  if (!authSession || !authSession.isAuthenticated || activeView === 'login') {
    return (
      <>
        {/* Toast Notification Banner */}
        {toastMessage && (
          <div className="fixed top-8 left-1/2 -translate-x-1/2 z-50 bg-[#3E2723] text-white px-5 py-2.5 rounded-full shadow-2xl text-xs font-semibold flex items-center gap-2 border border-[#E6D5C3]/30 animate-in fade-in slide-in-from-top-3">
            <Sparkles className="w-4 h-4 text-[#A68B6D]" />
            <span>{toastMessage}</span>
          </div>
        )}

        <KalaKritiLoginView
          onLoginSuccess={handleLoginSuccess}
          onOpenAskAi={() => setIsAskAiOpen(true)}
          onOpenAdmin={() => setActiveView('admin')}
          initialStep="choose-role"
        />

        {/* AI Assistant Chat Modal */}
        <AskKalaKritiAiModal
          isOpen={isAskAiOpen}
          onClose={() => setIsAskAiOpen(false)}
        />
      </>
    );
  }

  // 2. Customer Type Selection step (if customer logged in but needs to pick/switch type)
  if (activeView === 'customer-type-select') {
    return (
      <>
        {/* Toast Notification Banner */}
        {toastMessage && (
          <div className="fixed top-8 left-1/2 -translate-x-1/2 z-50 bg-[#3E2723] text-white px-5 py-2.5 rounded-full shadow-2xl text-xs font-semibold flex items-center gap-2 border border-[#E6D5C3]/30 animate-in fade-in slide-in-from-top-3">
            <Sparkles className="w-4 h-4 text-[#A68B6D]" />
            <span>{toastMessage}</span>
          </div>
        )}

        <KalaKritiLoginView
          onLoginSuccess={handleLoginSuccess}
          onOpenAskAi={() => setIsAskAiOpen(true)}
          initialStep="customer-type-select"
          pendingCustomerSession={authSession}
        />

        {/* AI Assistant Chat Modal */}
        <AskKalaKritiAiModal
          isOpen={isAskAiOpen}
          onClose={() => setIsAskAiOpen(false)}
        />
      </>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F5F2] text-[#3E2723] selection:bg-[#8B5E34]/20 selection:text-[#8B5E34]">
      {/* Toast Notification Banner */}
      {toastMessage && (
        <div className="fixed top-24 left-1/2 -translate-x-1/2 z-50 bg-[#3E2723] text-white px-5 py-2.5 rounded-full shadow-2xl text-xs font-semibold flex items-center gap-2 border border-[#E6D5C3]/30 animate-in fade-in slide-in-from-top-3">
          <Sparkles className="w-4 h-4 text-[#A68B6D]" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Header Navigation with Portal Selector Switcher & Role Badging */}
      <Navbar
        currentRole={currentRole}
        onRoleChange={() => {}}
        activeView={activeView}
        onNavigate={handleGuardedNavigate}
        cartCount={cart.reduce((sum, i) => sum + i.quantity, 0)}
        notifications={notifications}
        onOpenNotifications={() => setIsNotificationsOpen(true)}
        onOpenCart={() => setIsCartOpen(true)}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onOpenPortalSelect={() => {
          if (authSession?.role === 'customer') {
            setActiveView('customer-type-select');
          } else {
            showToast('Artisans operate exclusively in the Artisan Workshop.');
          }
        }}
        authSession={authSession}
        onLogout={handleLogout}
        onSwitchCustomerType={handleSwitchCustomerType}
        onOpenCustomerTypeSelect={() => setActiveView('customer-type-select')}
      />


      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {activeView === 'home' && (
          <CustomerShop
            products={products}
            onSelectProduct={handleSelectProduct}
            onAddToCart={(e, p) => handleAddToCart(e, p)}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            cart={cart}
            onNavigateToArtisan={() => handleGuardedNavigate('artisan-dashboard')}
            wishlistIds={wishlistIds}
            onToggleWishlist={handleToggleWishlist}
            reviews={reviews}
            orders={orders}
            activityEvents={activityEvents}
            authSession={authSession}
            onTrackSearch={(q) => trackActivity({ eventType: 'search', searchQuery: q })}
          />
        )}

        {activeView === 'my-orders' && (
          <CustomerOrdersView
            orders={orders}
            customizations={customizations}
            authSession={authSession}
            onOpenProduct={(productId) => {
              const p = products.find((x) => x.id === productId);
              if (p) handleSelectProduct(p);
            }}
            onNavigateToShop={() => setActiveView('home')}
            savedShippingDetails={savedShippingDetails}
            onUpdateShippingDetails={(d) => {
              setSavedShippingDetails(d);
              showToast('✓ Customer delivery details updated.');
            }}
            onCancelOrder={handleCancelOrder}
            onRequestReturn={handleRequestReturn}
            onRequestExchange={handleRequestExchange}
          />
        )}

        {activeView === 'checkout' && (
          <CheckoutView
            items={cart}
            products={products}
            customerId={authSession?.userId}
            defaultShipping={savedShippingDetails}
            onOrderPlaced={handleOrderPlaced}
            onApplyCatalogSnapshot={applyCatalogSnapshot}
            onCancelOrder={handleCancelOrder}
            onBackToCart={() => {
              setActiveView('home');
              setIsCartOpen(true);
            }}
          />
        )}

        {activeView === 'artisan-dashboard' && (
          <ArtisanDashboardView
            profile={artisanProfile}
            onUpdateProfile={(p) => {
              setArtisanProfile(p);
              showToast('✓ Artisan profile saved with non-negative experience validation.');
            }}
            products={products}
            orders={orders}
            reviews={reviews}
            customizations={customizations}
            onRefreshCustomizations={refreshCustomizations}
            onUpdateCustomizationStatus={handleUpdateCustomizationStatus}
            onProductPublished={handleProductPublished}
            onDeleteProduct={handleDeleteProduct}
            onUpdateOrderStatus={handleUpdateOrderStatus}
            onSelectProduct={handleSelectProduct}
            onOpenAskAi={() => setIsAskAiOpen(true)}
          />
        )}

        {activeView === 'b2b' && (
          <B2BView
            products={products}
            onOpenProduct={handleSelectProduct}
          />
        )}

        {activeView === 'catalog' && (
          <WebCatalogView
            products={products}
            onSelectProduct={handleSelectProduct}
          />
        )}
      </main>

      {/* Persistent Floating "Ask KalaKriti AI" Button */}
      <button
        type="button"
        onClick={() => setIsAskAiOpen(true)}
        className="fixed bottom-6 right-6 z-40 flex items-center gap-2 px-5 py-3.5 bg-[#8B5E34] hover:bg-[#734B26] text-white rounded-full shadow-2xl hover:scale-105 active:scale-95 transition-all border border-[#E6D5C3]"
        title="Ask KalaKriti AI Assistant"
      >
        <Bot className="w-5 h-5" />
        <span className="text-xs font-bold font-serif tracking-wide">
          Ask KalaKriti AI
        </span>
        <Sparkles className="w-3.5 h-3.5 text-[#E6D5C3]" />
      </button>

      {/* AI Assistant Chat Modal */}
      <AskKalaKritiAiModal
        isOpen={isAskAiOpen}
        onClose={() => setIsAskAiOpen(false)}
      />

      {/* Cart Drawer */}
      <CartDrawer
        isOpen={isCartOpen}
        onClose={() => setIsCartOpen(false)}
        items={cart}
        onUpdateQty={handleUpdateCartQty}
        onRemoveItem={handleRemoveCartItem}
        onProceedToCheckout={() => {
          setIsCartOpen(false);
          setActiveView('checkout');
        }}
        savedForLater={savedForLater}
        onSaveForLater={handleSaveForLater}
        onMoveToCart={handleMoveToCart}
        onRemoveSaved={handleRemoveSaved}
      />

      {/* Notification Drawer */}
      <NotificationCenter
        notifications={notifications}
        isOpen={isNotificationsOpen}
        onClose={() => setIsNotificationsOpen(false)}
        onMarkAllRead={() => {
          setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
          showToast('All notifications marked as read.');
        }}
        onNotificationClick={handleNotificationClick}
        currentRole={currentRole}
      />

      {/* Product Detail Modal */}
      <ProductDetailModal
        product={selectedProduct}
        isOpen={!!selectedProduct}
        onClose={() => setSelectedProduct(null)}
        onAddToCart={(p) => handleAddToCart(null, p)}
        onBuyNow={handleDirectBuyNow}
        currentArtisanProfile={artisanProfile}
        currentRole={currentRole}
        onDeleteProduct={handleDeleteProduct}
        onEditProduct={() => {
          setSelectedProduct(null);
          setActiveView('artisan-dashboard');
        }}
        onRequestCustomization={handleRequestCustomization}
        authSession={authSession}
        onRequireLogin={() => {
          setSelectedProduct(null);
          setActiveView('login');
        }}
        isWishlisted={selectedProduct ? wishlistIds.includes(selectedProduct.id) : false}
        onToggleWishlist={handleToggleWishlist}
        reviews={reviews}
        customerOrders={orders}
        onAddReview={handleAddReview}
        onEditReview={handleEditReview}
        onDeleteReview={handleDeleteReview}
        onArtisanReplyReview={handleArtisanReplyReview}
      />

      {/* Footer */}
      <footer className="bg-[#3E2723] text-[#F8F5F2] border-t border-[#8B5E34]/30 mt-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
          <div className="flex flex-wrap items-center justify-between gap-6 pb-8 border-b border-[#E6D5C3]/20">
            <KalaKritiLogo size="md" showSubtitle={true} textColor="text-white" />
            <div className="flex items-center gap-6 text-xs text-[#E6D5C3]">
              {authSession?.role === 'customer' ? (
                <>
                  <button
                    type="button"
                    onClick={() => handleGuardedNavigate('home')}
                    className="hover:text-white transition-colors"
                  >
                    Customer Shop
                  </button>
                  <button
                    type="button"
                    onClick={() => handleGuardedNavigate('my-orders')}
                    className="hover:text-white transition-colors"
                  >
                    Live Delivery Tracking
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchCustomerType(authSession.customerType === 'b2b' ? 'individual' : 'b2b')}
                    className="hover:text-white transition-colors underline decoration-dotted"
                  >
                    {authSession.customerType === 'b2b' ? 'Switch to Retail Shop' : 'Switch to B2B Wholesale'}
                  </button>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="hover:text-[#E8927C] transition-colors"
                  >
                    Sign Out ({authSession.userName})
                  </button>
                </>
              ) : authSession?.role === 'artisan' ? (
                <>
                  <button
                    type="button"
                    onClick={() => handleGuardedNavigate('artisan-dashboard')}
                    className="hover:text-white font-medium transition-colors"
                  >
                    Artisan Workshop
                  </button>
                  <span className="text-[#A68B6D]">|</span>
                  <span className="text-[#E6D5C3]/70 text-xs">
                    Signed in as Radhaben
                  </span>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="hover:text-[#E8927C] transition-colors"
                  >
                    Sign Out
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setActiveView('login')}
                  className="hover:text-white transition-colors"
                >
                  Sign In
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 text-xs text-[#A68B6D]">
            <p>
              © {new Date().getFullYear()} KalaKriti Artisan Marketplace. Empowering Indian master craftspeople with direct UPI QR commerce and AI-powered storytelling.
            </p>
            <p className="flex items-center gap-1 text-[#E6D5C3]">
              Crafted with <Heart className="w-3.5 h-3.5 text-[#8B5E34] fill-[#8B5E34]" /> for Indian Heritage
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
