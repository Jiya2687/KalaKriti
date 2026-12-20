import React, { useState, useMemo, useRef, useEffect } from 'react';
import { Product, ArtisanProfile, CustomizationRequest, AuthSession, Order, ProductReview } from '../types';
import { useLanguage } from '../context/LanguageContext';
import { translateCategory } from '../data/translations';
import {
  AudioPlaybackController,
  matchesExpectedTargetScript,
  playTargetLanguageAudio,
} from '../lib/voiceUtils';
import { RequestCustomizationModal } from './RequestCustomizationModal';
import {
  ShoppingBag,
  Share2,
  Check,
  AlertCircle,
  Edit,
  MapPin,
  Tag,
  Sparkles,
  Volume2,
  Heart,
  Star,
  Camera,
  ShieldCheck,
  MessageSquare,
  Trash2,
  Loader2,
} from 'lucide-react';

interface ProductDetailModalProps {
  product: Product | null;
  isOpen: boolean;
  onClose: () => void;
  onAddToCart: (product: Product) => void;
  onBuyNow: (product: Product) => void;
  currentArtisanProfile?: ArtisanProfile;
  currentRole: string;
  onEditProduct?: (product: Product) => void;
  onDeleteProduct?: (productId: string) => void;
  onRequestCustomization?: (request: Omit<CustomizationRequest, 'id' | 'createdAt' | 'status'>) => Promise<void> | void;
  authSession?: AuthSession | null;
  onRequireLogin?: () => void;
  isWishlisted?: boolean;
  onToggleWishlist?: (product: Product) => void;
  reviews?: ProductReview[];
  customerOrders?: Order[];
  onAddReview?: (review: Omit<ProductReview, 'id' | 'createdAt' | 'verifiedPurchase'>) => Promise<void> | void;
  onEditReview?: (reviewId: string, rating: number, comment: string, photoUrl?: string | null) => void;
  onDeleteReview?: (reviewId: string) => void;
  onArtisanReplyReview?: (reviewId: string, replyText: string) => void;
}

const compressImageToDataUrl = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read selected photo.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const maxDim = 800;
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
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });

export const ProductDetailModal: React.FC<ProductDetailModalProps> = ({
  product,
  isOpen,
  onClose,
  onAddToCart,
  onBuyNow,
  currentArtisanProfile,
  currentRole,
  onEditProduct,
  onDeleteProduct,
  onRequestCustomization,
  authSession,
  onRequireLogin,
  isWishlisted = false,
  onToggleWishlist,
  reviews = [],
  customerOrders = [],
  onAddReview,
  onEditReview,
  onDeleteReview,
  onArtisanReplyReview,
}) => {
  const { language, t } = useLanguage();
  const [selectedQty, setSelectedQty] = useState(1);
  const [activeTab, setActiveTab] = useState<'details' | 'craft' | 'audio' | 'reviews'>('details');
  const [copiedLink, setCopiedLink] = useState(false);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [isCustomizationOpen, setIsCustomizationOpen] = useState(false);
  const [voiceStoryLang, setVoiceStoryLang] = useState<string>(language === 'hi' ? 'hi' : 'en');
  const [translatedStories, setTranslatedStories] = useState<Record<string, string>>({});
  const [isTranslatingStory, setIsTranslatingStory] = useState(false);
  const [storyTranslateError, setStoryTranslateError] = useState<string | null>(null);
  const [storyAudioNotice, setStoryAudioNotice] = useState<string | null>(null);
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);

  // Review state
  const [ratingInput, setRatingInput] = useState<number>(5);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewPhotoUrl, setReviewPhotoUrl] = useState<string | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);
  const [editingReviewId, setEditingReviewId] = useState<string | null>(null);
  const [editRating, setEditRating] = useState<number>(5);
  const [editComment, setEditComment] = useState<string>('');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const reviewPhotoInputRef = useRef<HTMLInputElement>(null);
  const audioControllerRef = useRef<AudioPlaybackController | null>(null);

  const stopStoryAudio = () => {
    if (audioControllerRef.current) {
      audioControllerRef.current.stop();
      audioControllerRef.current = null;
    } else if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsPlayingAudio(false);
  };

  const getVoiceLangLocale = (lang: string) => {
    switch (lang) {
      case 'hi': return 'hi-IN';
      case 'gu': return 'gu-IN';
      case 'mr': return 'mr-IN';
      case 'bn': return 'bn-IN';
      case 'ta': return 'ta-IN';
      case 'te': return 'te-IN';
      case 'en': default: return 'en-IN';
    }
  };

  const buildEnglishStorySource = (p: Product) =>
    `This is ${p.name || 'Handcrafted Artifact'}. ${p.descriptionEnglish || ''}. Crafted using ${p.craftTechnique || 'traditional heritage techniques'} with ${p.materials || 'natural sustainable materials'} by master artisan ${p.artisanName || 'Master Artisan'} from ${p.artisanLocation || 'India'}. Each piece carries the soul of Indian folk art.`;

  const buildHindiFallbackStory = (p: Product) => {
    const hiDesc = (p.descriptionHindi || '').trim();
    if (!hiDesc || !/[\u0900-\u097F]/.test(hiDesc)) return '';
    return `यह प्रामाणिक हस्तशिल्प रचना ${p.artisanLocation || 'भारत'} के सिद्धहस्त शिल्पी ${p.artisanName || 'मास्टर कारीगर'} द्वारा विशुद्ध भारतीय परंपरा के अनुसार हाथ से तैयार की गई है। ${hiDesc}`;
  };

  const getCachedOrNativeStoryText = (lang: string): string => {
    if (!product) return '';
    if (lang === 'en') {
      return buildEnglishStorySource(product);
    }
    const cacheKey = `${product.id}:${lang}`;
    if (translatedStories[cacheKey]) {
      return translatedStories[cacheKey];
    }
    if (lang === 'hi') {
      return buildHindiFallbackStory(product);
    }
    return '';
  };

  const fetchTranslatedAudioStory = async (lang: string): Promise<string | null> => {
    if (!product) return null;
    if (lang === 'en') return buildEnglishStorySource(product);
    const cacheKey = `${product.id}:${lang}`;
    if (translatedStories[cacheKey]) {
      return translatedStories[cacheKey];
    }

    setIsTranslatingStory(true);
    setStoryTranslateError(null);
    try {
      const sourceText = buildEnglishStorySource(product);
      const targetLocale = getVoiceLangLocale(lang);
      const res = await fetch('/api/gemini/translate-voice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: sourceText,
          sourceLang: 'en-IN',
          targetLang: targetLocale,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (
        res.ok &&
        data.translated &&
        data.translatedText &&
        matchesExpectedTargetScript(String(data.translatedText), targetLocale)
      ) {
        const translated = String(data.translatedText).trim();
        setTranslatedStories((prev) => ({ ...prev, [cacheKey]: translated }));
        return translated;
      }
      if (lang === 'hi') {
        const hiFallback = buildHindiFallbackStory(product);
        if (hiFallback) {
          setTranslatedStories((prev) => ({ ...prev, [cacheKey]: hiFallback }));
          return hiFallback;
        }
      }
      setStoryTranslateError(
        data.error ||
          (language === 'hi'
            ? 'इस भाषा में ऑडियो अनुवाद उपलब्ध नहीं है। कृपया सर्वर पर GEMINI_API_KEY जांचें।'
            : 'Audio translation unavailable for this language. Please check GEMINI_API_KEY on the server.')
      );
      return null;
    } catch (err: any) {
      if (lang === 'hi') {
        const hiFallback = buildHindiFallbackStory(product);
        if (hiFallback) {
          setTranslatedStories((prev) => ({ ...prev, [cacheKey]: hiFallback }));
          return hiFallback;
        }
      }
      setStoryTranslateError(
        err?.message ||
          (language === 'hi'
            ? 'ऑडियो अनुवाद करने में समस्या आई।'
            : 'Failed to translate audio story.')
      );
      return null;
    } finally {
      setIsTranslatingStory(false);
    }
  };

  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        stopStoryAudio();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    if (isOpen && product) {
      setSelectedQty(1);
      setActiveTab('details');
      setIsConfirmingDelete(false);
      setIsCustomizationOpen(false);
      setReviewError(null);
    }
  }, [isOpen, product?.id]);

  useEffect(() => {
    stopStoryAudio();
    setVoiceStoryLang(language === 'hi' ? 'hi' : 'en');
    setStoryTranslateError(null);
    setStoryAudioNotice(null);
  }, [language, product?.id]);

  useEffect(() => {
    if (!isOpen) {
      stopStoryAudio();
      return;
    }
    if (!product || activeTab !== 'audio') return;
    if (voiceStoryLang === 'en') {
      setStoryTranslateError(null);
      return;
    }
    const cacheKey = `${product.id}:${voiceStoryLang}`;
    if (!translatedStories[cacheKey]) {
      void fetchTranslatedAudioStory(voiceStoryLang);
    }
  }, [isOpen, product?.id, activeTab, voiceStoryLang]);

  const productReviews = useMemo(() => {
    if (!product) return [];
    return (reviews || [])
      .filter((r) => r.productId === product.id)
      .sort((a, b) => b.createdAt - a.createdAt);
  }, [reviews, product]);

  const ratingStats = useMemo(() => {
    const count = productReviews.length;
    if (count === 0) {
      return {
        average: 0,
        count: 0,
        distribution: [5, 4, 3, 2, 1].map((star) => ({ star, count: 0, pct: 0 })),
      };
    }
    const sum = productReviews.reduce((acc, r) => acc + r.rating, 0);
    const average = Math.round((sum / count) * 10) / 10;
    const distribution = [5, 4, 3, 2, 1].map((star) => {
      const c = productReviews.filter((r) => Math.round(r.rating) === star).length;
      return { star, count: c, pct: Math.round((c / count) * 100) };
    });
    return { average, count, distribution };
  }, [productReviews]);

  // Verified Purchase check for logged-in customer
  const { eligibleDeliveredOrders, alreadyReviewedForProduct } = useMemo(() => {
    if (!product || !authSession?.isAuthenticated) {
      return { eligibleDeliveredOrders: [] as Order[], alreadyReviewedForProduct: false };
    }
    const uid = authSession.userId;
    const userEmail = authSession.userEmail?.toLowerCase();
    const matchingDelivered = (customerOrders || []).filter((o) => {
      if (o.status !== 'Delivered') return false;
      const containsItem = Array.isArray(o.items) && o.items.some((i) => i.productId === product.id);
      if (!containsItem) return false;
      const ownerMatch =
        o.customerId === uid ||
        o.buyerId === uid ||
        (!o.customerId && !o.buyerId && userEmail && o.shippingDetails?.email?.toLowerCase() === userEmail);
      return Boolean(ownerMatch);
    });

    const unreviewed = matchingDelivered.filter(
      (o) => !productReviews.some((r) => r.orderId === o.id && r.customerId === uid)
    );
    const hasExistingReview = productReviews.some((r) => r.customerId === uid);
    return {
      eligibleDeliveredOrders: unreviewed,
      alreadyReviewedForProduct: matchingDelivered.length > 0 && unreviewed.length === 0 && hasExistingReview,
    };
  }, [product, authSession, customerOrders, productReviews]);

  if (!isOpen || !product) return null;

  // Check if this product belongs to the viewing artisan (only when the active session/role is artisan)
  const isArtisanRole = currentRole === 'artisan' || authSession?.role === 'artisan';
  const isOwnProduct =
    isArtisanRole &&
    Boolean(
      (currentArtisanProfile?.id && product.artisanId === currentArtisanProfile.id) ||
      (currentArtisanProfile?.name &&
        product.artisanName &&
        product.artisanName.trim().toLowerCase() === currentArtisanProfile.name.trim().toLowerCase())
    );

  const handleShare = () => {
    navigator.clipboard.writeText(window.location.href);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleTogglePlayAudio = async () => {
    if (!product) return;

    if (isPlayingAudio) {
      stopStoryAudio();
      return;
    }

    stopStoryAudio();
    setStoryAudioNotice(null);
    let textToSpeak = getCachedOrNativeStoryText(voiceStoryLang);
    if (!textToSpeak) {
      const translated = await fetchTranslatedAudioStory(voiceStoryLang);
      if (!translated) return;
      textToSpeak = translated;
    }

    const targetLocale = getVoiceLangLocale(voiceStoryLang);
    const controller = await playTargetLanguageAudio({
      text: textToSpeak,
      targetLang: targetLocale,
      uiLanguage: language,
      onStart: () => setIsPlayingAudio(true),
      onEnd: () => {
        setIsPlayingAudio(false);
        audioControllerRef.current = null;
      },
      onNotice: (msg) => setStoryAudioNotice(msg),
      onError: (msg) => {
        setStoryAudioNotice(msg);
        setIsPlayingAudio(false);
      },
    });
    if (controller) {
      audioControllerRef.current = controller;
    }
  };

  const handleSafeClose = () => {
    stopStoryAudio();
    onClose();
  };

  const handleReviewPhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setReviewError(
        language === 'hi'
          ? 'कृपया JPG, PNG या WEBP छवि अपलोड करें।'
          : 'Please upload a JPG, PNG, or WEBP image.'
      );
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setReviewError(
        language === 'hi' ? 'फोटो का आकार 5MB से कम होना चाहिए।' : 'Photo size must be under 5MB.'
      );
      return;
    }
    try {
      const compressed = await compressImageToDataUrl(file);
      setReviewPhotoUrl(compressed);
      setReviewError(null);
    } catch (err: any) {
      setReviewError(
        err?.message ||
          (language === 'hi' ? 'समीक्षा फोटो प्रोसेस करने में विफल।' : 'Failed to process review photo.')
      );
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAddReview || !authSession?.isAuthenticated) return;
    if (eligibleDeliveredOrders.length === 0) {
      setReviewError(
        language === 'hi'
          ? 'केवल इस उत्पाद की डिलीवर की गई खरीद वाले ग्राहक ही समीक्षा लिख सकते हैं।'
          : 'Only customers with a delivered purchase of this craft can submit a review.'
      );
      return;
    }
    if (!reviewComment.trim() || reviewComment.trim().length < 5) {
      setReviewError(
        language === 'hi'
          ? 'कृपया अपना अनुभव साझा करते हुए कम से कम 5 अक्षर लिखें।'
          : 'Please write at least 5 characters sharing your experience.'
      );
      return;
    }
    setIsSubmittingReview(true);
    setReviewError(null);
    try {
      const targetOrder = eligibleDeliveredOrders[0];
      await onAddReview({
        productId: product.id,
        orderId: targetOrder.id,
        orderCode: targetOrder.orderCode,
        customerId: authSession.userId,
        customerName: authSession.userName || (language === 'hi' ? 'सत्यापित खरीदार' : 'Verified Buyer'),
        rating: ratingInput,
        comment: reviewComment.trim(),
        photoUrl: reviewPhotoUrl,
      });
      setReviewComment('');
      setReviewPhotoUrl(null);
      setRatingInput(5);
    } catch (err: any) {
      setReviewError(
        err?.message || (language === 'hi' ? 'समीक्षा सबमिट नहीं हो सकी।' : 'Could not submit review.')
      );
    } finally {
      setIsSubmittingReview(false);
    }
  };

  return (
    <>
      <div
        onClick={handleSafeClose}
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#3E2723]/60 backdrop-blur-xs"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-4xl bg-white border border-[#E6D5C3] rounded-3xl shadow-2xl overflow-hidden max-h-[92vh] flex flex-col animate-in fade-in zoom-in-95 duration-200"
        >
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-[#F5F1EE] border-b border-[#E6D5C3] shrink-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs uppercase tracking-wider font-bold text-[#8B5E34] bg-white border border-[#E6D5C3] px-2.5 py-0.5 rounded-md">
              {translateCategory(product.category, language)}
            </span>
            {product.productCode && (
              <span className="text-[11px] font-mono font-bold text-[#6D5843] bg-white border border-[#E6D5C3] px-2 py-0.5 rounded-md">
                {product.productCode}
              </span>
            )}
            <span className="text-xs text-[#8C7355] hidden sm:inline">
              {language === 'hi' ? 'प्रामाणिक हस्तशिल्प विरासत' : 'Handmade Artisan Heritage'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {onToggleWishlist && (
              <button
                type="button"
                onClick={() => onToggleWishlist(product)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 border transition-colors cursor-pointer ${
                  isWishlisted
                    ? 'bg-rose-50 text-rose-600 border-rose-200'
                    : 'bg-white text-[#6D5843] border-[#E6D5C3] hover:text-rose-600'
                }`}
                title={
                  isWishlisted
                    ? language === 'hi'
                      ? 'विशलिस्ट से हटाएं'
                      : 'Remove from Wishlist'
                    : language === 'hi'
                    ? 'विशलिस्ट में जोड़ें'
                    : 'Add to Wishlist'
                }
              >
                <Heart className={`w-4 h-4 ${isWishlisted ? 'fill-rose-500 text-rose-500' : ''}`} />
                <span className="hidden sm:inline">
                  {isWishlisted
                    ? language === 'hi'
                      ? 'पसंदीदा'
                      : 'Saved'
                    : language === 'hi'
                    ? 'विशलिस्ट'
                    : 'Wishlist'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={handleShare}
              className="p-1.5 text-[#8C7355] hover:text-[#8B5E34] hover:bg-black/5 rounded-lg text-xs flex items-center gap-1 cursor-pointer"
              title={language === 'hi' ? 'लिंक कॉपी करें' : 'Share product link'}
            >
              {copiedLink ? (
                <Check className="w-4 h-4 text-green-600" />
              ) : (
                <Share2 className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={handleSafeClose}
              aria-label="Close details"
              className="text-[#8C7355] hover:text-[#3E2723] p-1.5 rounded-lg hover:bg-black/5 cursor-pointer font-bold"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            {/* Left: Product Image */}
            <div className="space-y-3">
              <div className="relative aspect-square rounded-3xl overflow-hidden bg-[#F5F1EE]/50 border border-[#E6D5C3] shadow-xs flex items-center justify-center p-4">
                {product.imageEnhanced ? (
                  <img
                    src={product.imageEnhanced}
                    alt={product.name}
                    className="w-full h-full object-contain drop-shadow-md"
                  />
                ) : (
                  <span className="text-8xl">{product.emoji}</span>
                )}

                {product.oldPrice && (
                  <span className="absolute top-4 left-4 text-xs font-bold bg-[#8B5E34] text-white px-2.5 py-1 rounded-full shadow-xs">
                    {language === 'hi' ? 'बचत' : 'SAVE'}{' '}
                    {Math.round(((product.oldPrice - product.price) / product.oldPrice) * 100)}%
                  </span>
                )}
              </div>

              {/* Artisan Badge */}
              <div className="p-3 bg-[#FAF9F7] border border-[#E6D5C3] rounded-2xl flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-full bg-[#8B5E34] text-white flex items-center justify-center font-bold font-serif">
                    {(product.artisanName || 'A').charAt(0)}
                  </div>
                  <div>
                    <strong className="text-[#3E2723] block">
                      {product.artisanName || (language === 'hi' ? 'मास्टर कारीगर' : 'Master Artisan')}
                    </strong>
                    <span className="text-[#8C7355] flex items-center gap-0.5 text-[11px]">
                      <MapPin className="w-3 h-3 text-[#8B5E34]" />{' '}
                      {product.artisanLocation || (language === 'hi' ? 'भारत' : 'India')}
                    </span>
                  </div>
                </div>
                <span className="text-[10px] font-bold text-[#8B5E34] bg-white px-2 py-0.5 rounded-full border border-[#E6D5C3]">
                  ✓ {t.verifiedArtisan}
                </span>
              </div>
            </div>

            {/* Right: Details & Purchase Actions */}
            <div className="space-y-4">
              <div>
                <h1 className="text-2xl font-bold font-serif text-[#3E2723] leading-snug">
                  {product.name}
                </h1>

                {/* Rating Summary near Product Name */}
                <button
                  type="button"
                  onClick={() => setActiveTab('reviews')}
                  className="flex items-center gap-2 mt-1.5 text-xs hover:underline cursor-pointer"
                >
                  {ratingStats.count > 0 ? (
                    <>
                      <span className="flex items-center gap-1 font-bold text-[#8B5E34] bg-[#FAF6F0] border border-[#E6D5C3] px-2 py-0.5 rounded-full">
                        <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                        {ratingStats.average.toFixed(1)}
                      </span>
                      <span className="text-[#6D5843] font-medium">
                        {ratingStats.count}{' '}
                        {language === 'hi'
                          ? 'सत्यापित समीक्षा'
                          : ratingStats.count === 1
                          ? 'Verified Review'
                          : 'Verified Reviews'}
                      </span>
                    </>
                  ) : (
                    <span className="text-[#8C7355] flex items-center gap-1">
                      <Star className="w-3.5 h-3.5 text-[#A68B6D]" />
                      {language === 'hi'
                        ? 'अभी कोई समीक्षा नहीं · पहले समीक्षक बनें'
                        : 'No reviews yet · Be the first buyer to review'}
                    </span>
                  )}
                </button>

                <div className="flex items-baseline gap-3 mt-2.5 flex-wrap">
                  <span className="text-2xl font-bold font-serif text-[#8B5E34]">
                    ₹{(Number(product.price) || 0).toLocaleString('en-IN')}
                  </span>
                  {product.oldPrice && (
                    <span className="text-sm text-[#A68B6D] line-through">
                      ₹{(Number(product.oldPrice) || 0).toLocaleString('en-IN')}
                    </span>
                  )}
                  <span className="text-xs text-[#8B5E34] font-semibold bg-[#F5F1EE] border border-[#E6D5C3] px-2 py-0.5 rounded-md">
                    {t.zeroCommissionPledge}
                  </span>
                </div>
              </div>

              {/* Anti-Self-Purchase Notice for Artisans */}
              {isOwnProduct ? (
                <div className="p-4 bg-[#F5F1EE] border-2 border-[#8B5E34] rounded-2xl space-y-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#8B5E34]">
                    <AlertCircle className="w-4 h-4 text-[#8B5E34]" />
                    <span>
                      {language === 'hi'
                        ? 'आप अपनी खुद की उत्पाद सूची देख रहे हैं'
                        : 'You are viewing your own product listing'}
                    </span>
                  </div>
                  <p className="text-xs text-[#6D5843]">
                    {language === 'hi'
                      ? 'कारीगर स्वयं का उत्पाद नहीं खरीद सकते। आप अपने कारीगर कैटलॉग में इसे संपादित कर सकते हैं।'
                      : 'Artisans cannot purchase their own products. You can edit this item, adjust inventory, or view performance in your Artisan Catalog.'}
                  </p>
                  <div className="flex items-center gap-2 pt-1 flex-wrap">
                    {onEditProduct && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onEditProduct(product);
                        }}
                        className="px-4 py-2 text-xs font-bold text-white bg-[#8B5E34] hover:bg-[#734B26] rounded-xl flex items-center gap-1.5 shadow-xs transition-colors"
                      >
                        <Edit className="w-3.5 h-3.5" />{' '}
                        {language === 'hi' ? 'उत्पाद विवरण संपादित करें' : 'Edit Product Listing'}
                      </button>
                    )}

                    {onDeleteProduct && (
                      <button
                        type="button"
                        onClick={() => {
                          if (isConfirmingDelete) {
                            onDeleteProduct(product.id);
                            onClose();
                          } else {
                            setIsConfirmingDelete(true);
                          }
                        }}
                        className={`px-4 py-2 text-xs font-bold rounded-xl transition-all flex items-center gap-1.5 ${
                          isConfirmingDelete
                            ? 'bg-red-600 text-white animate-pulse'
                            : 'bg-red-50 text-red-700 border border-red-200 hover:bg-red-100'
                        }`}
                        title={
                          language === 'hi'
                            ? 'उत्पाद को हमेशा के लिए हटाएं (यह दोबारा कभी नहीं दिखाई देगा)'
                            : 'Permanently delete this product (will never appear again)'
                        }
                      >
                        <span>
                          {isConfirmingDelete
                            ? language === 'hi'
                              ? '⚠️ क्या आप निश्चित हैं? (पुष्टि करने के लिए पुनः दबाएं)'
                              : '⚠️ Confirm Permanent Delete?'
                            : language === 'hi'
                            ? '🗑️ उत्पाद हमेशा के लिए हटाएं'
                            : '🗑️ Delete Product Permanently'}
                        </span>
                      </button>
                    )}

                    <button
                      id="btn-preview-customization"
                      type="button"
                      onClick={() => setIsCustomizationOpen(true)}
                      className="px-4 py-2 text-xs font-bold text-[#8B5E34] bg-white hover:bg-[#FAF9F7] border border-[#8B5E34]/40 rounded-xl flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-[#8B5E34]" />
                      <span>{t.requestCustomization} ({language === 'hi' ? 'पूर्वावलोकन' : 'Preview'})</span>
                    </button>
                  </div>
                </div>
              ) : (
                /* Customer Purchase Controls */
                <div className="p-4 bg-[#FAF9F7] border border-[#E6D5C3] rounded-2xl space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    {product.madeToOrder ? (
                      <span className="font-bold text-[#244238] bg-[#EAF2ED] border border-[#244238]/20 px-2.5 py-0.5 rounded-full">
                        {language === 'hi'
                          ? `ऑर्डर पर निर्मित · ~${product.estimatedPrepHours || 72} घंटे तैयारी`
                          : `Crafted to Order · ~${product.estimatedPrepHours || 72} hrs prep`}
                      </span>
                    ) : (
                      (() => {
                        const available = Math.max(0, (product.quantity || 0) - (product.reservedQuantity || 0));
                        return available > 0 ? (
                          <span className="font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                            {language === 'hi'
                              ? `${available} स्टॉक में तैयार${product.reservedQuantity ? ` (${product.reservedQuantity} आरक्षित)` : ''}`
                              : `${available} ready in stock${product.reservedQuantity ? ` (${product.reservedQuantity} reserved)` : ''}`}
                          </span>
                        ) : (
                          <span className="font-bold text-red-800 bg-red-50 border border-red-200 px-2.5 py-0.5 rounded-full">
                            {language === 'hi' ? 'वर्तमान में स्टॉक समाप्त' : 'Currently Out of Stock'}
                          </span>
                        );
                      })()
                    )}
                    <span className="text-[#8C7355]">
                      {language === 'hi'
                        ? `अनुमानित तैयारी: ~${product.estimatedPrepHours || 24} घंटे`
                        : `Est. Prep: ~${product.estimatedPrepHours || 24} hrs`}
                    </span>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#3E2723]">{t.quantity}</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedQty(Math.max(1, selectedQty - 1))}
                        className="w-7 h-7 bg-white border border-[#E6D5C3] rounded-lg flex items-center justify-center font-bold text-[#3E2723] hover:bg-[#F5F1EE]"
                      >
                        -
                      </button>
                      <span className="text-xs font-bold px-2 text-[#3E2723]">{selectedQty}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedQty(
                            Math.min(
                              product.madeToOrder ? 10 : Math.max(1, (product.quantity || 0) - (product.reservedQuantity || 0)),
                              selectedQty + 1
                            )
                          )
                        }
                        className="w-7 h-7 bg-white border border-[#E6D5C3] rounded-lg flex items-center justify-center font-bold text-[#3E2723] hover:bg-[#F5F1EE]"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        for (let i = 0; i < selectedQty; i++) onAddToCart(product);
                      }}
                      className="py-3 px-4 text-xs font-bold text-[#3E2723] bg-white border border-[#E6D5C3] hover:bg-[#FAF9F7] rounded-xl shadow-xs transition-colors flex items-center justify-center gap-1.5"
                    >
                      <ShoppingBag className="w-4 h-4 text-[#8B5E34]" /> {t.addToCart}
                    </button>
                    <button
                      type="button"
                      onClick={() => onBuyNow(product)}
                      className="py-3 px-4 text-xs font-bold text-white bg-[#8B5E34] hover:bg-[#734B26] rounded-xl shadow-xs transition-colors flex items-center justify-center gap-1.5"
                    >
                      {language === 'hi' ? 'सीधा खरीदें (UPI / QR)' : 'Buy Now (UPI / QR)'}
                    </button>
                  </div>

                  {/* Request Customization Action */}
                  <button
                    id="btn-request-customization"
                    type="button"
                    onClick={() => setIsCustomizationOpen(true)}
                    className="w-full py-3 px-4 text-xs font-bold text-[#8B5E34] hover:text-white bg-[#FAF9F7] hover:bg-[#8B5E34] border-2 border-[#8B5E34]/40 hover:border-[#8B5E34] rounded-xl shadow-2xs transition-all duration-150 flex items-center justify-center gap-2 cursor-pointer group"
                  >
                    <Sparkles className="w-4 h-4 text-[#8B5E34] group-hover:text-white transition-colors" />
                    <span className="tracking-wide">{t.requestCustomization}</span>
                    <span className="text-[10px] text-[#8C7355] group-hover:text-white/90 font-normal hidden sm:inline">
                      · {language === 'hi' ? 'विशेष रंग, नाप या डिज़ाइन' : 'Custom Color, Size, Pattern'}
                    </span>
                  </button>
                </div>
              )}

              {/* Tabs for Story, Craft, Audio & Reviews */}
              <div className="space-y-3 pt-2">
                <div className="flex items-center gap-3 border-b border-[#E6D5C3] pb-2 text-xs font-semibold overflow-x-auto">
                  <button
                    type="button"
                    onClick={() => setActiveTab('details')}
                    className={`pb-1 border-b-2 transition-all whitespace-nowrap ${
                      activeTab === 'details'
                        ? 'border-[#8B5E34] text-[#8B5E34] font-bold'
                        : 'border-transparent text-[#8C7355]'
                    }`}
                  >
                    {language === 'hi' ? 'उत्पाद विवरण' : 'Product Story'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('craft')}
                    className={`pb-1 border-b-2 transition-all whitespace-nowrap ${
                      activeTab === 'craft'
                        ? 'border-[#8B5E34] text-[#8B5E34] font-bold'
                        : 'border-transparent text-[#8C7355]'
                    }`}
                  >
                    {t.craftTechnique}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('audio')}
                    className={`pb-1 border-b-2 transition-all whitespace-nowrap ${
                      activeTab === 'audio'
                        ? 'border-[#8B5E34] text-[#8B5E34] font-bold'
                        : 'border-transparent text-[#8C7355]'
                    }`}
                  >
                    {language === 'hi' ? 'ऑडियो सुनें' : 'Audio Story'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('reviews')}
                    className={`pb-1 border-b-2 transition-all whitespace-nowrap flex items-center gap-1 ${
                      activeTab === 'reviews'
                        ? 'border-[#8B5E34] text-[#8B5E34] font-bold'
                        : 'border-transparent text-[#8C7355]'
                    }`}
                  >
                    <span>{language === 'hi' ? 'समीक्षाएं' : 'Reviews'}</span>
                    <span className="px-1.5 py-0.5 text-[10px] rounded-full bg-[#F5F1EE] border border-[#E6D5C3] text-[#3E2723]">
                      {ratingStats.count}
                    </span>
                  </button>
                </div>

                {activeTab === 'details' && (
                  <div className="space-y-2 text-xs text-[#6D5843] leading-relaxed">
                    {language === 'hi' ? (
                      <div>
                        <p className="font-serif leading-relaxed text-[#3E2723]">
                          {product.descriptionHindi || product.descriptionEnglish}
                        </p>
                        {product.descriptionEnglish && (
                          <div className="mt-3 p-2.5 bg-[#FAF9F7] rounded-xl border border-[#E6D5C3] text-[11px] text-[#8C7355]">
                            <span className="font-bold block text-[#6D5843]">अंग्रेज़ी सारांश:</span>
                            {product.descriptionEnglish}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div>
                        <p className="leading-relaxed text-[#3E2723]">
                          {product.descriptionEnglish}
                        </p>
                        {product.descriptionHindi && (
                          <div className="mt-3 p-2.5 bg-[#FAF9F7] rounded-xl border border-[#E6D5C3] text-[11px] text-[#8C7355] font-serif">
                            <span className="font-bold block text-[#6D5843]">हिंदी विवरण:</span>
                            {product.descriptionHindi}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {activeTab === 'craft' && (
                  <div className="space-y-2 text-xs text-[#6D5843]">
                    <p>
                      <strong className="text-[#3E2723]">{t.craftTechnique}:</strong>{' '}
                      {product.craftTechnique ||
                        (language === 'hi'
                          ? 'पारंपरिक भारतीय हस्तशिल्प'
                          : 'Traditional Indian Handcraft')}
                    </p>
                    <p>
                      <strong className="text-[#3E2723]">{t.materialsUsed}:</strong>{' '}
                      {product.materials ||
                        (language === 'hi'
                          ? 'प्राकृतिक एवं शुद्ध सामग्री'
                          : 'Sustainably sourced natural materials')}
                    </p>
                    <p>
                      <strong className="text-[#3E2723]">{t.clusterOrigin}:</strong>{' '}
                      {product.artisanLocation}
                    </p>
                  </div>
                )}

                {activeTab === 'audio' && (
                  <div className="p-4 bg-[#FAF9F7] border border-[#E6D5C3] rounded-2xl space-y-4">
                    {/* Language Selector for Voice Story */}
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-[#3E2723] block">
                        {language === 'hi'
                          ? 'कहानी सुनने के लिए अपनी पसंदीदा भाषा चुनें:'
                          : 'Choose voice story language:'}
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {[
                          { code: 'hi', label: 'हिन्दी (Hindi)' },
                          { code: 'en', label: 'English' },
                          { code: 'gu', label: 'ગુજરાતી (Gujarati)' },
                          { code: 'mr', label: 'मराठी (Marathi)' },
                          { code: 'bn', label: 'বাংলা (Bengali)' },
                          { code: 'ta', label: 'தமிழ் (Tamil)' },
                          { code: 'te', label: 'తెలుగు (Telugu)' },
                        ].map((langItem) => (
                          <button
                            key={langItem.code}
                            type="button"
                            onClick={() => {
                              stopStoryAudio();
                              setStoryAudioNotice(null);
                              setVoiceStoryLang(langItem.code);
                            }}
                            className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${
                              voiceStoryLang === langItem.code
                                ? 'bg-[#8B5E34] text-white shadow-2xs scale-105'
                                : 'bg-white text-[#6D5843] border border-[#E6D5C3] hover:bg-[#F5F1EE]'
                            }`}
                          >
                            {langItem.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center gap-3 pt-1">
                      <button
                        type="button"
                        disabled={isTranslatingStory}
                        onClick={handleTogglePlayAudio}
                        className={`p-3.5 rounded-full text-white shadow-xs transition-transform active:scale-95 flex items-center justify-center cursor-pointer disabled:opacity-60 ${
                          isPlayingAudio
                            ? 'bg-[#3E2723] ring-4 ring-[#8B5E34]/30'
                            : 'bg-[#8B5E34] hover:bg-[#734B26]'
                        }`}
                      >
                        {isTranslatingStory ? (
                          <Loader2 className="w-5 h-5 animate-spin" />
                        ) : (
                          <Volume2 className={`w-5 h-5 ${isPlayingAudio ? 'animate-bounce' : ''}`} />
                        )}
                      </button>
                      <div className="flex-1">
                        <h4 className="text-xs font-bold text-[#3E2723] flex items-center gap-2">
                          <span>
                            {isTranslatingStory
                              ? language === 'hi'
                                ? 'कहानी का अनुवाद हो रहा है...'
                                : 'Translating craft story...'
                              : isPlayingAudio
                              ? language === 'hi'
                                ? '▶ कहानी सुनाई जा रही है...'
                                : '▶ Narrating Craft Story...'
                              : language === 'hi'
                              ? 'कारीगर की आवाज में शिल्प की कहानी सुनें'
                              : 'Listen to Handcrafted Heritage Voice Narrative'}
                          </span>
                        </h4>
                        <p className="text-[11px] text-[#8C7355]">
                          {language === 'hi'
                            ? 'प्रामाणिक शिल्पी परंपरा और तकनीक की मौखिक व्याख्या'
                            : 'Authentic spoken lore and craft techniques in your preferred Indian language'}
                        </p>
                      </div>
                    </div>

                    {storyTranslateError && (
                      <div className="p-2.5 bg-red-50 border border-red-200 rounded-xl text-[11px] text-red-700 flex items-center gap-2">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>{storyTranslateError}</span>
                      </div>
                    )}

                    {storyAudioNotice && (
                      <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-800 flex items-center gap-2">
                        <Volume2 className="w-3.5 h-3.5 shrink-0" />
                        <span>{storyAudioNotice}</span>
                      </div>
                    )}

                    {/* Story Spoken Text Preview */}
                    <div className="p-3 bg-white border border-[#E6D5C3] rounded-xl text-xs text-[#6D5843] italic leading-relaxed">
                      {isTranslatingStory ? (
                        <span className="flex items-center gap-2 text-[#8B5E34] not-italic font-medium">
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          {language === 'hi'
                            ? 'चयनित भाषा में कहानी का पूर्ण अनुवाद किया जा रहा है...'
                            : 'Translating complete craft story into the selected language...'}
                        </span>
                      ) : getCachedOrNativeStoryText(voiceStoryLang) ? (
                        `"${getCachedOrNativeStoryText(voiceStoryLang)}"`
                      ) : (
                        <span className="not-italic text-[#8C7355]">
                          {language === 'hi'
                            ? 'चयनित भाषा में ऑडियो चलाने के लिए ऊपर प्ले बटन दबाएं।'
                            : 'Click play above to translate and listen to the story in the selected language.'}
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {activeTab === 'reviews' && (
                  <div className="space-y-4">
                    {/* Rating Summary & Distribution */}
                    <div className="p-4 bg-[#FAF9F7] border border-[#E6D5C3] rounded-2xl grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                      <div className="text-center sm:text-left">
                        <div className="flex items-baseline justify-center sm:justify-start gap-2">
                          <span className="text-3xl font-bold font-serif text-[#3E2723]">
                            {ratingStats.count > 0 ? ratingStats.average.toFixed(1) : '0.0'}
                          </span>
                          <span className="text-xs text-[#8C7355]">
                            {language === 'hi' ? '5 में से' : 'out of 5'}
                          </span>
                        </div>
                        <div className="flex items-center justify-center sm:justify-start gap-1 mt-1">
                          {[1, 2, 3, 4, 5].map((s) => (
                            <Star
                              key={s}
                              className={`w-4 h-4 ${
                                s <= Math.round(ratingStats.average)
                                  ? 'fill-amber-500 text-amber-500'
                                  : 'text-[#D6C5B3]'
                              }`}
                            />
                          ))}
                        </div>
                        <p className="text-[11px] text-[#6D5843] mt-1">
                          {language === 'hi'
                            ? `${ratingStats.count} सत्यापित खरीदारों पर आधारित`
                            : `Based on ${ratingStats.count} verified buyer${ratingStats.count === 1 ? '' : 's'}`}
                        </p>
                      </div>

                      <div className="space-y-1.5">
                        {ratingStats.distribution.map((row) => (
                          <div key={row.star} className="flex items-center gap-2 text-[11px]">
                            <span className="w-6 text-right font-bold text-[#3E2723]">{row.star}★</span>
                            <div className="flex-1 h-2 bg-white border border-[#E6D5C3] rounded-full overflow-hidden">
                              <div
                                className="h-full bg-[#8B5E34] rounded-full transition-all"
                                style={{ width: `${row.pct}%` }}
                              />
                            </div>
                            <span className="w-7 text-[#8C7355] text-right">{row.count}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Write Verified Purchase Review */}
                    {!isOwnProduct && (
                      <div className="p-4 bg-white border border-[#E6D5C3] rounded-2xl space-y-3">
                        {!authSession?.isAuthenticated ? (
                          <div className="flex items-center justify-between gap-2 text-xs text-[#6D5843]">
                            <span>
                              {language === 'hi'
                                ? 'सत्यापित खरीद समीक्षा सबमिट करने के लिए कृपया अपने खरीदार खाते से साइन इन करें।'
                                : 'Sign in with the account you purchased with to submit a Verified Purchase review.'}
                            </span>
                            {onRequireLogin && (
                              <button
                                type="button"
                                onClick={onRequireLogin}
                                className="px-3 py-1.5 bg-[#8B5E34] text-white rounded-xl font-bold shrink-0"
                              >
                                {language === 'hi' ? 'साइन इन' : 'Sign In'}
                              </button>
                            )}
                          </div>
                        ) : eligibleDeliveredOrders.length > 0 ? (
                          <form onSubmit={handleSubmitReview} className="space-y-3">
                            <div className="flex items-center justify-between">
                              <h4 className="text-xs font-bold text-[#3E2723] flex items-center gap-1.5">
                                <ShieldCheck className="w-4 h-4 text-emerald-700" />
                                {language === 'hi' ? 'सत्यापित खरीद समीक्षा लिखें' : 'Write a Verified Purchase Review'}
                              </h4>
                              <span className="text-[10px] font-mono text-[#8B5E34] bg-[#FAF6F0] px-2 py-0.5 rounded-md border border-[#E6D5C3]">
                                {language === 'hi' ? 'ऑर्डर' : 'Order'}{' '}
                                {eligibleDeliveredOrders[0].orderCode || eligibleDeliveredOrders[0].trackingId}
                              </span>
                            </div>

                            <div className="flex items-center gap-1.5">
                              {[1, 2, 3, 4, 5].map((star) => (
                                <button
                                  key={star}
                                  type="button"
                                  onClick={() => setRatingInput(star)}
                                  className="p-0.5 cursor-pointer"
                                >
                                  <Star
                                    className={`w-5 h-5 ${
                                      star <= ratingInput
                                        ? 'fill-amber-500 text-amber-500'
                                        : 'text-[#D6C5B3]'
                                    }`}
                                  />
                                </button>
                              ))}
                              <span className="text-xs font-bold text-[#3E2723] ml-1">{ratingInput}/5</span>
                            </div>

                            <textarea
                              rows={2}
                              value={reviewComment}
                              onChange={(e) => setReviewComment(e.target.value)}
                              placeholder={
                                language === 'hi'
                                  ? 'गुणवत्ता, कारीगरी, पैकेजिंग या उपहार अनुभव साझा करें...'
                                  : 'Share quality, finish, packaging, or gifting experience...'
                              }
                              className="w-full p-2.5 bg-[#FAF9F7] border border-[#E6D5C3] rounded-xl text-xs text-[#3E2723] focus:outline-none focus:border-[#8B5E34]"
                            />

                            <div className="flex items-center justify-between flex-wrap gap-2">
                              <div className="flex items-center gap-2">
                                <input
                                  ref={reviewPhotoInputRef}
                                  type="file"
                                  accept="image/jpeg,image/png,image/webp"
                                  onChange={handleReviewPhotoChange}
                                  className="hidden"
                                />
                                <button
                                  type="button"
                                  onClick={() => reviewPhotoInputRef.current?.click()}
                                  className="px-3 py-1.5 bg-[#FAF9F7] hover:bg-[#F5F1EE] border border-[#E6D5C3] rounded-xl text-[11px] font-semibold text-[#6D5843] flex items-center gap-1.5"
                                >
                                  <Camera className="w-3.5 h-3.5 text-[#8B5E34]" />
                                  {reviewPhotoUrl
                                    ? language === 'hi'
                                      ? 'फोटो बदलें'
                                      : 'Change Photo'
                                    : language === 'hi'
                                    ? 'फोटो जोड़ें (वैकल्पिक)'
                                    : 'Add Photo (Optional)'}
                                </button>
                                {reviewPhotoUrl && (
                                  <img
                                    src={reviewPhotoUrl}
                                    alt="Review upload preview"
                                    className="w-8 h-8 rounded-lg object-cover border border-[#E6D5C3]"
                                  />
                                )}
                              </div>

                              <button
                                type="submit"
                                disabled={isSubmittingReview}
                                className="px-4 py-1.5 bg-[#8B5E34] hover:bg-[#734B26] text-white text-xs font-bold rounded-xl disabled:opacity-50"
                              >
                                {isSubmittingReview
                                  ? language === 'hi'
                                    ? 'भेजा जा रहा है...'
                                    : 'Submitting...'
                                  : language === 'hi'
                                  ? 'समीक्षा सबमिट करें'
                                  : 'Submit Review'}
                              </button>
                            </div>
                            {reviewError && <p className="text-[11px] text-red-600">{reviewError}</p>}
                          </form>
                        ) : alreadyReviewedForProduct ? (
                          <div className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2 flex items-center gap-2">
                            <ShieldCheck className="w-4 h-4 shrink-0" />
                            <span>
                              {language === 'hi'
                                ? 'आप इस हस्तशिल्प के लिए अपनी सत्यापित खरीद समीक्षा पहले ही दे चुके हैं।'
                                : 'You have already submitted a Verified Purchase review for this craft.'}
                            </span>
                          </div>
                        ) : (
                          <div className="text-xs text-[#8C7355] flex items-center gap-2">
                            <ShieldCheck className="w-4 h-4 text-[#8B5E34] shrink-0" />
                            <span>
                              {language === 'hi' ? (
                                <>
                                  समीक्षाएं केवल <strong>सत्यापित खरीद (Verified Purchases)</strong> तक सीमित हैं (जिनका ऑर्डर डिलीवर हो चुका है)।
                                </>
                              ) : (
                                <>
                                  Reviews are restricted to <strong>Verified Purchases</strong> (customers whose order for this craft is Delivered).
                                </>
                              )}
                            </span>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Review List */}
                    {productReviews.length === 0 ? (
                      <div className="py-6 text-center text-xs text-[#8C7355] bg-[#FAF9F7] border border-[#E6D5C3] rounded-2xl">
                        {language === 'hi'
                          ? 'इस उत्पाद के लिए अभी तक कोई सत्यापित ग्राहक समीक्षा नहीं है।'
                          : 'No verified customer reviews yet for this product.'}
                      </div>
                    ) : (
                      <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                        {productReviews.map((rev) => {
                          const isOwner = authSession?.isAuthenticated && authSession.userId === rev.customerId;
                          const isEditing = editingReviewId === rev.id;
                          return (
                            <div
                              key={rev.id}
                              className="p-3.5 bg-white border border-[#E6D5C3] rounded-2xl space-y-2"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div>
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="text-xs font-bold text-[#3E2723]">{rev.customerName}</span>
                                    {rev.verifiedPurchase && (
                                      <span className="text-[10px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full flex items-center gap-1">
                                        <ShieldCheck className="w-3 h-3" />{' '}
                                        {language === 'hi' ? 'सत्यापित खरीद' : 'Verified Purchase'}
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-1 mt-1">
                                    {[1, 2, 3, 4, 5].map((s) => (
                                      <Star
                                        key={s}
                                        className={`w-3 h-3 ${
                                          s <= rev.rating ? 'fill-amber-500 text-amber-500' : 'text-[#D6C5B3]'
                                        }`}
                                      />
                                    ))}
                                    <span className="text-[10px] text-[#8C7355] ml-1.5">
                                      {new Date(rev.createdAt).toLocaleDateString(
                                        language === 'hi' ? 'hi-IN' : 'en-IN',
                                        {
                                          day: '2-digit',
                                          month: 'short',
                                          year: 'numeric',
                                        }
                                      )}
                                    </span>
                                  </div>
                                </div>

                                {isOwner && (
                                  <div className="flex items-center gap-1">
                                    {onEditReview && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditingReviewId(isEditing ? null : rev.id);
                                          setEditRating(rev.rating);
                                          setEditComment(rev.comment);
                                        }}
                                        className="text-[10px] font-semibold text-[#8B5E34] hover:underline px-1.5 py-0.5"
                                      >
                                        {isEditing
                                          ? language === 'hi'
                                            ? 'रद्द करें'
                                            : 'Cancel'
                                          : language === 'hi'
                                          ? 'संपादित करें'
                                          : 'Edit'}
                                      </button>
                                    )}
                                    {onDeleteReview && (
                                      <button
                                        type="button"
                                        onClick={() => onDeleteReview(rev.id)}
                                        className="text-[#8C7355] hover:text-red-600 p-1"
                                        title={language === 'hi' ? 'समीक्षा हटाएं' : 'Delete your review'}
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>

                              {isEditing ? (
                                <div className="space-y-2 pt-1">
                                  <div className="flex items-center gap-1">
                                    {[1, 2, 3, 4, 5].map((s) => (
                                      <button
                                        key={s}
                                        type="button"
                                        onClick={() => setEditRating(s)}
                                      >
                                        <Star
                                          className={`w-4 h-4 ${
                                            s <= editRating ? 'fill-amber-500 text-amber-500' : 'text-[#D6C5B3]'
                                          }`}
                                        />
                                      </button>
                                    ))}
                                  </div>
                                  <textarea
                                    rows={2}
                                    value={editComment}
                                    onChange={(e) => setEditComment(e.target.value)}
                                    className="w-full p-2 text-xs bg-[#FAF9F7] border border-[#E6D5C3] rounded-lg"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (onEditReview && editComment.trim().length >= 5) {
                                        onEditReview(rev.id, editRating, editComment.trim(), rev.photoUrl);
                                        setEditingReviewId(null);
                                      }
                                    }}
                                    className="px-3 py-1 bg-[#8B5E34] text-white text-[11px] font-bold rounded-lg"
                                  >
                                    {language === 'hi' ? 'बदलाव सहेजें' : 'Save Changes'}
                                  </button>
                                </div>
                              ) : (
                                <p className="text-xs text-[#3E2723] leading-relaxed">{rev.comment}</p>
                              )}

                              {rev.photoUrl && (
                                <img
                                  src={rev.photoUrl}
                                  alt="Customer review photo"
                                  className="w-20 h-20 rounded-xl object-cover border border-[#E6D5C3]"
                                />
                              )}

                              {/* Artisan Reply Display or Form */}
                              {rev.artisanReply ? (
                                <div className="p-2.5 bg-[#FAF6F0] border-l-2 border-[#8B5E34] rounded-r-xl text-[11px] space-y-0.5">
                                  <span className="font-bold text-[#8B5E34] block">
                                    {language === 'hi'
                                      ? `कारीगर का उत्तर (${product.artisanName}):`
                                      : `Artisan Response (${product.artisanName}):`}
                                  </span>
                                  <p className="text-[#3E2723]">{rev.artisanReply}</p>
                                </div>
                              ) : (
                                isOwnProduct &&
                                onArtisanReplyReview && (
                                  <div className="flex items-center gap-2 pt-1">
                                    <input
                                      type="text"
                                      value={replyDrafts[rev.id] || ''}
                                      onChange={(e) =>
                                        setReplyDrafts((prev) => ({ ...prev, [rev.id]: e.target.value }))
                                      }
                                      placeholder={
                                        language === 'hi'
                                          ? 'ग्राहक को धन्यवाद दें या समीक्षा का उत्तर दें...'
                                          : 'Thank customer or reply to review...'
                                      }
                                      className="flex-1 px-2.5 py-1.5 bg-[#FAF9F7] border border-[#E6D5C3] rounded-lg text-[11px]"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const txt = (replyDrafts[rev.id] || '').trim();
                                        if (txt) {
                                          onArtisanReplyReview(rev.id, txt);
                                          setReplyDrafts((prev) => ({ ...prev, [rev.id]: '' }));
                                        }
                                      }}
                                      className="px-3 py-1.5 bg-[#8B5E34] text-white rounded-lg text-[11px] font-bold flex items-center gap-1"
                                    >
                                      <MessageSquare className="w-3 h-3" />{' '}
                                      {language === 'hi' ? 'उत्तर दें' : 'Reply'}
                                    </button>
                                  </div>
                                )
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* Tags */}
                <div className="flex flex-wrap gap-1.5 pt-2">
                  {(product.tags || []).map((tg, idx) => (
                    <span
                      key={idx}
                      className="text-[10px] font-medium bg-[#F5F1EE] text-[#6D5843] px-2 py-0.5 rounded-md border border-[#E6D5C3] flex items-center gap-1"
                    >
                      <Tag className="w-2.5 h-2.5 text-[#8B5E34]" /> {tg}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

      {/* Dedicated Customer Customization Request Modal - Rendered outside the ProductDetailModal backdrop */}
      {isCustomizationOpen && (
        <RequestCustomizationModal
          isOpen={isCustomizationOpen}
          onClose={() => setIsCustomizationOpen(false)}
          product={product}
          authSession={authSession}
          onRequireLogin={onRequireLogin}
          onSubmit={async (reqData) => {
            if (onRequestCustomization) {
              await onRequestCustomization(reqData);
            }
          }}
        />
      )}
    </>
  );
};

