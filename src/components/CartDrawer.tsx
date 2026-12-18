import React from 'react';
import { CartItem } from '../types';
import { useLanguage } from '../context/LanguageContext';
import { ShoppingBag, X, Trash2, ArrowRight, Bookmark } from 'lucide-react';

interface CartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  items: CartItem[];
  onUpdateQty: (productId: string, qty: number) => void;
  onRemoveItem: (productId: string) => void;
  onProceedToCheckout: () => void;
  savedForLater?: CartItem[];
  onSaveForLater?: (productId: string) => void;
  onMoveToCart?: (productId: string) => void;
  onRemoveSaved?: (productId: string) => void;
}

export const CartDrawer: React.FC<CartDrawerProps> = ({
  isOpen,
  onClose,
  items,
  onUpdateQty,
  onRemoveItem,
  onProceedToCheckout,
  savedForLater = [],
  onSaveForLater,
  onMoveToCart,
  onRemoveSaved,
}) => {
  const { language, t } = useLanguage();
  if (!isOpen) return null;

  const subtotal = items.reduce((sum, i) => sum + i.product.price * i.quantity, 0);

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#3E2723]/50 backdrop-blur-xs">
      <div className="w-full max-w-md bg-white border-l border-[#E6D5C3] shadow-2xl flex flex-col h-full animate-in slide-in-from-right duration-200">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-[#F5F1EE] border-b border-[#E6D5C3] shrink-0">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-5 h-5 text-[#8B5E34]" />
            <h2 className="text-base font-bold font-serif text-[#3E2723]">
              {t.yourBag} ({items.length})
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[#8C7355] hover:text-[#3E2723] rounded-lg hover:bg-black/5"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Items List */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {items.length === 0 ? (
            <div className="py-14 text-center space-y-3">
              <ShoppingBag className="w-12 h-12 mx-auto text-[#A68B6D]/50" />
              <h3 className="text-base font-bold font-serif text-[#3E2723]">{t.bagEmpty}</h3>
              <p className="text-xs text-[#8C7355] max-w-xs mx-auto">{t.bagEmptySub}</p>
            </div>
          ) : (
            items.map((item) => (
              <div
                key={item.product.id}
                className="flex items-start gap-3 p-3.5 bg-white border border-[#E6D5C3] rounded-2xl shadow-2xs"
              >
                <div className="w-16 h-16 rounded-xl bg-[#F5F1EE] border border-[#E6D5C3] flex items-center justify-center shrink-0 overflow-hidden">
                  {item.product.imageEnhanced ? (
                    <img
                      src={item.product.imageEnhanced}
                      alt={item.product.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-2xl">{item.product.emoji}</span>
                  )}
                </div>

                <div className="flex-1 min-w-0">
                  <h4 className="text-xs font-bold text-[#3E2723] leading-snug line-clamp-1">
                    {item.product.name}
                  </h4>
                  <p className="text-[10px] text-[#8C7355]">
                    {language === 'hi' ? 'कारीगर' : 'By'} {item.product.artisanName}
                  </p>
                  <p className="text-xs font-bold font-serif text-[#8B5E34] mt-1">
                    ₹{item.product.price.toLocaleString('en-IN')}
                  </p>

                  {/* Quantity & Save for Later Controls */}
                  <div className="flex items-center justify-between mt-2 gap-2">
                    <div className="flex items-center border border-[#E6D5C3] rounded-lg bg-[#FAF9F7]">
                      <button
                        type="button"
                        onClick={() => onUpdateQty(item.product.id, item.quantity - 1)}
                        className="w-6 h-6 flex items-center justify-center text-xs font-bold text-[#3E2723]"
                      >
                        -
                      </button>
                      <span className="text-xs font-bold px-2 text-[#3E2723]">{item.quantity}</span>
                      <button
                        type="button"
                        onClick={() => onUpdateQty(item.product.id, item.quantity + 1)}
                        className="w-6 h-6 flex items-center justify-center text-xs font-bold text-[#3E2723]"
                      >
                        +
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      {onSaveForLater && (
                        <button
                          type="button"
                          onClick={() => onSaveForLater(item.product.id)}
                          className="text-[10px] font-semibold text-[#8B5E34] hover:text-[#734B26] bg-[#F5F1EE] hover:bg-[#EFE7DF] px-2 py-1 rounded-lg border border-[#E6D5C3] flex items-center gap-1 transition-colors"
                        >
                          <Bookmark className="w-3 h-3" />
                          {language === 'hi' ? 'बाद के लिए सहेजें' : 'Save for Later'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onRemoveItem(item.product.id)}
                        className="text-xs text-[#8C7355] hover:text-red-600 flex items-center gap-1 p-1"
                        title={language === 'hi' ? 'हटाएं' : 'Remove item'}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}

          {/* Saved for Later Section */}
          {savedForLater.length > 0 && (
            <div className="pt-4 border-t border-[#E6D5C3] space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold font-serif text-[#3E2723] flex items-center gap-1.5">
                  <Bookmark className="w-3.5 h-3.5 text-[#8B5E34]" />
                  {language === 'hi'
                    ? `बाद के लिए सहेजे गए (${savedForLater.length})`
                    : `Saved for Later (${savedForLater.length})`}
                </h3>
              </div>

              <div className="space-y-2.5">
                {savedForLater.map((saved) => (
                  <div
                    key={saved.product.id}
                    className="flex items-start gap-3 p-3 bg-[#FAF9F7] border border-[#E6D5C3] rounded-2xl"
                  >
                    <div className="w-12 h-12 rounded-xl bg-white border border-[#E6D5C3] flex items-center justify-center shrink-0 overflow-hidden">
                      {saved.product.imageEnhanced ? (
                        <img
                          src={saved.product.imageEnhanced}
                          alt={saved.product.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span className="text-xl">{saved.product.emoji}</span>
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <h4 className="text-xs font-bold text-[#3E2723] leading-snug line-clamp-1">
                        {saved.product.name}
                      </h4>
                      <p className="text-[10px] text-[#8C7355]">
                        {language === 'hi' ? 'कारीगर' : 'By'} {saved.product.artisanName} · ₹{saved.product.price.toLocaleString('en-IN')}
                      </p>

                      <div className="flex items-center gap-2 mt-2">
                        {onMoveToCart && (
                          <button
                            type="button"
                            onClick={() => onMoveToCart(saved.product.id)}
                            className="px-2.5 py-1 bg-[#8B5E34] hover:bg-[#734B26] text-white text-[10px] font-bold rounded-lg transition-colors"
                          >
                            {language === 'hi' ? 'बैग में ले जाएं' : 'Move to Bag'}
                          </button>
                        )}
                        {onRemoveSaved && (
                          <button
                            type="button"
                            onClick={() => onRemoveSaved(saved.product.id)}
                            className="px-2 py-1 text-[10px] font-semibold text-[#8C7355] hover:text-red-600 rounded-lg"
                          >
                            {language === 'hi' ? 'हटाएं' : 'Remove'}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer with Checkout Actions */}
        {items.length > 0 && (
          <div className="p-6 bg-[#F5F1EE] border-t border-[#E6D5C3] space-y-4 shrink-0">
            <div className="space-y-1.5 text-xs text-[#6D5843]">
              <div className="flex justify-between">
                <span>{t.subtotal}</span>
                <span className="font-bold text-[#3E2723]">₹{subtotal.toLocaleString('en-IN')}</span>
              </div>
              <div className="flex justify-between">
                <span>{t.shippingCharge}</span>
                <span className="text-green-700 font-bold">{t.freeShipping}</span>
              </div>
              <div className="flex justify-between text-sm font-bold text-[#3E2723] pt-2 border-t border-[#E6D5C3]">
                <span>{t.totalPayable}</span>
                <span className="text-[#8B5E34] font-serif">
                  ₹{subtotal.toLocaleString('en-IN')}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                onClose();
                onProceedToCheckout();
              }}
              className="w-full py-3.5 bg-[#8B5E34] hover:bg-[#734B26] text-white rounded-2xl text-xs font-bold shadow-md transition-transform active:scale-98 flex items-center justify-center gap-2"
            >
              {t.proceedToCheckout} <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

