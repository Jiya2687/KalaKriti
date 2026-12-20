import React from 'react';
import { Product } from '../types';
import { useLanguage } from '../context/LanguageContext';
import { translateCategory } from '../data/translations';
import { ShoppingBag, Heart, Star, Sparkles } from 'lucide-react';

interface ProductCardProps {
  product: Product;
  onClick: () => void;
  onAddToCart?: (e: React.MouseEvent, product: Product) => void;
  showArtisan?: boolean;
  showStatus?: boolean;
  cartQty?: number;
  isWishlisted?: boolean;
  onToggleWishlist?: (e: React.MouseEvent, product: Product) => void;
  ratingSummary?: { avg: number; count: number };
  similarityBadge?: { score: number; reason?: string };
  onCustomize?: (e: React.MouseEvent, product: Product) => void;
}

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  onClick,
  onAddToCart,
  showArtisan = true,
  showStatus = false,
  cartQty = 0,
  isWishlisted = false,
  onToggleWishlist,
  ratingSummary,
  similarityBadge,
  onCustomize,
}) => {
  const { language, t } = useLanguage();

  return (
    <div
      onClick={onClick}
      className="group relative flex flex-col bg-white border border-[#E6D5C3] rounded-3xl overflow-hidden shadow-xs hover:shadow-md hover:border-[#8B5E34]/40 hover:-translate-y-1 transition-all duration-200 cursor-pointer"
    >
      {/* Image Thumbnail Container */}
      <div className="relative w-full aspect-square bg-[#F5F1EE]/60 border-b border-[#E6D5C3] overflow-hidden flex items-center justify-center p-4">
        {product.imageEnhanced ? (
          <img
            src={product.imageEnhanced}
            alt={product.name}
            className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-300 drop-shadow-xs"
          />
        ) : (
          <span className="text-6xl group-hover:scale-110 transition-transform duration-300">
            {product.emoji}
          </span>
        )}

        {/* Discount Tag */}
        {product.oldPrice && (
          <span className="absolute top-3 left-3 text-[10px] font-bold bg-[#8B5E34] text-white px-2.5 py-0.5 rounded-full shadow-2xs">
            {language === 'hi' ? 'बचत' : 'SAVE'}{' '}
            {Math.round(((product.oldPrice - product.price) / product.oldPrice) * 100)}%
          </span>
        )}

        {/* Visual Search Match Badge */}
        {similarityBadge && (
          <span
            title={similarityBadge.reason || (language === 'hi' ? 'AI विज़ुअल मिलान' : 'AI Visual Match')}
            className="absolute bottom-2.5 left-3 text-[10px] font-bold bg-[#244238]/90 text-white px-2.5 py-0.5 rounded-full shadow-2xs flex items-center gap-1"
          >
            <Sparkles className="w-3 h-3 text-[#D8962B]" />
            {Math.round(similarityBadge.score)}% {language === 'hi' ? 'मिलान' : 'Match'}
          </span>
        )}

        {/* Wishlist Heart Button (Customer Shopping) */}
        {onToggleWishlist && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleWishlist(e, product);
            }}
            aria-label={
              isWishlisted
                ? language === 'hi'
                  ? 'विशलिस्ट से हटाएं'
                  : 'Remove from Wishlist'
                : language === 'hi'
                ? 'विशलिस्ट में जोड़ें'
                : 'Add to Wishlist'
            }
            title={
              isWishlisted
                ? language === 'hi'
                  ? 'विशलिस्ट से हटाएं'
                  : 'Remove from Wishlist'
                : language === 'hi'
                ? 'विशलिस्ट में जोड़ें'
                : 'Add to Wishlist'
            }
            className={`absolute top-3 right-3 z-10 w-8 h-8 rounded-full border shadow-xs flex items-center justify-center transition-all cursor-pointer ${
              isWishlisted
                ? 'bg-[#8B5E34] text-white border-[#8B5E34] scale-105'
                : 'bg-white/90 text-[#8B5E34] border-[#E6D5C3] hover:bg-[#FAF9F7]'
            }`}
          >
            <Heart className={`w-4 h-4 ${isWishlisted ? 'fill-white text-white' : ''}`} />
          </button>
        )}

        {/* Status Tag (Artisan Inventory View) */}
        {showStatus && (
          <span
            className={`absolute top-3 left-3 text-[10px] font-bold px-2.5 py-0.5 rounded-full ${
              product.status === 'published'
                ? 'bg-[#F5F1EE] text-[#8B5E34] border border-[#E6D5C3]'
                : 'bg-[#FDFBF9] text-[#8C7355] border border-[#E6D5C3]'
            }`}
          >
            {language === 'hi'
              ? product.status === 'published'
                ? 'प्रकाशित'
                : product.status === 'draft'
                ? 'ड्राफ्ट'
                : product.status
              : product.status}
          </span>
        )}
      </div>

      {/* Product Information */}
      <div className="flex flex-col flex-1 p-4 space-y-2">
        <div className="flex items-center justify-between gap-1 text-[11px] text-[#8B5E34] font-bold uppercase tracking-wider">
          <span className="truncate">{translateCategory(product.category, language)}</span>
          {showStatus && product.productCode ? (
            <span className="text-[10px] font-mono font-bold text-[#6D5843] bg-[#FAF9F7] px-1.5 py-0.5 rounded border border-[#E6D5C3] shrink-0">
              {product.productCode}
            </span>
          ) : (
            <span className="text-[10px] font-normal text-[#8C7355] shrink-0">
              {language === 'hi' ? 'हस्तनिर्मित' : 'Handmade'}
            </span>
          )}
        </div>

        <h3 className="text-sm font-bold text-[#3E2723] leading-snug line-clamp-2 group-hover:text-[#8B5E34] transition-colors">
          {product.name}
        </h3>

        {ratingSummary && ratingSummary.count > 0 && (
          <div className="flex items-center gap-1 text-[11px] text-[#6D5843]">
            <Star className="w-3.5 h-3.5 text-[#D8962B] fill-[#D8962B]" />
            <span className="font-bold text-[#3E2723]">{ratingSummary.avg.toFixed(1)}</span>
            <span className="text-[#8C7355]">({ratingSummary.count})</span>
          </div>
        )}

        {showArtisan && (
          <p className="text-[11px] text-[#8C7355] flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-[#8B5E34]" />{' '}
            {product.artisanName || (language === 'hi' ? 'मास्टर कारीगर' : 'Master Artisan')} ·{' '}
            {(product.artisanLocation || (language === 'hi' ? 'भारत' : 'India')).split(',')[0]}
          </p>
        )}

        <div className="flex items-center justify-between pt-2 mt-auto border-t border-[#E6D5C3]">
          <div className="flex items-baseline gap-1.5">
            <span className="text-base font-bold font-serif text-[#8B5E34]">
              ₹{(Number(product.price) || 0).toLocaleString('en-IN')}
            </span>
            {product.oldPrice && (
              <span className="text-xs text-[#A68B6D] line-through">
                ₹{(Number(product.oldPrice) || 0).toLocaleString('en-IN')}
              </span>
            )}
          </div>

          {onAddToCart && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onAddToCart(e, product);
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shadow-2xs ${
                cartQty > 0
                  ? 'bg-[#8B5E34] text-white hover:bg-[#734B26] border border-[#8B5E34]'
                  : 'text-[#3E2723] hover:text-white bg-[#F5F1EE] hover:bg-[#8B5E34] border border-[#E6D5C3]'
              }`}
              title={
                cartQty > 0
                  ? language === 'hi'
                    ? `कार्ट में ${cartQty} (अधिक जोड़ने या बैग देखने के लिए क्लिक करें)`
                    : `${cartQty} in Cart (Click to add more & view bag)`
                  : t.addToCart
              }
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              {cartQty > 0 ? (
                <span className="font-sans font-bold">
                  {cartQty} {language === 'hi' ? 'कार्ट में' : 'in Cart'}
                </span>
              ) : (
                <span className="text-[11px] hidden sm:inline">{t.addToCart}</span>
              )}
            </button>
          )}
        </div>

        {onCustomize && !showStatus && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onCustomize(e, product);
            }}
            className="w-full py-1.5 px-2.5 rounded-xl text-[11px] font-bold text-[#8B5E34] bg-[#FAF9F7] hover:bg-[#8B5E34] hover:text-white border border-[#E6D5C3] hover:border-[#8B5E34] transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            title={
              language === 'hi'
                ? 'रंग, आकार, डिज़ाइन या नाम कस्टमाइज़ करने का अनुरोध करें'
                : 'Customize color, shape, size, pattern or engraving'
            }
          >
            <Sparkles className="w-3 h-3" />
            <span>
              {language === 'hi' ? 'कस्टमाइज़ करें (रंग, आकार व अधिक)' : 'Customize Color, Shape & More'}
            </span>
          </button>
        )}
      </div>
    </div>
  );
};
