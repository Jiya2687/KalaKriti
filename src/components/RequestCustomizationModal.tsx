import React, { useState, useEffect } from 'react';
import { Product, CustomizationRequest, AuthSession } from '../types';
import { useLanguage } from '../context/LanguageContext';
import { supabase } from '../lib/supabase';
import {
  Sparkles,
  Palette,
  Scissors,
  Ruler,
  MessageSquare,
  Check,
  X,
  User,
  Phone,
  Mail,
  Layers,
  Shapes,
  Hash,
  UploadCloud,
  Image as ImageIcon,
  LogIn,
  AlertCircle,
  Loader2,
  Type,
  Calendar,
  Feather,
} from 'lucide-react';

interface RequestCustomizationModalProps {
  isOpen: boolean;
  onClose: () => void;
  product: Product | null;
  authSession?: AuthSession | null;
  onRequireLogin?: () => void;
  onSubmit: (request: Omit<CustomizationRequest, 'id' | 'createdAt' | 'status'>) => Promise<void> | void;
}

export const RequestCustomizationModal: React.FC<RequestCustomizationModalProps> = ({
  isOpen,
  onClose,
  product,
  authSession,
  onRequireLogin,
  onSubmit,
}) => {
  const { language, t } = useLanguage();

  const [color, setColor] = useState('');
  const [pattern, setPattern] = useState('');
  const [printDesign, setPrintDesign] = useState('');
  const [shape, setShape] = useState('');
  const [size, setSize] = useState('');
  const [materialFinish, setMaterialFinish] = useState('');
  const [personalizationText, setPersonalizationText] = useState('');
  const [occasionTimeline, setOccasionTimeline] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [message, setMessage] = useState('');

  // Contact Info
  const [customerName, setCustomerName] = useState(authSession?.userName || '');
  const [customerPhone, setCustomerPhone] = useState(authSession?.userPhone || '');
  const [customerEmail, setCustomerEmail] = useState(authSession?.userEmail || '');

  // Reference Image
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Reset customization draft whenever modal opens for a product
  useEffect(() => {
    if (isOpen && product) {
      setColor('');
      setPattern('');
      setPrintDesign('');
      setShape('');
      setSize('');
      setMaterialFinish('');
      setPersonalizationText('');
      setOccasionTimeline('');
      setQuantity(1);
      setMessage('');
      setImageFile(null);
      setImagePreview(null);
      setErrorMsg('');
      setIsSubmitted(false);
    }
  }, [isOpen, product?.id]);

  // Keep contact info in sync if authSession changes
  useEffect(() => {
    if (authSession) {
      if (!customerName && authSession.userName) setCustomerName(authSession.userName);
      if (!customerPhone && authSession.userPhone) setCustomerPhone(authSession.userPhone);
      if (!customerEmail && authSession.userEmail) setCustomerEmail(authSession.userEmail);
    }
  }, [authSession]);

  if (!isOpen || !product) return null;

  const isAuthenticatedCustomer = Boolean(
    authSession && authSession.isAuthenticated && authSession.role === 'customer'
  );

  const quickColors = [
    language === 'hi' ? 'गहरा नील (Indigo)' : 'Royal Indigo Blue',
    language === 'hi' ? 'गेरुआ / टेराकोटा' : 'Terracotta Rust',
    language === 'hi' ? 'मस्टर्ड / हल्दी पीला' : 'Deep Ochre Yellow',
    language === 'hi' ? 'प्राकृतिक कोरा / क्रीम' : 'Natural Raw Cream',
    language === 'hi' ? 'मद्दर लाल (Madder Red)' : 'Earthen Madder Red',
    language === 'hi' ? 'पन्ना हरा (Emerald)' : 'Forest Emerald Green',
  ];

  const quickPatterns = [
    language === 'hi' ? 'पारंपरिक अजरक जाली' : 'Ajrakh Geometric Lattice',
    language === 'hi' ? 'मोर व अभला दर्पण कार्य' : 'Peacock & Abhala Mirrors',
    language === 'hi' ? 'पारंपरिक पुष्प बूटी' : 'Floral Handcrafted Butis',
    language === 'hi' ? 'मंदिर बॉर्डर किनारी' : 'Temple Border & Tassels',
  ];

  const quickDesigns = [
    language === 'hi' ? 'हस्त ब्लॉक प्रिंट' : 'Traditional Hand Block Print',
    language === 'hi' ? 'कलमकारी आलेखन' : 'Kalamkari Hand Painting',
    language === 'hi' ? 'बांधनी टाई-डाई' : 'Bandhani Tie & Dye',
    language === 'hi' ? 'ज़री बॉर्डर धागा' : 'Zari Fine Threadwork',
  ];

  const quickShapes = [
    language === 'hi' ? 'गोल / चक्राकार' : 'Circular / Round',
    language === 'hi' ? 'अंडाकार' : 'Oval Elegance',
    language === 'hi' ? 'वर्गाकार' : 'Classic Square',
    language === 'hi' ? 'आयताकार' : 'Classic Rectangular',
    language === 'hi' ? 'षट्कोणीय (Hexagonal)' : 'Hexagonal / Octagonal',
    language === 'hi' ? 'प्राकृतिक स्वरूप' : 'Organic / Asymmetric',
  ];

  const quickSizes = [
    language === 'hi' ? 'छोटा / कॉम्पैक्ट' : 'Compact / Small',
    language === 'hi' ? 'मानक मध्यम' : 'Standard Medium',
    language === 'hi' ? 'बड़ा / स्टेटमेंट पीस' : 'Large Statement Piece',
    language === 'hi' ? 'टेबल / दीवार अनुसार कस्टम' : 'Custom Wall / Table Fit',
  ];

  const quickMaterials = [
    language === 'hi' ? 'शुद्ध काला कॉटन' : 'Pure Organic Kala Cotton',
    language === 'hi' ? 'हथकरघा मलबरी सिल्क' : 'Handspun Mulberry Silk',
    language === 'hi' ? 'प्राकृतिक टेराकोटा मिट्टी' : 'Natural Fired Terracotta',
    language === 'hi' ? 'एंटीक मैट पीतल फ़िनिश' : 'Antique Matte Brass Finish',
    language === 'hi' ? 'हस्त-नक्काशीदार शीशम' : 'Hand-Carved Sheesham Wood',
  ];

  const quickOccasions = [
    language === 'hi' ? 'सामान्य शिल्प समय (7-10 दिन)' : 'Standard Craft Time (7-10 days)',
    language === 'hi' ? 'विवाह / उत्सव उपहार' : 'Wedding / Festive Gifting',
    language === 'hi' ? 'गृह प्रवेश / इंटीरियर सजावट' : 'Housewarming / Home Decor',
    language === 'hi' ? 'विशिष्ट इवेंट / कॉर्पोरेट बैच' : 'Event / Corporate Keepsake',
  ];

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Check size limit (max 5MB)
    if (file.size > 5 * 1024 * 1024) {
      setErrorMsg(language === 'hi' ? 'छवि का आकार 5MB से कम होना चाहिए।' : 'Image size must be under 5MB.');
      return;
    }

    setImageFile(file);
    const reader = new FileReader();
    reader.onload = () => {
      setImagePreview(reader.result as string);
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveImage = () => {
    setImageFile(null);
    setImagePreview(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!isAuthenticatedCustomer) {
      setErrorMsg(
        language === 'hi'
          ? 'अनुरोध भेजने हेतु कृपया ग्राहक के रूप में लॉग इन करें।'
          : 'Please log in as a customer to submit a customization request.'
      );
      return;
    }

    if (!customerName.trim() || !customerPhone.trim()) {
      setErrorMsg(
        language === 'hi'
          ? 'कृपया अपना नाम और संपर्क नंबर भरें।'
          : 'Please provide your name and contact phone.'
      );
      return;
    }

    setErrorMsg('');
    setIsSubmitting(true);

    try {
      let finalImageUrl: string | null = imagePreview || null;

      // Upload to Supabase Storage if available
      if (imageFile) {
        setIsUploading(true);
        try {
          const fileExt = imageFile.name.split('.').pop() || 'jpg';
          const fileName = `customization_${Date.now()}_${Math.random().toString(36).substring(2, 8)}.${fileExt}`;
          const filePath = `${authSession.userId}/${fileName}`;

          const { data: uploadData, error: uploadError } = await supabase.storage
            .from('customizations')
            .upload(filePath, imageFile);

          if (uploadError) {
            console.error('[Supabase Storage Error]:', uploadError);
            setErrorMsg(
              language === 'hi'
                ? 'संदर्भ छवि अपलोड करने में विफल। कृपया पुनः प्रयास करें।'
                : 'Failed to upload reference image. Please try again.'
            );
            setIsSubmitting(false);
            setIsUploading(false);
            return;
          }

          if (uploadData) {
            const { data: publicUrlData } = supabase.storage
              .from('customizations')
              .getPublicUrl(uploadData.path);
            finalImageUrl = publicUrlData?.publicUrl || uploadData.path;
          }
        } catch (storageErr) {
          console.error('[Supabase Storage Error]:', storageErr);
          setErrorMsg(
            language === 'hi'
              ? 'संदर्भ छवि अपलोड करने में विफल। कृपया पुनः प्रयास करें।'
              : 'Failed to upload reference image. Please try again.'
          );
          setIsSubmitting(false);
          setIsUploading(false);
          return;
        } finally {
          setIsUploading(false);
        }
      }

      await onSubmit({
        productId: product.id,
        productName: product.name,
        productCategory: product.category,
        productPrice: product.price,
        productEmoji: product.emoji,
        productImage: product.imageEnhanced || product.imageOriginal,
        artisanId: product.artisanId || '',
        artisanName: product.artisanName,
        artisanLocation: product.artisanLocation,
        customerId: authSession.userId,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        customerEmail: customerEmail.trim() || undefined,
        color: color.trim() || (language === 'hi' ? 'कारीगर की पसंद अनुसार' : 'Artisan Original Palette'),
        pattern: pattern.trim() || (language === 'hi' ? 'पारंपरिक रूपांकन' : 'Traditional Motif'),
        printDesign: printDesign.trim() || undefined,
        shape: shape.trim() || undefined,
        size: size.trim() || (language === 'hi' ? 'मानक आकार' : 'Standard Dimensions'),
        materialFinish: materialFinish.trim() || undefined,
        personalizationText: personalizationText.trim() || undefined,
        occasionTimeline: occasionTimeline.trim() || undefined,
        quantity: Math.max(1, quantity),
        message: message.trim(),
        referenceImage: finalImageUrl,
      });

      setIsSubmitted(true);
      setTimeout(() => {
        setIsSubmitted(false);
        onClose();
      }, 2000);
    } catch (err: any) {
      console.error('[Supabase Error] Failed to submit customization request:', err);
      setErrorMsg(
        language === 'hi'
          ? 'कस्टमाइज़ेशन अनुरोध भेजने में असमर्थ। कृपया पुनः प्रयास करें।'
          : 'Unable to send customization request. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget && !isSubmitting) {
          onClose();
        }
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[#3E2723]/60 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl bg-white border border-[#E6D5C3] rounded-3xl shadow-2xl overflow-hidden max-h-[92vh] flex flex-col animate-in fade-in zoom-in-95 duration-200"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-[#FAF9F7] border-b border-[#E6D5C3]">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-[#F5F1EE] text-[#8B5E34] rounded-xl border border-[#E6D5C3]">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold font-serif text-[#3E2723]">
                {t.customizationModalTitle}
              </h3>
              <p className="text-xs text-[#8C7355]">{t.customizationModalSubtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            className="p-1.5 text-[#8C7355] hover:text-[#3E2723] rounded-lg hover:bg-black/5 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        {isSubmitted ? (
          <div className="p-10 text-center space-y-4 my-auto">
            <div className="w-16 h-16 mx-auto bg-green-100 text-green-700 rounded-full flex items-center justify-center shadow-xs">
              <Check className="w-8 h-8" />
            </div>
            <h4 className="text-lg font-bold font-serif text-[#3E2723]">
              {language === 'hi' ? 'अनुरोध सफलतापूर्वक भेजा गया!' : 'Customization Request Sent!'}
            </h4>
            <p className="text-xs text-[#6D5843] max-w-md mx-auto leading-relaxed">
              {t.customizationSubmittedToast}
            </p>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              e.stopPropagation();
              handleSubmit(e);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.target as HTMLElement).tagName !== 'TEXTAREA') {
                e.preventDefault();
              }
            }}
            onClick={(e) => e.stopPropagation()}
            className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5"
          >
            {/* Product Summary Header Pill */}
            <div className="p-3.5 bg-[#FAF9F7] border border-[#E6D5C3] rounded-2xl flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl bg-white border border-[#E6D5C3] flex items-center justify-center text-xl overflow-hidden shrink-0">
                  {product.imageEnhanced ? (
                    <img src={product.imageEnhanced} alt={product.name} className="w-full h-full object-cover" />
                  ) : (
                    <span>{product.emoji}</span>
                  )}
                </div>
                <div>
                  <h4 className="font-bold text-[#3E2723]">{product.name}</h4>
                  <p className="text-[11px] text-[#8C7355]">
                    {language === 'hi' ? 'मास्टर कारीगर:' : 'Crafted by:'} <span className="font-semibold text-[#8B5E34]">{product.artisanName}</span> {product.artisanLocation && `(${product.artisanLocation})`}
                  </p>
                </div>
              </div>
              <div className="text-right shrink-0">
                <span className="text-[10px] text-[#8C7355] block">{language === 'hi' ? 'मूल शिल्प मूल्य' : 'Base Price'}</span>
                <span className="font-bold font-serif text-[#8B5E34] text-sm">₹{product.price.toLocaleString('en-IN')}</span>
              </div>
            </div>

            {/* Authentication Guard Warning */}
            {!isAuthenticatedCustomer && (
              <div className="p-4 bg-[#FFF8F0] border border-[#E6D5C3] rounded-2xl space-y-3">
                <div className="flex items-start gap-2.5 text-xs text-[#8B5E34]">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#8B5E34]" />
                  <div>
                    <span className="font-bold block">
                      {language === 'hi' ? 'ग्राहक प्रमाणीकरण आवश्यक है' : 'Customer Authentication Required'}
                    </span>
                    <p className="text-[#6D5843] text-[11px] mt-0.5">
                      {language === 'hi'
                        ? 'कारीगरों को सीधे कस्टमाइज़ेशन अनुरोध भेजने के लिए कृपया अपने ग्राहक खाते से लॉगिन करें।'
                        : 'To protect artisan time and craft authenticity, customization requests can only be sent by logged-in customers.'}
                    </p>
                  </div>
                </div>
                {onRequireLogin && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onRequireLogin();
                    }}
                    className="flex items-center justify-center gap-2 w-full py-2 px-3 text-xs font-bold text-white bg-[#8B5E34] hover:bg-[#734B26] rounded-xl transition-colors shadow-xs"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    {language === 'hi' ? 'ग्राहक के रूप में लॉगिन करें' : 'Sign In as Customer to Continue'}
                  </button>
                )}
              </div>
            )}

            {errorMsg && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs font-medium flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Field 1: Color Preference */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-[#3E2723] flex items-center gap-1.5">
                <Palette className="w-3.5 h-3.5 text-[#8B5E34]" />
                {t.customColorLabel}
              </label>
              <div className="flex flex-wrap gap-1.5">
                {quickColors.map((qc) => (
                  <button
                    key={qc}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setColor(qc);
                    }}
                    className={`px-2.5 py-1 text-[11px] rounded-lg border transition-all ${
                      color === qc
                        ? 'bg-[#8B5E34] text-white border-[#8B5E34]'
                        : 'bg-white text-[#6D5843] border-[#E6D5C3] hover:bg-[#FAF9F7]'
                    }`}
                  >
                    {qc}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={color}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => setColor(e.target.value)}
                placeholder={t.customColorPlaceholder}
                className="w-full p-2.5 text-xs bg-white border border-[#E6D5C3] rounded-xl focus:ring-2 focus:ring-[#8B5E34] text-[#3E2723]"
              />
            </div>

            {/* Field 2: Pattern / Motif */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-[#3E2723] flex items-center gap-1.5">
                <Scissors className="w-3.5 h-3.5 text-[#8B5E34]" />
                {t.customPatternLabel}
              </label>
              <div className="flex flex-wrap gap-1.5">
                {quickPatterns.map((qp) => (
                  <button
                    key={qp}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setPattern(qp);
                    }}
                    className={`px-2.5 py-1 text-[11px] rounded-lg border transition-all ${
                      pattern === qp
                        ? 'bg-[#8B5E34] text-white border-[#8B5E34]'
                        : 'bg-white text-[#6D5843] border-[#E6D5C3] hover:bg-[#FAF9F7]'
                    }`}
                  >
                    {qp}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={pattern}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => setPattern(e.target.value)}
                placeholder={t.customPatternPlaceholder}
                className="w-full p-2.5 text-xs bg-white border border-[#E6D5C3] rounded-xl focus:ring-2 focus:ring-[#8B5E34] text-[#3E2723]"
              />
            </div>

            {/* Field 3: Print / Design */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-[#3E2723] flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-[#8B5E34]" />
                {t.customDesignLabel}
              </label>
              <div className="flex flex-wrap gap-1.5">
                {quickDesigns.map((qd) => (
                  <button
                    key={qd}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setPrintDesign(qd);
                    }}
                    className={`px-2.5 py-1 text-[11px] rounded-lg border transition-all ${
                      printDesign === qd
                        ? 'bg-[#8B5E34] text-white border-[#8B5E34]'
                        : 'bg-white text-[#6D5843] border-[#E6D5C3] hover:bg-[#FAF9F7]'
                    }`}
                  >
                    {qd}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={printDesign}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => setPrintDesign(e.target.value)}
                placeholder={t.customDesignPlaceholder}
                className="w-full p-2.5 text-xs bg-white border border-[#E6D5C3] rounded-xl focus:ring-2 focus:ring-[#8B5E34] text-[#3E2723]"
              />
            </div>

            {/* Field 4: Shape & Quantity */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-xs font-bold text-[#3E2723] flex items-center gap-1.5">
                  <Shapes className="w-3.5 h-3.5 text-[#8B5E34]" />
                  {t.customShapeLabel}
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {quickShapes.map((qs) => (
                    <button
                      key={qs}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setShape(qs);
                      }}
                      className={`px-2 py-0.5 text-[10px] rounded-lg border transition-all ${
                        shape === qs
                          ? 'bg-[#8B5E34] text-white border-[#8B5E34]'
                          : 'bg-white text-[#6D5843] border-[#E6D5C3] hover:bg-[#FAF9F7]'
                      }`}
                    >
                      {qs}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={shape}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => setShape(e.target.value)}
                  placeholder={t.customShapePlaceholder}
                  className="w-full p-2.5 text-xs bg-white border border-[#E6D5C3] rounded-xl focus:ring-2 focus:ring-[#8B5E34] text-[#3E2723]"
                />
              </div>

              {/* Quantity */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-[#3E2723] flex items-center gap-1.5">
                  <Hash className="w-3.5 h-3.5 text-[#8B5E34]" />
                  {t.customQuantityLabel}
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setQuantity((q) => Math.max(1, q - 1));
                    }}
                    className="w-10 h-10 rounded-xl border border-[#E6D5C3] bg-[#FAF9F7] text-[#3E2723] font-bold text-sm hover:bg-[#F5F1EE] flex items-center justify-center transition-colors"
                  >
                    -
                  </button>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={quantity}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => setQuantity(Math.max(1, parseInt(e.target.value) || 1))}
                    className="flex-1 p-2.5 text-center text-xs font-bold bg-white border border-[#E6D5C3] rounded-xl focus:ring-2 focus:ring-[#8B5E34] text-[#3E2723]"
                  />
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setQuantity((q) => q + 1);
                    }}
                    className="w-10 h-10 rounded-xl border border-[#E6D5C3] bg-[#FAF9F7] text-[#3E2723] font-bold text-sm hover:bg-[#F5F1EE] flex items-center justify-center transition-colors"
                  >
                    +
                  </button>
                </div>
                <span className="text-[10px] text-[#8C7355] block">
                  {language === 'hi' ? 'एकल या सीमित बैच ऑर्डर' : 'Single piece or small custom batch'}
                </span>
              </div>
            </div>

            {/* Field 5: Custom Dimensions / Size */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-[#3E2723] flex items-center gap-1.5">
                <Ruler className="w-3.5 h-3.5 text-[#8B5E34]" />
                {t.customSizeLabel}
              </label>
              <div className="flex flex-wrap gap-1.5">
                {quickSizes.map((qsz) => (
                  <button
                    key={qsz}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSize(qsz);
                    }}
                    className={`px-2.5 py-1 text-[11px] rounded-lg border transition-all ${
                      size === qsz
                        ? 'bg-[#8B5E34] text-white border-[#8B5E34]'
                        : 'bg-white text-[#6D5843] border-[#E6D5C3] hover:bg-[#FAF9F7]'
                    }`}
                  >
                    {qsz}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={size}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => setSize(e.target.value)}
                placeholder={t.customSizePlaceholder}
                className="w-full p-2.5 text-xs bg-white border border-[#E6D5C3] rounded-xl focus:ring-2 focus:ring-[#8B5E34] text-[#3E2723]"
              />
            </div>

            {/* Field 5B: Material / Craft Finish & Custom Engraving / Monogram */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-xs font-bold text-[#3E2723] flex items-center gap-1.5">
                  <Feather className="w-3.5 h-3.5 text-[#8B5E34]" />
                  {language === 'hi' ? 'सामग्री और फ़िनिश (Material / Finish)' : 'Material & Craft Finish'}
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {quickMaterials.map((qm) => (
                    <button
                      key={qm}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setMaterialFinish(qm);
                      }}
                      className={`px-2 py-0.5 text-[10px] rounded-lg border transition-all ${
                        materialFinish === qm
                          ? 'bg-[#8B5E34] text-white border-[#8B5E34]'
                          : 'bg-white text-[#6D5843] border-[#E6D5C3] hover:bg-[#FAF9F7]'
                      }`}
                    >
                      {qm}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={materialFinish}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => setMaterialFinish(e.target.value)}
                  placeholder={
                    language === 'hi'
                      ? 'उदा. प्राकृतिक मैट फ़िनिश, शुद्ध रेशम, हस्त-पॉलिश...'
                      : 'e.g. Matte natural clay, handspun silk, antique polish...'
                  }
                  className="w-full p-2.5 text-xs bg-white border border-[#E6D5C3] rounded-xl focus:ring-2 focus:ring-[#8B5E34] text-[#3E2723]"
                />
              </div>

              <div className="space-y-2">
                <label className="text-xs font-bold text-[#3E2723] flex items-center gap-1.5">
                  <Type className="w-3.5 h-3.5 text-[#8B5E34]" />
                  {language === 'hi' ? 'नाम / मोनोग्राम / विशेष पाठ' : 'Custom Engraving / Name / Monogram'}
                </label>
                <p className="text-[10px] text-[#8C7355]">
                  {language === 'hi'
                    ? 'नाम के अक्षर, तिथि या बॉर्डर संदेश लिखें (वैकल्पिक)'
                    : 'Add initials, family name, blessing, or date (optional)'}
                </p>
                <input
                  type="text"
                  value={personalizationText}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => setPersonalizationText(e.target.value)}
                  placeholder={
                    language === 'hi'
                      ? 'उदा. "शुभ विवाह · आरव & मीरा", या बॉर्डर पर नाम'
                      : 'e.g. "A & M · Est. 2026" or woven border initials'
                  }
                  className="w-full p-2.5 text-xs bg-white border border-[#E6D5C3] rounded-xl focus:ring-2 focus:ring-[#8B5E34] text-[#3E2723]"
                />
              </div>
            </div>

            {/* Field 5C: Occasion & Target Timeline */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-[#3E2723] flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-[#8B5E34]" />
                {language === 'hi' ? 'अवसर व डिलीवरी समय-सीमा' : 'Occasion & Preferred Crafting Timeline'}
              </label>
              <div className="flex flex-wrap gap-1.5">
                {quickOccasions.map((qo) => (
                  <button
                    key={qo}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setOccasionTimeline(qo);
                    }}
                    className={`px-2.5 py-1 text-[11px] rounded-lg border transition-all ${
                      occasionTimeline === qo
                        ? 'bg-[#8B5E34] text-white border-[#8B5E34]'
                        : 'bg-white text-[#6D5843] border-[#E6D5C3] hover:bg-[#FAF9F7]'
                    }`}
                  >
                    {qo}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={occasionTimeline}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => setOccasionTimeline(e.target.value)}
                placeholder={
                  language === 'hi'
                    ? 'उदा. दिवाली उपहार हेतु 15 दिनों के भीतर'
                    : 'e.g. Wedding gift needed within 14 days, festive packaging...'
                }
                className="w-full p-2.5 text-xs bg-white border border-[#E6D5C3] rounded-xl focus:ring-2 focus:ring-[#8B5E34] text-[#3E2723]"
              />
            </div>

            {/* Field 6: Reference Image Upload */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-[#3E2723] flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-[#8B5E34]" />
                {t.customReferenceImageLabel}
              </label>

              {imagePreview ? (
                <div className="p-3 bg-[#FAF9F7] border border-[#E6D5C3] rounded-2xl flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <img
                      src={imagePreview}
                      alt="Custom reference"
                      className="w-16 h-16 rounded-xl object-cover border border-[#E6D5C3]"
                    />
                    <div>
                      <p className="text-xs font-semibold text-[#3E2723]">
                        {imageFile
                          ? imageFile.name
                          : language === 'hi'
                          ? 'संदर्भ छवि संलग्न है'
                          : 'Reference image attached'}
                      </p>
                      <p className="text-[11px] text-[#8C7355]">
                        {imageFile
                          ? `${(imageFile.size / 1024).toFixed(1)} KB`
                          : language === 'hi'
                          ? 'अपलोड के लिए तैयार'
                          : 'Ready to upload'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRemoveImage();
                    }}
                    className="p-2 text-[#8C7355] hover:text-red-600 hover:bg-red-50 rounded-xl transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <label
                  onClick={(e) => e.stopPropagation()}
                  className="flex flex-col items-center justify-center p-4 border-2 border-dashed border-[#E6D5C3] hover:border-[#8B5E34] bg-[#FAF9F7] hover:bg-[#F5F1EE] rounded-2xl cursor-pointer transition-all text-center"
                >
                  <UploadCloud className="w-6 h-6 text-[#8B5E34] mb-1" />
                  <span className="text-xs font-semibold text-[#3E2723]">
                    {language === 'hi' ? 'संदर्भ फोटो या डिज़ाइन स्केच अपलोड करें' : 'Upload photo or motif reference'}
                  </span>
                  <span className="text-[10px] text-[#8C7355] mt-0.5">
                    {language === 'hi' ? '5MB तक PNG, JPG' : 'PNG, JPG up to 5MB'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleImageChange}
                    className="hidden"
                  />
                </label>
              )}
            </div>

            {/* Field 7: Special Instructions */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[#3E2723] flex items-center gap-1.5">
                <MessageSquare className="w-3.5 h-3.5 text-[#8B5E34]" />
                {t.customMessageLabel}
              </label>
              <textarea
                value={message}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => setMessage(e.target.value)}
                rows={3}
                placeholder={t.customMessagePlaceholder}
                className="w-full p-2.5 text-xs bg-white border border-[#E6D5C3] rounded-xl focus:ring-2 focus:ring-[#8B5E34] text-[#3E2723] leading-relaxed resize-y"
              />
            </div>

            {/* Field 8: Contact Details */}
            <div className="p-4 bg-[#FAF9F7] border border-[#E6D5C3] rounded-2xl space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-[#3E2723]">
                  {language === 'hi' ? 'आपकी संपर्क जानकारी' : 'Your Contact Details'}
                </h4>
                {isAuthenticatedCustomer && (
                  <span className="text-[10px] font-semibold text-green-700 bg-green-50 px-2 py-0.5 rounded-full border border-green-200">
                    ✓ {language === 'hi' ? 'सत्यापित ग्राहक' : 'Verified Customer'}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-[#6D5843] flex items-center gap-1">
                    <User className="w-3 h-3 text-[#8B5E34]" /> {t.customContactName} *
                  </label>
                  <input
                    type="text"
                    required
                    value={customerName}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder={language === 'hi' ? 'उदा. राधिका शर्मा' : 'e.g. Radhika Sharma'}
                    className="w-full p-2 bg-white border border-[#E6D5C3] rounded-lg text-xs text-[#3E2723]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-[#6D5843] flex items-center gap-1">
                    <Phone className="w-3 h-3 text-[#8B5E34]" /> {t.customContactPhone} *
                  </label>
                  <input
                    type="tel"
                    required
                    value={customerPhone}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="w-full p-2 bg-white border border-[#E6D5C3] rounded-lg text-xs text-[#3E2723]"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[#6D5843] flex items-center gap-1">
                  <Mail className="w-3 h-3 text-[#8B5E34]" /> {t.customContactEmail}
                </label>
                <input
                  type="email"
                  value={customerEmail}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full p-2 bg-white border border-[#E6D5C3] rounded-lg text-xs text-[#3E2723]"
                />
              </div>
            </div>

            {/* Modal Footer Actions */}
            <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#E6D5C3]">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onClose();
                }}
                disabled={isSubmitting}
                className="px-4 py-2 text-xs font-semibold text-[#8C7355] hover:text-[#3E2723] hover:bg-black/5 rounded-xl transition-colors disabled:opacity-50"
              >
                {language === 'hi' ? 'रद्द करें' : 'Cancel'}
              </button>
              <button
                type="submit"
                onClick={(e) => e.stopPropagation()}
                disabled={isSubmitting || !isAuthenticatedCustomer}
                className="flex items-center gap-2 px-5 py-2.5 text-xs font-bold text-white bg-[#8B5E34] hover:bg-[#734B26] disabled:bg-[#8B5E34]/50 rounded-xl shadow-xs transition-colors cursor-pointer disabled:cursor-not-allowed"
              >
                {isSubmitting || isUploading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{language === 'hi' ? 'अनुरोध भेजा जा रहा है...' : 'Sending Request...'}</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>{t.submitCustomizationBtn}</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
