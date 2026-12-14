import { Product, Order, UserActivityEvent } from '../types';

export interface RecommendationSection {
  key: 'recommended' | 'wishlist' | 'purchases' | 'explore' | 'trending';
  title: string;
  titleHi: string;
  subtitle: string;
  subtitleHi: string;
  products: Product[];
}

export function buildRecommendationSections(
  allProducts: Product[],
  activityEvents: UserActivityEvent[],
  wishlistIds: string[],
  orders: Order[],
  currentUserId?: string
): RecommendationSection[] {
  // Strictly published and in-stock products
  const eligible = allProducts.filter((p) => p.status === 'published' && (p.quantity ?? 0) > 0);
  if (eligible.length === 0) return [];

  const productById = new Map(eligible.map((p) => [p.id, p]));
  const wishlistSet = new Set(wishlistIds);

  // Build category & keyword affinity from user activity
  const categoryWeights = new Map<string, number>();
  const searchTerms: string[] = [];
  const priceSamples: number[] = [];

  const addWeight = (cat: string | undefined, w: number) => {
    if (!cat) return;
    categoryWeights.set(cat, (categoryWeights.get(cat) || 0) + w);
  };

  for (const ev of activityEvents) {
    const prod = ev.productId ? productById.get(ev.productId) : undefined;
    const cat = ev.category || prod?.category;
    const price = ev.price ?? prod?.price;
    if (price) priceSamples.push(price);

    if (ev.eventType === 'purchase') addWeight(cat, 5);
    else if (ev.eventType === 'wishlist_add') addWeight(cat, 4);
    else if (ev.eventType === 'cart_add') addWeight(cat, 3);
    else if (ev.eventType === 'view') addWeight(cat, 1.5);
    else if (ev.eventType === 'search' && ev.searchQuery) {
      searchTerms.push(ev.searchQuery.toLowerCase());
    }
  }

  // Also include wishlist & customer orders directly
  const wishlistProducts = wishlistIds
    .map((id) => productById.get(id))
    .filter((p): p is Product => Boolean(p));

  for (const wp of wishlistProducts) {
    addWeight(wp.category, 3.5);
    priceSamples.push(wp.price);
  }

  const userOrders = orders.filter(
    (o) =>
      o.status !== 'Cancelled' &&
      (!currentUserId || o.customerId === currentUserId || o.buyerId === currentUserId)
  );
  const purchasedProductIds = new Set<string>();
  const purchasedCategories = new Set<string>();
  const purchasedArtisans = new Set<string>();

  for (const ord of userOrders) {
    for (const item of ord.items) {
      purchasedProductIds.add(item.productId);
      purchasedCategories.add(item.category);
      purchasedArtisans.add(item.artisanId);
      addWeight(item.category, 4.5);
      priceSamples.push(item.price);
    }
  }

  const avgPrice =
    priceSamples.length > 0
      ? priceSamples.reduce((a, b) => a + b, 0) / priceSamples.length
      : null;

  const scoreProduct = (p: Product): number => {
    let score = (categoryWeights.get(p.category) || 0) * 10;
    if (avgPrice) {
      const diffRatio = Math.abs(p.price - avgPrice) / Math.max(avgPrice, 1);
      score += Math.max(0, 6 - diffRatio * 6);
    }
    const textBlob = `${p.name} ${p.craftTechnique} ${p.materials} ${p.tags.join(' ')}`.toLowerCase();
    for (const term of searchTerms.slice(0, 8)) {
      if (term.length >= 2 && textBlob.includes(term)) {
        score += 8;
      }
    }
    score += Math.min(10, (p.sold || 0) * 0.4 + (p.views || 0) * 0.03);
    return score;
  };

  const hasPersonalSignals =
    activityEvents.length > 0 || wishlistProducts.length > 0 || purchasedProductIds.size > 0;

  const usedIds = new Set<string>();

  // 1. Recommended for You
  const rankedRecommended = [...eligible].sort((a, b) => scoreProduct(b) - scoreProduct(a));
  const recommendedForYou = rankedRecommended.slice(0, 4);
  recommendedForYou.forEach((p) => usedIds.add(p.id));

  // 2. Similar to Your Wishlist
  let similarToWishlist: Product[] = [];
  if (wishlistProducts.length > 0) {
    const wishCats = new Set(wishlistProducts.map((w) => w.category));
    const wishAvg =
      wishlistProducts.reduce((s, w) => s + w.price, 0) / wishlistProducts.length;
    similarToWishlist = [...eligible]
      .filter((p) => !wishlistSet.has(p.id) && !usedIds.has(p.id))
      .sort((a, b) => {
        const aCat = wishCats.has(a.category) ? 20 : 0;
        const bCat = wishCats.has(b.category) ? 20 : 0;
        const aPrice = Math.max(0, 8 - (Math.abs(a.price - wishAvg) / Math.max(wishAvg, 1)) * 8);
        const bPrice = Math.max(0, 8 - (Math.abs(b.price - wishAvg) / Math.max(wishAvg, 1)) * 8);
        return bCat + bPrice - (aCat + aPrice);
      })
      .slice(0, 4);
  }
  if (similarToWishlist.length === 0) {
    similarToWishlist = eligible
      .filter((p) => !usedIds.has(p.id) && !wishlistSet.has(p.id))
      .slice(0, 4);
  }
  similarToWishlist.forEach((p) => usedIds.add(p.id));

  // 3. Based on Your Previous Purchases
  let basedOnPurchases: Product[] = [];
  if (purchasedProductIds.size > 0) {
    basedOnPurchases = [...eligible]
      .filter((p) => !purchasedProductIds.has(p.id) && !usedIds.has(p.id))
      .sort((a, b) => {
        const aScore =
          (purchasedCategories.has(a.category) ? 15 : 0) +
          (purchasedArtisans.has(a.artisanId) ? 10 : 0) +
          (a.sold || 0) * 0.2;
        const bScore =
          (purchasedCategories.has(b.category) ? 15 : 0) +
          (purchasedArtisans.has(b.artisanId) ? 10 : 0) +
          (b.sold || 0) * 0.2;
        return bScore - aScore;
      })
      .slice(0, 4);
  }
  if (basedOnPurchases.length === 0) {
    basedOnPurchases = [...eligible]
      .filter((p) => !usedIds.has(p.id))
      .sort((a, b) => (b.sold || 0) - (a.sold || 0))
      .slice(0, 4);
  }
  basedOnPurchases.forEach((p) => usedIds.add(p.id));

  // 4. Explore Indian Handicrafts (category-diverse discovery)
  const seenCategories = new Set<string>();
  const exploreHandicrafts: Product[] = [];
  for (const p of eligible) {
    if (usedIds.has(p.id)) continue;
    if (!seenCategories.has(p.category)) {
      exploreHandicrafts.push(p);
      seenCategories.add(p.category);
      usedIds.add(p.id);
    }
    if (exploreHandicrafts.length >= 4) break;
  }
  if (exploreHandicrafts.length < 4) {
    for (const p of eligible) {
      if (!exploreHandicrafts.some((e) => e.id === p.id)) {
        exploreHandicrafts.push(p);
      }
      if (exploreHandicrafts.length >= 4) break;
    }
  }

  // 5. Trending Products
  const trendingProducts = [...eligible]
    .sort((a, b) => (b.sold || 0) * 4 + (b.views || 0) - ((a.sold || 0) * 4 + (a.views || 0)))
    .slice(0, 4);

  const sections: RecommendationSection[] = [
    {
      key: 'recommended',
      title: 'Recommended for You',
      titleHi: 'आपके लिए अनुशंसित',
      subtitle: hasPersonalSignals
        ? 'Curated from your browsing, searches & craft preferences'
        : 'Handpicked heritage pieces curated for first-time visitors',
      subtitleHi: hasPersonalSignals
        ? 'आपकी पसंद और खोज के आधार पर चुने गए शिल्प'
        : 'नए ग्राहकों के लिए विशेष रूप से चुने गए शिल्प',
      products: recommendedForYou,
    },
    {
      key: 'wishlist',
      title: 'Similar to Your Wishlist',
      titleHi: 'आपकी विशलिस्ट से मिलते-जुलते',
      subtitle:
        wishlistProducts.length > 0
          ? 'Crafts matching the style and price range of your saved items'
          : 'Save items to your wishlist to unlock tailored matches',
      subtitleHi:
        wishlistProducts.length > 0
          ? 'आपके सहेजे गए उत्पादों की शैली से मिलते-जुलते शिल्प'
          : 'समान शिल्प देखने के लिए उत्पादों को विशलिस्ट में जोड़ें',
      products: similarToWishlist,
    },
    {
      key: 'purchases',
      title: 'Based on Your Previous Purchases',
      titleHi: 'आपकी पिछली खरीदारी के आधार पर',
      subtitle:
        purchasedProductIds.size > 0
          ? 'Complementary crafts from traditions and artisans you loved'
          : 'Bestselling verified crafts loved by fellow patrons',
      subtitleHi:
        purchasedProductIds.size > 0
          ? 'आपकी पिछली खरीदारी से जुड़े अन्य शिल्प'
          : 'ग्राहकों द्वारा सबसे अधिक पसंद किए गए शिल्प',
      products: basedOnPurchases,
    },
    {
      key: 'explore',
      title: 'Explore Indian Handicrafts',
      titleHi: 'भारतीय हस्तशिल्प की विविधता देखें',
      subtitle: 'Discover regional crafts across weaving, pottery, woodwork & folk art',
      subtitleHi: 'विभिन्न राज्यों की पारंपरिक कलाओं का संगम',
      products: exploreHandicrafts,
    },
    {
      key: 'trending',
      title: 'Trending Products',
      titleHi: 'लोकप्रिय और ट्रेंडिंग शिल्प',
      subtitle: 'Most viewed and ordered handmade creations across KalaKriti',
      subtitleHi: 'कलाकृति पर सबसे अधिक देखे और खरीदे गए उत्पाद',
      products: trendingProducts,
    },
  ];

  return sections.filter((sec) => sec.products.length > 0);
}
