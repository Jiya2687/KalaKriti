import React, { useState, useMemo, useRef } from 'react';
import {
  Product,
  CartItem,
  ProductReview,
  Order,
  UserActivityEvent,
  AuthSession,
  VisualSearchResult,
  CustomizationRequest,
} from '../types';
import { ProductCard } from './ProductCard';
import { useLanguage } from '../context/LanguageContext';
import { buildRecommendationSections } from '../lib/recommendations';
import {
  Sparkles,
  SlidersHorizontal,
  ArrowRight,
  ShieldCheck,
  Truck,
  QrCode,
  Search,
  Mic,
  Volume2,
  X,
  Camera,
  Heart,
  Loader2,
  RefreshCw,
  ShoppingBag,
  AlertCircle,
  Palette,
  Clock,
  CheckCircle2,
  XCircle,
} from 'lucide-react';

interface CustomerShopProps {
  products: Product[];
  onSelectProduct: (product: Product) => void;
  onAddToCart: (e: React.MouseEvent, product: Product) => void;
  searchQuery: string;
  onSearchChange?: (query: string) => void;
  cart?: CartItem[];
  onNavigateToArtisan?: () => void;
  wishlistIds?: string[];
  onToggleWishlist?: (product: Product) => void;
  reviews?: ProductReview[];
  orders?: Order[];
  activityEvents?: UserActivityEvent[];
  authSession?: AuthSession | null;
  onTrackSearch?: (query: string) => void;
  customizations?: CustomizationRequest[];
  onRequestCustomization?: (product: Product) => void;
  onViewCustomizationOrders?: () => void;
}

const compressVisualQueryImage = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read selected image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported or corrupted image file.'));
      img.onload = () => {
        const maxDim = 900;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(reader.result as string);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });

export const CustomerShop: React.FC<CustomerShopProps> = ({
  products,
  onSelectProduct,
  onAddToCart,
  searchQuery,
  onSearchChange,
  cart = [],
  onNavigateToArtisan,
  wishlistIds = [],
  onToggleWishlist,
  reviews = [],
  orders = [],
  activityEvents = [],
  authSession,
  onTrackSearch,
  customizations = [],
  onRequestCustomization,
  onViewCustomizationOrders,
}) => {
  const { language, t } = useLanguage();
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [sortBy, setSortBy] = useState<'featured' | 'price-low' | 'price-high' | 'newest'>('featured');
  const [isListening, setIsListening] = useState(false);
  const [voiceStatusText, setVoiceStatusText] = useState('');
  const [shopSection, setShopSection] = useState<'catalog' | 'wishlist' | 'customizations'>('catalog');
  const [customPickerSearch, setCustomPickerSearch] = useState('');

  // Visual Search State
  const visualFileInputRef = useRef<HTMLInputElement>(null);
  const [visualPreview, setVisualPreview] = useState<string | null>(null);
  const [isVisualSearching, setIsVisualSearching] = useState(false);
  const [visualError, setVisualError] = useState<string | null>(null);
  const [visualResult, setVisualResult] = useState<VisualSearchResult | null>(null);

  const wishlistSet = useMemo(() => new Set(wishlistIds), [wishlistIds]);

  // Rating map per productId
  const ratingMap = useMemo(() => {
    const map: Record<string, { avg: number; count: number }> = {};
    const grouped: Record<string, number[]> = {};
    reviews.forEach((r) => {
      if (!grouped[r.productId]) grouped[r.productId] = [];
      grouped[r.productId].push(r.rating);
    });
    Object.entries(grouped).forEach(([pid, vals]) => {
      const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
      map[pid] = { avg: Math.round(avg * 10) / 10, count: vals.length };
    });
    return map;
  }, [reviews]);

  const handleVoiceSearch = () => {
    const SpeechRecognitionAPI =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognitionAPI) {
      setVoiceStatusText(
        language === 'hi'
          ? 'आपके ब्राउज़र में वॉइस रिकॉग्निशन समर्थित नहीं है। नीचे त्वरित खोज चिप्स का उपयोग करें।'
          : 'Voice search not supported in this browser. Please use keyboard or quick search suggestions.'
      );
      setTimeout(() => setVoiceStatusText(''), 4000);
      return;
    }

    try {
      const recognition = new SpeechRecognitionAPI();
      recognition.lang = language === 'hi' ? 'hi-IN' : 'en-IN';
      recognition.continuous = false;
      recognition.interimResults = false;

      recognition.onstart = () => {
        setIsListening(true);
        setVoiceStatusText(
          language === 'hi'
            ? '🎙️ सुन रहे हैं... शिल्प का नाम बोलें (उदा: दुपट्टा, साड़ी, पॉटरी)'
            : '🎙️ Listening... Speak craft item (e.g. Saree, Blue Pottery, Dupatta)'
        );
      };

      recognition.onresult = (event: any) => {
        const transcript = event.results[0][0].transcript;
        if (onSearchChange) {
          onSearchChange(transcript);
        }
        if (onTrackSearch) onTrackSearch(transcript);
        setShopSection('catalog');
        setVoiceStatusText(
          language === 'hi' ? `✓ खोज रहे हैं: "${transcript}"` : `✓ Searching for: "${transcript}"`
        );
        setTimeout(() => setVoiceStatusText(''), 3000);
      };

      recognition.onerror = () => {
        setIsListening(false);
        setVoiceStatusText(
          language === 'hi'
            ? 'माइक्रोफ़ोन एक्सेस विफल रहा या आवाज़ साफ़ नहीं थी। पुनः प्रयास करें।'
            : 'Voice input error. Please check mic permissions or try again.'
        );
        setTimeout(() => setVoiceStatusText(''), 3500);
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognition.start();
    } catch {
      setIsListening(false);
      setVoiceStatusText(
        language === 'hi'
          ? 'माइक्रोफ़ोन प्रारंभ नहीं हो सका।'
          : 'Could not initialize microphone.'
      );
      setTimeout(() => setVoiceStatusText(''), 3000);
    }
  };

  const handleVisualSearchUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setVisualError(
        language === 'hi'
          ? 'कृपया विज़ुअल खोज के लिए JPG, PNG या WEBP फ़ोटो चुनें।'
          : 'Please select a JPG, PNG, or WEBP image for visual search.'
      );
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setVisualError(
        language === 'hi'
          ? 'फ़ोटो का आकार 5MB से कम होना चाहिए।'
          : 'Image size must be under 5MB.'
      );
      return;
    }

    setShopSection('catalog');
    setVisualError(null);
    setVisualResult(null);
    setIsVisualSearching(true);

    try {
      const base64 = await compressVisualQueryImage(file);
      setVisualPreview(base64);

      const publishedCatalog = (products || [])
        .filter((p) => p.status === 'published' && (p.quantity ?? 0) > 0)
        .map((p) => ({
          id: p.id,
          productCode: p.productCode,
          name: p.name,
          category: p.category,
          materials: p.materials,
          color: p.color,
          craftTechnique: p.craftTechnique,
          descriptionEnglish: p.descriptionEnglish,
          tags: p.tags,
          price: p.price,
        }));

      const res = await fetch('/api/gemini/visual-search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: base64,
          catalog: publishedCatalog,
          language,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setVisualError(
          data.error ||
            (language === 'hi'
              ? 'AI विज़ुअल खोज अभी इस फ़ोटो का विश्लेषण नहीं कर सकी। कृपया GEMINI_API_KEY सेटिंग जांचें।'
              : 'AI Visual Search could not analyze this photo right now. Please ensure GEMINI_API_KEY is configured.')
        );
        return;
      }
      setVisualResult(data);
    } catch (err: any) {
      setVisualError(
        err?.message ||
          (language === 'hi'
            ? 'विज़ुअल खोज विफल रही। कृपया कोई दूसरी फ़ोटो आज़माएं।'
            : 'Visual search failed. Please try another photo.')
      );
    } finally {
      setIsVisualSearching(false);
    }
  };

  const clearVisualSearch = () => {
    setVisualPreview(null);
    setVisualResult(null);
    setVisualError(null);
  };

  const categoryOptions = [
    { key: 'All', label: t.allCategories },
    { key: 'Textiles & Weaving', label: t.catTextiles },
    { key: 'Pottery & Ceramics', label: t.catPottery },
    { key: 'Jewelry', label: t.catJewelry },
    { key: 'Woodwork', label: t.catWoodwork },
    { key: 'Metalwork', label: t.catMetalwork },
    { key: 'Home Decor', label: t.catHomeDecor },
    { key: 'Paintings & Art', label: t.catPaintings },
  ];

  const filteredProducts = (products || [])
    .filter((p) => {
      if (!p) return false;
      const matchCat = selectedCategory === 'All' || p.category === selectedCategory;
      if (!searchQuery) return matchCat;

      const q = searchQuery.toLowerCase();
      const matchSearch =
        (p.name && p.name.toLowerCase().includes(q)) ||
        (p.productCode && p.productCode.toLowerCase().includes(q)) ||
        (p.category && p.category.toLowerCase().includes(q)) ||
        (p.artisanName && p.artisanName.toLowerCase().includes(q)) ||
        (p.descriptionHindi && p.descriptionHindi.includes(searchQuery)) ||
        (p.descriptionEnglish && p.descriptionEnglish.toLowerCase().includes(q)) ||
        (Array.isArray(p.tags) && p.tags.some((tg) => typeof tg === 'string' && tg.toLowerCase().includes(q)));

      return matchCat && Boolean(matchSearch);
    })
    .sort((a, b) => {
      const priceA = Number(a?.price) || 0;
      const priceB = Number(b?.price) || 0;
      if (sortBy === 'price-low') return priceA - priceB;
      if (sortBy === 'price-high') return priceB - priceA;
      if (sortBy === 'newest') return (Number(b?.createdAt) || 0) - (Number(a?.createdAt) || 0);
      return (Number(b?.views) || 0) - (Number(a?.views) || 0);
    });

  const wishlistedProducts = useMemo(
    () => (products || []).filter((p) => wishlistSet.has(p.id)),
    [products, wishlistSet]
  );

  const customerCustomizations = useMemo(
    () =>
      (customizations || []).filter((c) =>
        authSession?.userId ? c.customerId === authSession.userId : true
      ),
    [customizations, authSession?.userId]
  );

  const customizableProducts = useMemo(() => {
    const q = customPickerSearch.trim().toLowerCase();
    return (products || []).filter((p) => {
      if (!p || p.status !== 'published') return false;
      if (!q) return true;
      return (
        (p.name && p.name.toLowerCase().includes(q)) ||
        (p.category && p.category.toLowerCase().includes(q)) ||
        (p.artisanName && p.artisanName.toLowerCase().includes(q)) ||
        (p.materials && p.materials.toLowerCase().includes(q))
      );
    });
  }, [products, customPickerSearch]);

  const visualMatches = useMemo(() => {
    if (!visualResult?.matches) return [];
    const byId = new Map((products || []).map((p) => [p.id, p]));
    return visualResult.matches
      .map((m) => {
        const prod = byId.get(m.productId);
        if (!prod || prod.status !== 'published') return null;
        return { product: prod, score: m.score, reason: m.reason };
      })
      .filter((x): x is { product: Product; score: number; reason: string } => Boolean(x));
  }, [visualResult, products]);

  const recommendationSections = useMemo(
    () =>
      buildRecommendationSections(
        products || [],
        activityEvents,
        wishlistIds,
        orders,
        authSession?.userId
      ),
    [products, activityEvents, wishlistIds, orders, authSession?.userId]
  );

  const showPersonalizedShelves =
    shopSection === 'catalog' &&
    selectedCategory === 'All' &&
    !searchQuery.trim() &&
    !visualPreview &&
    recommendationSections.length > 0;

  // Calculate cart qty map for fast lookup
  const cartQtyMap: Record<string, number> = {};
  cart.forEach((item) => {
    cartQtyMap[item.product.id] = (cartQtyMap[item.product.id] || 0) + item.quantity;
  });

  const handleToggleHeart = (_e: React.MouseEvent, product: Product) => {
    if (onToggleWishlist) onToggleWishlist(product);
  };

  return (
    <div className="space-y-8">
      {/* Editorial Heritage Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#3E2723] via-[#5C3818] to-[#8B5E34] text-white p-8 sm:p-12 shadow-xl border border-[#E6D5C3]/30">
        <div className="absolute right-0 top-0 bottom-0 w-1/3 opacity-15 pointer-events-none flex items-center justify-center text-9xl">
          🌸
        </div>

        <div className="relative z-10 max-w-2xl space-y-4">
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-white/15 text-xs font-semibold backdrop-blur-xs text-[#F8F5F2] border border-white/20">
            <Sparkles className="w-3.5 h-3.5 text-[#E6D5C3]" /> {t.heroBadge}
          </div>

          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold font-serif leading-tight tracking-tight text-white">
            {t.heroTitle}
          </h1>

          <p className="text-sm text-[#F8F5F2] leading-relaxed max-w-xl">{t.heroSubtitle}</p>

          <div className="flex flex-wrap items-center gap-4 pt-2 text-xs text-[#F8F5F2]">
            <span className="flex items-center gap-1.5 bg-black/25 px-3 py-1.5 rounded-xl border border-white/10">
              <QrCode className="w-4 h-4 text-[#E6D5C3]" /> {t.heroCommissionFree}
            </span>
            <span className="flex items-center gap-1.5 bg-black/25 px-3 py-1.5 rounded-xl border border-white/10">
              <Truck className="w-4 h-4 text-[#E6D5C3]" /> {t.heroGIAssured}
            </span>
            <span className="flex items-center gap-1.5 bg-black/25 px-3 py-1.5 rounded-xl border border-white/10">
              <ShieldCheck className="w-4 h-4 text-[#E6D5C3]" /> {t.heroArtisanCount}
            </span>
          </div>
        </div>
      </div>

      {/* Customer Portal Search, Voice Assistant & AI Visual Product Search Bar */}
      <div className="bg-white border border-[#E6D5C3] p-4 rounded-3xl shadow-xs space-y-3">
        <div className="flex items-center gap-3 flex-wrap sm:flex-nowrap">
          <div className="relative flex-1 w-full">
            <Search className="absolute left-4 top-3.5 w-4 h-4 text-[#8C7355]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setShopSection('catalog');
                if (onSearchChange) onSearchChange(e.target.value);
              }}
              onBlur={() => {
                if (searchQuery.trim().length >= 2 && onTrackSearch) {
                  onTrackSearch(searchQuery.trim());
                }
              }}
              placeholder={
                language === 'hi'
                  ? 'हस्तशिल्प, शिल्पकार, शहर या सामग्री खोजें (या माइक / फ़ोटो से खोजें)...'
                  : 'Search handicrafts, artisans, categories, or use Voice / Photo search...'
              }
              className="w-full pl-11 pr-32 py-3 bg-[#FAF9F7] border border-[#E6D5C3] rounded-2xl text-xs sm:text-sm text-[#3E2723] placeholder:text-[#A68B6D] focus:outline-hidden focus:ring-2 focus:ring-[#8B5E34]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange && onSearchChange('')}
                className="absolute right-24 top-3 p-1 text-[#8C7355] hover:text-[#3E2723]"
                title={language === 'hi' ? 'खोज साफ़ करें' : 'Clear search'}
              >
                <X className="w-4 h-4" />
              </button>
            )}

            <input
              ref={visualFileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleVisualSearchUpload}
              className="hidden"
            />

            {/* Visual Image Search Button */}
            <button
              type="button"
              onClick={() => visualFileInputRef.current?.click()}
              className="absolute right-12 top-2 p-2 rounded-xl bg-[#FAF9F7] hover:bg-[#F5F1EE] text-[#8B5E34] border border-[#E6D5C3] transition-all flex items-center justify-center cursor-pointer"
              title={
                language === 'hi'
                  ? 'फ़ोटो से समान शिल्प खोजें (AI Visual Search)'
                  : 'Search by Image (AI Visual Product Search)'
              }
            >
              <Camera className="w-4 h-4" />
            </button>

            {/* Voice Assistant Microphone Button */}
            <button
              type="button"
              onClick={handleVoiceSearch}
              className={`absolute right-2 top-2 p-2 rounded-xl transition-all flex items-center justify-center cursor-pointer ${
                isListening
                  ? 'bg-red-500 text-white animate-pulse shadow-md ring-2 ring-red-300'
                  : 'bg-[#8B5E34] text-white hover:bg-[#734B26] shadow-2xs'
              }`}
              title={
                language === 'hi'
                  ? 'वॉइस असिस्टेंट से खोजें (बोलें)'
                  : 'Search with Voice Assistant (Speak)'
              }
            >
              <Mic className={`w-4 h-4 ${isListening ? 'animate-bounce' : ''}`} />
            </button>
          </div>
        </div>

        {/* Voice Status Alert / Feedback */}
        {voiceStatusText && (
          <div className="px-3.5 py-2 bg-[#FAF6F0] border border-[#E6D5C3] rounded-xl text-xs text-[#8B5E34] font-medium flex items-center gap-2 animate-in fade-in">
            <Volume2 className="w-3.5 h-3.5 shrink-0 text-[#8B5E34]" />
            <span>{voiceStatusText}</span>
          </div>
        )}

        {/* Quick Voice & Visual Search Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#8C7355] pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold">
              {language === 'hi' ? 'सुझाव:' : 'Suggestions:'}
            </span>
            {['Kala Cotton Dupatta', 'Terracotta Pot', 'Silver Jhumka', 'Madhubani Painting', 'Sheesham Tray'].map(
              (tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => {
                    setShopSection('catalog');
                    if (onSearchChange) onSearchChange(tag);
                    if (onTrackSearch) onTrackSearch(tag);
                  }}
                  className="px-2.5 py-1 bg-[#FAF9F7] hover:bg-[#F5F1EE] border border-[#E6D5C3] rounded-lg text-[11px] font-medium text-[#6D5843] transition-colors"
                >
                  {tag}
                </button>
              )
            )}
          </div>

          <button
            type="button"
            onClick={() => visualFileInputRef.current?.click()}
            className="text-[11px] font-bold text-[#8B5E34] bg-[#FAF6F0] hover:bg-[#F5F1EE] border border-[#E6D5C3] px-3 py-1 rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Camera className="w-3.5 h-3.5" />
            {language === 'hi' ? 'फ़ोटो अपलोड कर खोजें' : 'Find Similar Craft by Photo'}
          </button>
        </div>

        {/* AI Visual Product Search Active Panel */}
        {(visualPreview || visualError || isVisualSearching) && (
          <div className="mt-3 p-4 bg-[#FAF9F7] border border-[#E6D5C3] rounded-2xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                {visualPreview && (
                  <img
                    src={visualPreview}
                    alt="Uploaded visual search reference"
                    className="w-16 h-16 rounded-xl object-cover border border-[#E6D5C3] bg-white shrink-0"
                  />
                )}
                <div>
                  <h4 className="text-xs font-bold text-[#3E2723] flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-[#8B5E34]" />
                    {language === 'hi' ? 'AI विज़ुअल शिल्प खोज परिणाम' : 'AI Visual Product Search'}
                  </h4>
                  <p className="text-[11px] text-[#6D5843] mt-0.5">
                    {isVisualSearching
                      ? language === 'hi'
                        ? 'लाइव शिल्प संग्रह से पैटर्न, बुनाई, प्राकृतिक सामग्री और रंगों का मिलान किया जा रहा है...'
                        : 'Analyzing patterns, weave, natural materials, and colors against live crafts...'
                      : visualResult?.traits?.summary ||
                        (language === 'hi' ? 'अपलोड की गई फ़ोटो तैयार है' : 'Uploaded image ready')}
                  </p>
                  {visualResult?.traits && (
                    <div className="flex flex-wrap gap-1.5 mt-1.5">
                      {visualResult.traits.craftType && (
                        <span className="text-[10px] font-bold bg-white border border-[#E6D5C3] text-[#8B5E34] px-2 py-0.5 rounded-md">
                          {visualResult.traits.craftType}
                        </span>
                      )}
                      {visualResult.traits.category && (
                        <span className="text-[10px] font-semibold bg-white border border-[#E6D5C3] text-[#3E2723] px-2 py-0.5 rounded-md">
                          {visualResult.traits.category}
                        </span>
                      )}
                      {visualResult.traits.colors?.slice(0, 3).map((c) => (
                        <span
                          key={c}
                          className="text-[10px] bg-white border border-[#E6D5C3] text-[#6D5843] px-2 py-0.5 rounded-md"
                        >
                          {c}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => visualFileInputRef.current?.click()}
                  className="px-3 py-1.5 bg-white hover:bg-[#F5F1EE] border border-[#E6D5C3] rounded-xl text-[11px] font-bold text-[#3E2723] flex items-center gap-1"
                >
                  <RefreshCw className="w-3 h-3" /> {language === 'hi' ? 'फ़ोटो बदलें' : 'Replace Photo'}
                </button>
                <button
                  type="button"
                  onClick={clearVisualSearch}
                  className="px-3 py-1.5 bg-white hover:bg-red-50 border border-[#E6D5C3] rounded-xl text-[11px] font-bold text-[#6D5843] hover:text-red-700"
                >
                  {language === 'hi' ? 'हटाएं' : 'Clear'}
                </button>
              </div>
            </div>

            {isVisualSearching && (
              <div className="flex items-center gap-2 text-xs text-[#8B5E34] py-4 justify-center">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>
                  {language === 'hi'
                    ? 'कलाकृति कारीगरों के समान हस्तनिर्मित उत्पाद खोजे जा रहे हैं...'
                    : 'Finding handcrafted matches from KalaKriti artisans...'}
                </span>
              </div>
            )}

            {visualError && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{visualError}</span>
              </div>
            )}

            {!isVisualSearching && !visualError && visualResult && (
              visualMatches.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5 pt-1">
                  {visualMatches.map(({ product, score, reason }) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      onClick={() => onSelectProduct(product)}
                      onAddToCart={(e) => onAddToCart(e, product)}
                      cartQty={cartQtyMap[product.id] || 0}
                      isWishlisted={wishlistSet.has(product.id)}
                      onToggleWishlist={onToggleWishlist ? handleToggleHeart : undefined}
                      ratingSummary={ratingMap[product.id]}
                      similarityBadge={{ score, reason }}
                      onCustomize={onRequestCustomization ? (_e, p) => onRequestCustomization(p) : undefined}
                    />
                  ))}
                </div>
              ) : (
                <div className="p-6 bg-white border border-[#E6D5C3] rounded-2xl text-center space-y-2">
                  <p className="text-xs font-bold text-[#3E2723]">
                    {language === 'hi'
                      ? 'वर्तमान लाइव स्टॉक में कोई सीधा विज़ुअल मिलान नहीं मिला।'
                      : 'No direct visual matches found in current live stock.'}
                  </p>
                  <p className="text-[11px] text-[#8C7355]">
                    {language === 'hi'
                      ? 'कृपया कोई अन्य फ़ोटो आज़माएं या नीचे दिए गए विशेष शिल्प संग्रह देखें।'
                      : 'Try another photo or browse the personalized craft collections below.'}
                  </p>
                </div>
              )
            )}
          </div>
        )}
      </div>

      {/* Marketplace Catalog vs My Wishlist vs Custom Craft Studio Switcher */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-2 bg-white border border-[#E6D5C3] p-1 rounded-2xl shadow-2xs flex-wrap">
          <button
            type="button"
            onClick={() => setShopSection('catalog')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              shopSection === 'catalog'
                ? 'bg-[#8B5E34] text-white shadow-2xs'
                : 'text-[#6D5843] hover:text-[#3E2723]'
            }`}
          >
            {language === 'hi' ? 'संपूर्ण बाज़ार कैटलॉग' : 'Marketplace Catalog'}
          </button>
          <button
            type="button"
            onClick={() => setShopSection('wishlist')}
            className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
              shopSection === 'wishlist'
                ? 'bg-[#8B5E34] text-white shadow-2xs'
                : 'text-[#6D5843] hover:text-[#3E2723]'
            }`}
          >
            <Heart className={`w-3.5 h-3.5 ${shopSection === 'wishlist' ? 'fill-white' : ''}`} />
            {language === 'hi'
              ? `मेरी विशलिस्ट (${wishlistedProducts.length})`
              : `My Wishlist (${wishlistedProducts.length})`}
          </button>
          {onRequestCustomization && (
            <button
              type="button"
              onClick={() => setShopSection('customizations')}
              className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                shopSection === 'customizations'
                  ? 'bg-[#8B5E34] text-white shadow-2xs'
                  : 'text-[#6D5843] hover:text-[#3E2723]'
              }`}
            >
              <Palette className="w-3.5 h-3.5" />
              {language === 'hi'
                ? `कस्टम शिल्प (${customerCustomizations.length})`
                : `Custom Craft Studio (${customerCustomizations.length})`}
            </button>
          )}
        </div>

        {onRequestCustomization && shopSection !== 'customizations' && (
          <button
            type="button"
            onClick={() => setShopSection('customizations')}
            className="text-xs font-bold text-[#8B5E34] bg-[#FAF6F0] hover:bg-[#F5F1EE] border border-[#E6D5C3] px-3.5 py-2 rounded-2xl flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {language === 'hi'
              ? 'रंग, आकार या नाम बदलवाएं? कस्टम अनुरोध करें'
              : 'Want custom color, shape or engraving? Request Artisan →'}
          </button>
        )}
      </div>

      {/* CUSTOM CRAFT STUDIO SECTION */}
      {shopSection === 'customizations' ? (
        <div className="space-y-6">
          {/* Studio Header Card */}
          <div className="p-6 bg-white border border-[#E6D5C3] rounded-3xl shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <span className="text-[11px] uppercase tracking-wider font-bold text-[#8B5E34] flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  {language === 'hi' ? 'मास्टर कारीगरों से सीधे कस्टमाइज़ करवाएं' : 'Bespoke Craft Customization Studio'}
                </span>
                <h2 className="text-xl font-bold font-serif text-[#3E2723]">
                  {language === 'hi'
                    ? 'अपनी पसंद का शिल्प चुनें — रंग, आकार, सामग्री, नाप व मोनोग्राम बदलें'
                    : 'Customize Any Craft — Color, Shape, Pattern, Material, Engraving & More'}
                </h2>
                <p className="text-xs text-[#8C7355] max-w-2xl">
                  {language === 'hi'
                    ? 'कोई उत्पाद पसंद आया लेकिन अलग रंग, गोल/आयताकार आकार, खास नाप, सामग्री या नाम उत्कीर्णन चाहिए? नीचे किसी भी उत्पाद पर क्लिक कर सीधे कारीगर को कस्टमाइज़ेशन अनुरोध भेजें।'
                    : 'Love a handmade piece but want it in a different color palette, round/square shape, custom dimensions, preferred fabric/material, or with a personalized monogram? Pick any craft below to message the artisan directly.'}
                </p>
              </div>
              {onViewCustomizationOrders && (
                <button
                  type="button"
                  onClick={onViewCustomizationOrders}
                  className="px-4 py-2 text-xs font-bold text-[#8B5E34] bg-[#FAF9F7] hover:bg-[#F5F1EE] border border-[#E6D5C3] rounded-xl flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  {language === 'hi' ? 'मेरे सभी कस्टम अनुरोध देखें' : 'Track Requests in My Orders'}{' '}
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Search picker */}
            <div className="relative max-w-md">
              <Search className="absolute left-3.5 top-3 w-4 h-4 text-[#8C7355]" />
              <input
                type="text"
                value={customPickerSearch}
                onChange={(e) => setCustomPickerSearch(e.target.value)}
                placeholder={
                  language === 'hi'
                    ? 'कस्टमाइज़ करने के लिए उत्पाद, शिल्प या कारीगर खोजें...'
                    : 'Search product, craft or artisan to customize...'
                }
                className="w-full pl-10 pr-4 py-2.5 bg-[#FAF9F7] border border-[#E6D5C3] rounded-xl text-xs text-[#3E2723] placeholder:text-[#A68B6D] focus:outline-hidden focus:ring-2 focus:ring-[#8B5E34]"
              />
            </div>

            {/* Product Picker Grid */}
            {customizableProducts.length === 0 ? (
              <div className="p-8 text-center bg-[#FAF9F7] border border-[#E6D5C3] rounded-2xl text-xs text-[#8C7355]">
                {language === 'hi'
                  ? 'कस्टमाइज़ करने के लिए कोई मिलान उत्पाद नहीं मिला।'
                  : 'No matching products available to customize.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-1">
                {customizableProducts.map((product) => (
                  <div
                    key={`cust-pick-${product.id}`}
                    className="p-4 bg-[#FAF9F7] border border-[#E6D5C3] rounded-2xl flex flex-col justify-between gap-3 hover:border-[#8B5E34]/50 transition-all"
                  >
                    <div className="flex items-start gap-3">
                      <div
                        onClick={() => onSelectProduct(product)}
                        className="w-16 h-16 rounded-xl bg-white border border-[#E6D5C3] flex items-center justify-center shrink-0 overflow-hidden cursor-pointer"
                      >
                        {product.imageEnhanced ? (
                          <img src={product.imageEnhanced} alt={product.name} className="w-full h-full object-cover" />
                        ) : (
                          <span className="text-2xl">{product.emoji}</span>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <h4
                          onClick={() => onSelectProduct(product)}
                          className="text-xs font-bold text-[#3E2723] line-clamp-2 cursor-pointer hover:text-[#8B5E34]"
                        >
                          {product.name}
                        </h4>
                        <p className="text-[11px] text-[#8C7355] truncate mt-0.5">
                          {product.artisanName || (language === 'hi' ? 'मास्टर कारीगर' : 'Master Artisan')} ·{' '}
                          {(product.artisanLocation || '').split(',')[0] || (language === 'hi' ? 'भारत' : 'India')}
                        </p>
                        <p className="text-xs font-bold font-serif text-[#8B5E34] mt-1">
                          ₹{(Number(product.price) || 0).toLocaleString('en-IN')}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      {onRequestCustomization && (
                        <button
                          type="button"
                          onClick={() => onRequestCustomization(product)}
                          className="flex-1 py-2 px-3 bg-[#8B5E34] hover:bg-[#734B26] text-white text-[11px] font-bold rounded-xl flex items-center justify-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          {language === 'hi' ? 'कस्टमाइज़ करें' : 'Customize Color, Shape & More'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onSelectProduct(product)}
                        className="px-3 py-2 bg-white hover:bg-[#F5F1EE] border border-[#E6D5C3] text-[#3E2723] text-[11px] font-semibold rounded-xl transition-colors cursor-pointer"
                      >
                        {language === 'hi' ? 'विवरण' : 'Details'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Customer's Sent Customization Requests Summary */}
          <div className="p-6 bg-white border border-[#E6D5C3] rounded-3xl shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-[#E6D5C3] pb-3">
              <div>
                <h3 className="text-base font-bold font-serif text-[#3E2723]">
                  {t.myCustomizationsTitle} ({customerCustomizations.length})
                </h3>
                <p className="text-xs text-[#8C7355]">{t.myCustomizationsSub}</p>
              </div>
            </div>

            {customerCustomizations.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#8C7355] bg-[#FAF9F7] border border-[#E6D5C3] rounded-2xl">
                {language === 'hi'
                  ? 'अभी तक कोई कस्टमाइज़ेशन अनुरोध नहीं भेजा गया है। ऊपर से कोई भी उत्पाद चुनकर कारीगर को अनुरोध भेजें।'
                  : 'You have not sent any customization requests yet. Pick any product above to personalize colors, shape, size, or engraving.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {customerCustomizations.map((req) => (
                  <div
                    key={req.id}
                    className="p-4 bg-[#FAF9F7] border border-[#E6D5C3] rounded-2xl space-y-2.5 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => {
                            const found = (products || []).find((p) => p.id === req.productId);
                            if (found) onSelectProduct(found);
                          }}
                          className="font-bold text-[#3E2723] hover:text-[#8B5E34] text-left truncate block"
                        >
                          {req.productName}
                        </button>
                        <span className="text-[11px] text-[#8C7355]">
                          {req.artisanName} · {new Date(req.createdAt).toLocaleDateString(language === 'hi' ? 'hi-IN' : 'en-IN')}
                        </span>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                          req.status === 'Accepted'
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : req.status === 'Declined'
                            ? 'bg-rose-50 text-rose-800 border border-rose-200'
                            : req.status === 'Changes Requested'
                            ? 'bg-purple-50 text-purple-800 border border-purple-200'
                            : 'bg-amber-50 text-amber-800 border border-amber-200'
                        }`}
                      >
                        {req.status === 'Accepted' && <CheckCircle2 className="w-3 h-3" />}
                        {req.status === 'Declined' && <XCircle className="w-3 h-3" />}
                        {req.status === 'Changes Requested' && <RefreshCw className="w-3 h-3" />}
                        {req.status === 'Pending' && <Clock className="w-3 h-3" />}
                        {req.status === 'Accepted'
                          ? t.customizationStatusAccepted
                          : req.status === 'Declined'
                          ? t.customizationStatusDeclined
                          : req.status === 'Changes Requested'
                          ? t.customizationStatusChangesRequested
                          : t.customizationStatusPending}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1.5 text-[11px]">
                      <span className="px-2 py-0.5 bg-white border border-[#E6D5C3] rounded-md text-[#3E2723]">
                        🎨 {req.color}
                      </span>
                      {req.shape && (
                        <span className="px-2 py-0.5 bg-white border border-[#E6D5C3] rounded-md text-[#3E2723]">
                          🔷 {req.shape}
                        </span>
                      )}
                      <span className="px-2 py-0.5 bg-white border border-[#E6D5C3] rounded-md text-[#3E2723]">
                        📏 {req.size}
                      </span>
                      {req.materialFinish && (
                        <span className="px-2 py-0.5 bg-white border border-[#E6D5C3] rounded-md text-[#3E2723]">
                          🧵 {req.materialFinish}
                        </span>
                      )}
                      {req.personalizationText && (
                        <span className="px-2 py-0.5 bg-white border border-[#E6D5C3] rounded-md text-[#3E2723]">
                          ✒️ "{req.personalizationText}"
                        </span>
                      )}
                    </div>

                    {req.artisanResponse && (
                      <div className="p-2.5 bg-white border border-[#E6D5C3] rounded-xl text-[11px] text-[#3E2723]">
                        <span className="font-bold text-[#8B5E34] block">
                          {language === 'hi' ? 'कारीगर का उत्तर:' : 'Artisan Response:'}
                          {req.estimatedPrice ? ` ₹${req.estimatedPrice.toLocaleString('en-IN')}` : ''}
                          {req.estimatedDays ? ` · ~${req.estimatedDays} ${language === 'hi' ? 'दिन' : 'days'}` : ''}
                        </span>
                        <span className="italic">"{req.artisanResponse}"</span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : shopSection === 'wishlist' ? (
        <div className="space-y-4">
          {wishlistedProducts.length === 0 ? (
            <div className="p-14 text-center bg-white border border-[#E6D5C3] rounded-3xl space-y-3 shadow-xs">
              <Heart className="w-12 h-12 mx-auto text-[#8B5E34]/40" />
              <h3 className="text-lg font-bold font-serif text-[#3E2723]">
                {language === 'hi' ? 'आपकी विशलिस्ट अभी खाली है' : 'Your Wishlist is Empty'}
              </h3>
              <p className="text-xs text-[#8C7355] max-w-md mx-auto">
                {language === 'hi'
                  ? 'किसी भी हस्तशिल्प उत्पाद पर दिल (Heart) आइकन दबाकर उसे अपनी पसंद की सूची में सहेजें।'
                  : 'Tap the heart icon on any handcrafted product to save your favourite creations for later.'}
              </p>
              <button
                type="button"
                onClick={() => setShopSection('catalog')}
                className="px-5 py-2.5 bg-[#8B5E34] hover:bg-[#734B26] text-white text-xs font-bold rounded-xl shadow-xs inline-flex items-center gap-1.5"
              >
                {language === 'hi' ? 'हस्तशिल्प देखें' : 'Browse Handicrafts'} <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {wishlistedProducts.map((product) => (
                <div
                  key={product.id}
                  className="bg-white border border-[#E6D5C3] rounded-3xl p-4 flex gap-4 items-start shadow-xs hover:shadow-md transition-all"
                >
                  <div
                    onClick={() => onSelectProduct(product)}
                    className="w-24 h-24 rounded-2xl bg-[#F5F1EE] border border-[#E6D5C3] flex items-center justify-center shrink-0 overflow-hidden cursor-pointer"
                  >
                    {product.imageEnhanced ? (
                      <img src={product.imageEnhanced} alt={product.name} className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-3xl">{product.emoji}</span>
                    )}
                  </div>

                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <h4
                        onClick={() => onSelectProduct(product)}
                        className="text-sm font-bold text-[#3E2723] line-clamp-2 cursor-pointer hover:text-[#8B5E34]"
                      >
                        {product.name}
                      </h4>
                      {onToggleWishlist && (
                        <button
                          type="button"
                          onClick={() => onToggleWishlist(product)}
                          className="p-1.5 rounded-full bg-rose-50 text-rose-600 hover:bg-rose-100 shrink-0"
                          title={language === 'hi' ? 'विशलिस्ट से हटाएं' : 'Remove from Wishlist'}
                        >
                          <Heart className="w-3.5 h-3.5 fill-rose-500" />
                        </button>
                      )}
                    </div>
                    <p className="text-[11px] text-[#8C7355]">
                      {language === 'hi' ? 'निर्माता:' : 'By'} {product.artisanName || (language === 'hi' ? 'मास्टर कारीगर' : 'Master Artisan')} ·{' '}
                      {(product.artisanLocation || '').split(',')[0] || (language === 'hi' ? 'भारत' : 'India')}
                    </p>
                    <p className="text-sm font-bold font-serif text-[#8B5E34]">
                      ₹{(Number(product.price) || 0).toLocaleString('en-IN')}
                    </p>
                    <div className="pt-1 flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={(e) => onAddToCart(e, product)}
                        className="px-3.5 py-1.5 bg-[#8B5E34] hover:bg-[#734B26] text-white text-[11px] font-bold rounded-xl flex items-center gap-1.5 shadow-2xs"
                      >
                        <ShoppingBag className="w-3.5 h-3.5" />
                        {cartQtyMap[product.id] > 0
                          ? language === 'hi'
                            ? `${cartQtyMap[product.id]} कार्ट में`
                            : `${cartQtyMap[product.id]} in Cart`
                          : t.addToCart}
                      </button>
                      {onRequestCustomization && (
                        <button
                          type="button"
                          onClick={() => onRequestCustomization(product)}
                          className="px-3 py-1.5 bg-[#FAF9F7] hover:bg-[#F5F1EE] text-[#8B5E34] border border-[#E6D5C3] text-[11px] font-bold rounded-xl flex items-center gap-1 cursor-pointer"
                        >
                          <Sparkles className="w-3 h-3" />
                          {language === 'hi' ? 'कस्टमाइज़' : 'Customize'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Category Pills & Filters */}
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div className="flex items-center gap-2 overflow-x-auto pb-2 no-scrollbar max-w-full">
                {categoryOptions.map((cat) => (
                  <button
                    key={cat.key}
                    type="button"
                    onClick={() => setSelectedCategory(cat.key)}
                    className={`px-4 py-2 rounded-2xl text-xs font-bold whitespace-nowrap transition-all ${
                      selectedCategory === cat.key
                        ? 'bg-[#8B5E34] text-white shadow-xs'
                        : 'bg-white text-[#6D5843] border border-[#E6D5C3] hover:bg-[#FAF9F7]'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 text-xs">
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#8C7355]" />
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as any)}
                  className="px-3 py-2 bg-white border border-[#E6D5C3] rounded-xl text-xs font-semibold text-[#3E2723] focus:outline-hidden focus:ring-1 focus:ring-[#8B5E34]"
                >
                  <option value="featured">{t.sortFeatured}</option>
                  <option value="price-low">{t.sortPriceLow}</option>
                  <option value="price-high">{t.sortPriceHigh}</option>
                  <option value="newest">{t.sortPopular}</option>
                </select>
              </div>
            </div>

            {/* 5 Personalized AI Recommendation Sections (when browsing default catalog) */}
            {showPersonalizedShelves && (
              <div className="space-y-8 pt-2">
                {recommendationSections.map((sec) => (
                  <section key={sec.key} className="space-y-3">
                    <div className="flex items-baseline justify-between gap-2 border-b border-[#E6D5C3] pb-2">
                      <div>
                        <h2 className="text-lg font-bold font-serif text-[#3E2723]">
                          {language === 'hi' ? sec.titleHi : sec.title}
                        </h2>
                        <p className="text-xs text-[#8C7355]">
                          {language === 'hi' ? sec.subtitleHi : sec.subtitle}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
                      {sec.products.map((product) => (
                        <ProductCard
                          key={`${sec.key}-${product.id}`}
                          product={product}
                          onClick={() => onSelectProduct(product)}
                          onAddToCart={(e) => onAddToCart(e, product)}
                          cartQty={cartQtyMap[product.id] || 0}
                          isWishlisted={wishlistSet.has(product.id)}
                          onToggleWishlist={onToggleWishlist ? handleToggleHeart : undefined}
                          ratingSummary={ratingMap[product.id]}
                          onCustomize={onRequestCustomization ? (_e, p) => onRequestCustomization(p) : undefined}
                        />
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            )}

            {/* Full / Filtered Catalog Grid */}
            <div className="space-y-3 pt-2">
              {showPersonalizedShelves && filteredProducts.length > 0 && (
                <div className="border-b border-[#E6D5C3] pb-2">
                  <h2 className="text-lg font-bold font-serif text-[#3E2723]">
                    {language === 'hi' ? 'सभी हस्तनिर्मित उत्पाद' : 'All Handcrafted Creations'}
                  </h2>
                  <p className="text-xs text-[#8C7355]">
                    {language === 'hi'
                      ? 'कलाकृति के सभी सत्यापित कारीगरों के संपूर्ण संग्रह को ब्राउज़ करें'
                      : 'Browse the complete KalaKriti verified artisan catalog'}
                  </p>
                </div>
              )}

              {filteredProducts.length === 0 ? (
                <div className="p-16 text-center bg-white border border-[#E6D5C3] rounded-3xl space-y-4 shadow-xs">
                  <p className="text-4xl">🏺</p>
                  <h3 className="text-lg font-bold font-serif text-[#3E2723]">
                    {products.length === 0
                      ? language === 'hi'
                        ? 'कलाकृति बाज़ार में अभी कोई उत्पाद सूचीबद्ध नहीं है।'
                        : 'The KalaKriti marketplace catalog currently has zero products.'
                      : t.noProductsFound}
                  </h3>
                  <p className="text-xs text-[#8C7355] max-w-md mx-auto">
                    {products.length === 0
                      ? language === 'hi'
                        ? 'कारीगर पोर्टल पर जाकर अपना नया हस्तशिल्प उत्पाद जोड़ें।'
                        : 'All previous products have been cleared. Artisans can manually create and publish fresh handcrafted listings using the Artisan Portal.'
                      : language === 'hi'
                      ? 'फ़िल्टर साफ़ करें या कोई भिन्न कीवर्ड खोजें।'
                      : 'Try clearing filters or searching for different craft techniques.'}
                  </p>
                  <div className="flex items-center justify-center gap-3 pt-2">
                    {products.length === 0 ? (
                      onNavigateToArtisan && (
                        <button
                          type="button"
                          onClick={onNavigateToArtisan}
                          className="px-5 py-2.5 text-xs font-bold text-white bg-[#8B5E34] hover:bg-[#734B26] rounded-xl shadow-xs transition-colors flex items-center gap-2"
                        >
                          <span>
                            {language === 'hi'
                              ? 'कारीगर पोर्टल खोलें (+ उत्पाद जोड़ें)'
                              : 'Open Artisan Portal (+ Add Product)'}
                          </span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      )
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCategory('All');
                          if (onSearchChange) onSearchChange('');
                        }}
                        className="px-4 py-2 text-xs font-bold text-white bg-[#8B5E34] hover:bg-[#734B26] rounded-xl shadow-xs transition-colors"
                      >
                        {t.clearFilters}
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
                  {filteredProducts.map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      onClick={() => onSelectProduct(product)}
                      onAddToCart={(e) => onAddToCart(e, product)}
                      cartQty={cartQtyMap[product.id] || 0}
                      isWishlisted={wishlistSet.has(product.id)}
                      onToggleWishlist={onToggleWishlist ? handleToggleHeart : undefined}
                      ratingSummary={ratingMap[product.id]}
                      onCustomize={onRequestCustomization ? (_e, p) => onRequestCustomization(p) : undefined}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* Artisan Collective Callout Banner */}
      <div className="p-8 bg-white border border-[#E6D5C3] rounded-3xl flex flex-wrap items-center justify-between gap-6 shadow-xs">
        <div className="max-w-xl space-y-1.5">
          <span className="text-xs uppercase tracking-wider font-bold text-[#8B5E34]">
            {language === 'hi'
              ? 'क्या आप भारतीय मास्टर बुनकर, कुम्हार या धातु शिल्पी हैं?'
              : 'Are you an Indian Master Weaver, Potter, or Metal Artisan?'}
          </span>
          <h3 className="text-xl font-bold font-serif text-[#3E2723]">
            {language === 'hi'
              ? 'आवाज़ रिकॉर्डिंग और AI फ़ोटो स्टूडियो से उत्पाद जोड़ने के लिए कलाकृति से जुड़ें'
              : 'Join KalaKriti to list your creations using voice recording & AI photo studio'}
          </h3>
          <p className="text-xs text-[#8C7355]">
            {language === 'hi'
              ? 'बिना किसी तकनीकी झंझट के अपनी भाषा में बोलें, 1-क्लिक में फ़ोटो सुधारें, और सीधे UPI भुगतान प्राप्त करें।'
              : 'Zero technical hurdles. Speak in your regional language, enhance your photos with 1 click, and receive customer orders with exact delivery addresses.'}
          </p>
        </div>

        {onNavigateToArtisan && (
          <button
            type="button"
            onClick={onNavigateToArtisan}
            className="px-6 py-3 text-xs font-bold text-white bg-[#8B5E34] hover:bg-[#734B26] rounded-2xl shadow-xs transition-transform active:scale-95 flex items-center gap-2"
          >
            {t.navArtisanPortal} <ArrowRight className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
};

