import React, { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { Product, ProductCategory, ArtisanProfile } from '../types';
import { generateProductCode } from '../lib/ids';
import { PhotoEnhancerStudio } from './PhotoEnhancerStudio';
import { VoiceRecorderModal } from './VoiceRecorderModal';
import {
  Upload,
  Mic,
  Sparkles,
  Check,
  RefreshCw,
  IndianRupee,
  ArrowRight,
  Sliders,
  AlertCircle,
  HelpCircle,
  Zap,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { translateCategory } from '../data/translations';

interface AddProductWizardProps {
  artisanProfile: ArtisanProfile;
  initialProductToEdit?: Product | null;
  existingProductCodes?: string[];
  onProductPublished: (product: Product) => void;
  onCancel: () => void;
  onSwitchTo30Seconds?: () => void;
}

const CATEGORIES: ProductCategory[] = [
  'Textiles & Weaving',
  'Pottery & Ceramics',
  'Jewelry',
  'Woodwork',
  'Metalwork',
  'Home Decor',
  'Paintings & Art',
];

export const AddProductWizard: React.FC<AddProductWizardProps> = ({
  artisanProfile,
  initialProductToEdit,
  existingProductCodes = [],
  onProductPublished,
  onCancel,
  onSwitchTo30Seconds,
}) => {
  const { language } = useLanguage();
  const isHi = language === 'hi';

  // Read existing draft from sessionStorage to survive page refresh safely
  const getInitialDraft = () => {
    if (initialProductToEdit) return null;
    try {
      const saved = sessionStorage.getItem('kalakriti_wizard_draft');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  };

  const draft = getInitialDraft();

  const [step, setStep] = useState<number>(draft?.step || 1);
  const [maxVisitedStep, setMaxVisitedStep] = useState<number>(draft?.maxVisitedStep || 1);
  const [originalPhoto, setOriginalPhoto] = useState<string>(
    initialProductToEdit?.imageOriginal || initialProductToEdit?.imageEnhanced || draft?.originalPhoto || ''
  );
  const [enhancedPhoto, setEnhancedPhoto] = useState<string | null>(
    initialProductToEdit?.imageEnhanced || draft?.enhancedPhoto || null
  );
  const [enhanceMode, setEnhanceMode] = useState<'removebg' | 'studio' | 'none'>(
    initialProductToEdit?.enhanceMode || draft?.enhanceMode || 'studio'
  );

  const [voiceText, setVoiceText] = useState(
    initialProductToEdit?.descriptionEnglish || draft?.voiceText || ''
  );
  const [isVoiceModalOpen, setIsVoiceModalOpen] = useState(false);
  const [isGeneratingListing, setIsGeneratingListing] = useState(false);
  const [step3Error, setStep3Error] = useState<string>('');
  const [publishError, setPublishError] = useState<string>('');

  // Form Fields
  const [name, setName] = useState(initialProductToEdit?.name || draft?.name || '');
  const [category, setCategory] = useState<ProductCategory>(
    initialProductToEdit?.category || draft?.category || 'Textiles & Weaving'
  );
  const [materials, setMaterials] = useState(initialProductToEdit?.materials || draft?.materials || '');
  const [color, setColor] = useState(initialProductToEdit?.color || draft?.color || '');
  const [craftTechnique, setCraftTechnique] = useState(
    initialProductToEdit?.craftTechnique || draft?.craftTechnique || ''
  );
  const [descriptionEnglish, setDescriptionEnglish] = useState(
    initialProductToEdit?.descriptionEnglish || draft?.descriptionEnglish || ''
  );
  const [descriptionHindi, setDescriptionHindi] = useState(
    initialProductToEdit?.descriptionHindi || draft?.descriptionHindi || ''
  );
  const [tags, setTags] = useState<string[]>(
    initialProductToEdit?.tags || draft?.tags || ['handmade', 'artisan-crafted']
  );
  const [tagInput, setTagInput] = useState('');
  const [quantity, setQuantity] = useState<number>(
    initialProductToEdit?.quantity ?? draft?.quantity ?? 5
  );
  const [madeToOrder, setMadeToOrder] = useState<boolean>(
    Boolean(initialProductToEdit?.madeToOrder ?? draft?.madeToOrder ?? false)
  );
  const [estimatedPrepHours, setEstimatedPrepHours] = useState<number>(
    initialProductToEdit?.estimatedPrepHours ?? draft?.estimatedPrepHours ?? 24
  );

  // Pricing Fields
  const [price, setPrice] = useState<number>(initialProductToEdit?.price || draft?.price || 1450);
  const [suggestedPrice, setSuggestedPrice] = useState<number>(
    initialProductToEdit?.suggestedPrice || draft?.suggestedPrice || 1450
  );
  const [minPrice, setMinPrice] = useState<number>(
    initialProductToEdit?.minPrice || draft?.minPrice || 1100
  );
  const [maxPrice, setMaxPrice] = useState<number>(
    initialProductToEdit?.maxPrice || draft?.maxPrice || 1850
  );
  const [pricingReasoning, setPricingReasoning] = useState<string>(
    draft?.pricingReasoning || ''
  );
  const [isCalculatingPrice, setIsCalculatingPrice] = useState(false);

  // Update max visited step
  useEffect(() => {
    if (step > maxVisitedStep) {
      setMaxVisitedStep(step);
    }
  }, [step, maxVisitedStep]);

  // Persist draft to sessionStorage
  useEffect(() => {
    try {
      sessionStorage.setItem(
        'kalakriti_wizard_draft',
        JSON.stringify({
          step,
          maxVisitedStep,
          originalPhoto,
          enhancedPhoto,
          enhanceMode,
          voiceText,
          name,
          category,
          materials,
          color,
          craftTechnique,
          descriptionEnglish,
          descriptionHindi,
          tags,
          quantity,
          price,
          suggestedPrice,
          minPrice,
          maxPrice,
          pricingReasoning,
        })
      );
    } catch {
      // Ignore sessionStorage issues
    }
  }, [
    step,
    maxVisitedStep,
    originalPhoto,
    enhancedPhoto,
    enhanceMode,
    voiceText,
    name,
    category,
    materials,
    color,
    craftTechnique,
    descriptionEnglish,
    descriptionHindi,
    tags,
    quantity,
    price,
    suggestedPrice,
    minPrice,
    maxPrice,
    pricingReasoning,
  ]);

  // Handle Photo File Upload
  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      setOriginalPhoto(dataUrl);
      setEnhancedPhoto(dataUrl);
      setStep(2); // Move to Studio Enhancer
    };
    reader.readAsDataURL(file);
  };

  // AI Generate Listing API Call
  const handleGenerateListing = async () => {
    if (!voiceText.trim()) {
      setStep3Error(
        isHi
          ? 'कृपया पहले अपने शिल्प का विवरण लिखें या बोलें, या "AI छोड़ें और मैन्युअल रूप से दर्ज करें" चुनें।'
          : 'Please enter or speak a description of your craft first, or click "Skip AI & Enter Manually".'
      );
      return;
    }
    setStep3Error('');
    setIsGeneratingListing(true);

    try {
      const res = await fetch('/api/gemini/generate-listing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          description: voiceText,
          categoryHint: category,
          language,
        }),
      });

      if (!res.ok) {
        throw new Error(isHi ? 'AI सेवा अस्थायी रूप से अनुपलब्ध थी।' : 'AI service was temporarily unavailable.');
      }

      const data = await res.json();
      if (data.name) setName(data.name);
      if (data.category && CATEGORIES.includes(data.category)) setCategory(data.category);
      if (data.materials) setMaterials(data.materials);
      if (data.color) setColor(data.color);
      if (data.craftTechnique) setCraftTechnique(data.craftTechnique);
      if (data.descriptionEnglish) setDescriptionEnglish(data.descriptionEnglish);
      if (data.descriptionHindi) setDescriptionHindi(data.descriptionHindi);
      if (data.tags && Array.isArray(data.tags)) setTags(data.tags);

      setStep(4); // Move to Review
    } catch (err: any) {
      console.error('Error generating listing:', err);
      setStep3Error(
        err.message ||
          (isHi
            ? 'AI लिस्टिंग जनरेटर से जुड़ने में असमर्थ। आप पुनः प्रयास कर सकते हैं या मैन्युअल रूप से विवरण दर्ज कर सकते हैं।'
            : 'Unable to connect to AI listing generator. You can retry or proceed directly to enter details manually.')
      );
      // Populate basic values so progress is preserved
      if (!name) setName(voiceText.slice(0, 45));
      if (!descriptionEnglish) setDescriptionEnglish(voiceText);
    } finally {
      setIsGeneratingListing(false);
    }
  };

  // AI Fair Price Suggestion API Call
  const handleFetchPriceSuggestion = async () => {
    setIsCalculatingPrice(true);
    try {
      const res = await fetch('/api/gemini/suggest-price', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category,
          materials,
          craftTechnique,
          name,
          language,
        }),
      });

      const data = await res.json();
      if (data.suggestedPrice) {
        setSuggestedPrice(data.suggestedPrice);
        setPrice(data.suggestedPrice);
      }
      if (data.minPrice) setMinPrice(data.minPrice);
      if (data.maxPrice) setMaxPrice(data.maxPrice);
      if (data.reasoning) setPricingReasoning(data.reasoning);
    } catch (err) {
      console.error('Error fetching price suggestion:', err);
      // Fallback sensible defaults
      setSuggestedPrice(1450);
      setMinPrice(1100);
      setMaxPrice(1850);
      setPricingReasoning(
        isHi
          ? 'हस्तनिर्मित प्रामाणिक गुणवत्ता के लिए उचित कारीगर मूल्य।'
          : 'Fair trade artisan price benchmarked for handmade authentic quality.'
      );
    } finally {
      setIsCalculatingPrice(false);
    }
  };

  // Tag helper
  const handleAddTag = () => {
    if (tagInput.trim() && !tags.includes(tagInput.trim().toLowerCase())) {
      setTags([...tags, tagInput.trim().toLowerCase()]);
      setTagInput('');
    }
  };

  const handleRemoveTag = (tagToRemove: string) => {
    setTags(tags.filter((t) => t !== tagToRemove));
  };

  // Publish Product Handler
  const handlePublish = async () => {
    setPublishError('');
    try {
      let categoryId = 'cat-default';
      try {
        const { data: categoryData } = await supabase
          .from('categories')
          .select('id')
          .eq('name', category)
          .maybeSingle();

        if (categoryData?.id) {
          categoryId = categoryData.id;
        }
      } catch (catErr) {
        console.warn('Could not query category from database, using fallback:', catErr);
      }

      // Preserve existing ID and immutable productCode when editing
      const isEdit = Boolean(initialProductToEdit?.id);
      let savedProductId =
        initialProductToEdit?.id || `prod_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
      const permanentProductCode =
        initialProductToEdit?.productCode || generateProductCode(existingProductCodes);

      try {
        if (!isEdit) {
          const { data: savedProduct, error: productError } = await supabase
            .from('products')
            .insert({
              id: savedProductId,
              product_code: permanentProductCode,
              artisan_id: artisanProfile.id,
              category_id: categoryId,
              name: name || 'Handcrafted Heritage Item',
              description: descriptionEnglish || 'Exquisitely handcrafted by master artisan.',
              hindi_description:
                descriptionHindi ||
                'मास्टर कारीगर द्वारा पारंपरिक विरासत तकनीकों से निर्मित हस्तशिल्प।',
              price: price,
              quantity: quantity,
              material: materials || 'Authentic natural materials',
              technique: craftTechnique || 'Traditional Indian Handcraft',
              color: color || 'Natural earth tones',
              craft_type: category,
              image_url: enhancedPhoto || originalPhoto || null,
              status: 'published',
              ai_generated: true,
            })
            .select()
            .single();

          if (!productError && savedProduct?.id) {
            savedProductId = savedProduct.id;
          }
        } else {
          await supabase
            .from('products')
            .update({
              name: name || 'Handcrafted Heritage Item',
              description: descriptionEnglish,
              hindi_description: descriptionHindi,
              price: price,
              quantity: quantity,
              material: materials,
              technique: craftTechnique,
              color: color,
              image_url: enhancedPhoto || originalPhoto || null,
            })
            .eq('id', savedProductId);
        }
      } catch (saveErr) {
        console.warn('Database offline or unreachable, continuing with local persistence:', saveErr);
      }

      const newProduct: Product = {
        id: savedProductId,
        productCode: permanentProductCode,
        name: name || 'Handcrafted Heritage Item',
        category,
        materials: materials || 'Authentic natural materials',
        color: color || 'Natural earth tones',
        craftTechnique: craftTechnique || 'Traditional Indian Handcraft',
        descriptionEnglish: descriptionEnglish || 'Exquisitely handcrafted by master artisan.',
        descriptionHindi: descriptionHindi || 'पारंपरिक विरासत तकनीकों से निर्मित हस्तशिल्प।',
        tags: Array.isArray(tags) ? tags : [],
        price: Number(price) || 500,
        oldPrice: Math.round((Number(price) || 500) * 1.25),
        suggestedPrice: Number(suggestedPrice) || Number(price) || 500,
        minPrice: Number(minPrice) || 300,
        maxPrice: Number(maxPrice) || 1200,
        quantity: Math.max(0, Number(quantity) || 0),
        reservedQuantity: initialProductToEdit?.reservedQuantity || 0,
        madeToOrder,
        estimatedPrepHours: Math.max(4, Number(estimatedPrepHours) || 24),
        allowAutoAccept: initialProductToEdit?.allowAutoAccept !== false,
        status: 'published',
        emoji: initialProductToEdit?.emoji || '🪷',
        views: initialProductToEdit?.views || 0,
        sold: initialProductToEdit?.sold || 0,
        imageOriginal: originalPhoto,
        imageEnhanced:
          enhancedPhoto ||
          originalPhoto ||
          'https://images.unsplash.com/photo-1606744824163-985d376605aa?auto=format&fit=crop&q=80&w=800',
        enhanceMode,
        artisanId: artisanProfile?.id || 'artisan_default',
        artisanName: artisanProfile?.name || 'Master Artisan',
        artisanLocation: artisanProfile?.location || 'India',
        createdAt: initialProductToEdit?.createdAt || Date.now(),
        images: [
          enhancedPhoto ||
            originalPhoto ||
            'https://images.unsplash.com/photo-1606744824163-985d376605aa?auto=format&fit=crop&q=80&w=800',
        ],
      };

      sessionStorage.removeItem('kalakriti_wizard_draft');
      onProductPublished(newProduct);
    } catch (error: any) {
      console.error('ERROR SAVING PRODUCT:', error);
      setPublishError(
        isHi
          ? `उत्पाद प्रकाशित करने में असमर्थ: ${error?.message || 'अज्ञात त्रुटि'}`
          : `Unable to publish product: ${error?.message || 'Unknown error'}`
      );
    }
  };

  const handleSafeCancel = () => {
    sessionStorage.removeItem('kalakriti_wizard_draft');
    onCancel();
  };

  const defaultReasoning = isHi
    ? 'हस्तनिर्मित गुणवत्ता के लिए उचित कारीगर मूल्य निर्धारित।'
    : 'Fair artisan price benchmarked for handcrafted quality.';

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Wizard Header & Stepper */}
      <div className="p-6 bg-white border border-[#E6D5C3] rounded-3xl shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <span className="text-xs uppercase tracking-wider font-bold text-[#8B5E34] block">
              {isHi ? 'कलाकृति कारीगर स्टूडियो' : 'KalaKriti Artisan Studio'}
            </span>
            <h2 className="text-xl sm:text-2xl font-bold font-serif text-[#3E2723]">
              {initialProductToEdit
                ? isHi
                  ? 'उत्पाद लिस्टिंग संपादित करें'
                  : 'Edit Product Listing'
                : isHi
                ? 'बाज़ार में नया शिल्प जोड़ें'
                : 'Add New Craft to Marketplace'}
            </h2>
            {initialProductToEdit?.productCode && (
              <span className="inline-block mt-1 text-[11px] font-mono font-bold bg-[#FAF9F7] border border-[#E6D5C3] text-[#8B5E34] px-2.5 py-0.5 rounded-lg">
                {isHi ? 'स्थायी आईडी:' : 'Permanent ID:'} {initialProductToEdit.productCode}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={handleSafeCancel}
            className="text-xs font-semibold text-[#8C7355] hover:text-[#3E2723] px-3 py-1.5 rounded-lg hover:bg-[#FAF9F7] transition-colors cursor-pointer"
          >
            {isHi ? 'डैशबोर्ड पर जाएँ' : 'Exit to Dashboard'}
          </button>
        </div>

        {/* Dynamic Progress Stepper Bar with safe navigation clicks */}
        <div className="grid grid-cols-5 gap-2 pt-2">
          {[
            { num: 1, label: isHi ? '1. फ़ोटो' : '1. Photo' },
            { num: 2, label: isHi ? '2. स्टूडियो' : '2. Studio' },
            { num: 3, label: isHi ? '3. पाठ/आवाज़ पहचान' : '3. Text Identification' },
            { num: 4, label: isHi ? '4. लिस्टिंग विवरण' : '4. Listing Details' },
            { num: 5, label: isHi ? '5. उचित मूल्य' : '5. Fair Price' },
          ].map((s) => {
            const isClickable = s.num <= Math.max(step, maxVisitedStep);
            return (
              <button
                key={s.num}
                type="button"
                disabled={!isClickable}
                onClick={() => {
                  if (isClickable) setStep(s.num);
                }}
                className={`space-y-1 text-left w-full transition-all focus:outline-none ${
                  isClickable ? 'cursor-pointer hover:opacity-80' : 'cursor-not-allowed opacity-50'
                }`}
              >
                <div
                  className={`h-1.5 rounded-full transition-all ${
                    step >= s.num ? 'bg-[#8B5E34]' : 'bg-[#E6D5C3]'
                  }`}
                />
                <span
                  className={`text-[10px] font-bold block truncate ${
                    step === s.num ? 'text-[#8B5E34]' : 'text-[#8C7355]'
                  }`}
                >
                  {s.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* STEP 1: Upload / Take Real Photo */}
      {step === 1 && (
        <div className="p-8 bg-white border border-[#E6D5C3] rounded-3xl shadow-xs space-y-6 text-center">
          {/* Optional Prominent "Product Ready in 30 Seconds" Fast Mode Switcher */}
          {onSwitchTo30Seconds && (
            <div className="p-4 bg-gradient-to-r from-[#244238] via-[#1D362E] to-[#142620] text-white rounded-2xl flex flex-wrap items-center justify-between gap-3 text-left shadow-xs">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#D8962B] text-[#244238] flex items-center justify-center font-bold shrink-0">
                  <Zap className="w-5 h-5 fill-current" />
                </div>
                <div>
                  <span className="text-xs font-bold text-white block">
                    {isHi ? '✨ 30-सेकंड में AI लिस्टिंग चाहते हैं?' : '✨ Want 30-Second AI Creation?'}
                  </span>
                  <span className="text-[11px] text-[#C2D8D0] block">
                    {isHi
                      ? 'बस 1 फ़ोटो, नाम और सामग्री दर्ज करें — बाकी काम AI 30 सेकंड में कर देगा!'
                      : 'Upload 1 photo, name, and materials — AI does the rest in 30s!'}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={onSwitchTo30Seconds}
                className="px-4 py-2 bg-[#D8962B] hover:bg-[#C28524] text-[#244238] text-xs font-bold rounded-xl shadow-xs transition-all hover:scale-105 active:scale-95 flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <span>{isHi ? '30s तेज़ मोड पर जाएँ' : 'Switch to 30s Fast Mode'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div>
            <h3 className="text-lg font-bold font-serif text-[#3E2723]">
              {isHi ? 'चरण 1: अपने शिल्प की असली फ़ोटो अपलोड करें' : 'Step 1: Upload a Real Craft Photo'}
            </h3>
            <p className="text-xs text-[#8C7355] max-w-md mx-auto mt-1">
              {isHi
                ? 'प्राकृतिक रोशनी में अपने शिल्प की स्पष्ट तस्वीर लें। अगले चरण में, हमारा AI फ़ोटो स्टूडियो असली शिल्प बदले बिना रोशनी निखारेगा।'
                : 'Take a clear picture of your craft under natural light. In the next step, our AI Photo Studio will enhance the lighting without altering your real craft.'}
            </p>
          </div>

          {originalPhoto ? (
            <div className="space-y-4 max-w-sm mx-auto">
              <div className="aspect-square rounded-2xl overflow-hidden bg-white border border-[#E6D5C3] p-2 shadow-inner">
                <img src={originalPhoto} alt={isHi ? 'उत्पाद पूर्वावलोकन' : 'Product Preview'} className="w-full h-full object-contain" />
              </div>
              <div className="flex gap-2 justify-center">
                <label className="px-4 py-2 text-xs font-bold text-[#3E2723] bg-[#FAF9F7] border border-[#E6D5C3] hover:bg-[#F5F1EE] rounded-xl cursor-pointer">
                  {isHi ? 'फ़ोटो बदलें' : 'Change Photo'}
                  <input type="file" accept="image/*" className="hidden" onChange={handlePhotoUpload} />
                </label>
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="px-6 py-2 text-xs font-bold text-white bg-[#8B5E34] hover:bg-[#734B26] rounded-xl shadow-xs flex items-center gap-1.5 cursor-pointer"
                >
                  {isHi ? 'स्टूडियो में निखारें' : 'Enhance in Studio'} <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          ) : (
            <div className="p-8 border-2 border-dashed border-[#8B5E34]/40 rounded-2xl bg-[#FAF9F7] space-y-4 max-w-md mx-auto">
              <label className="inline-flex flex-col items-center justify-center p-6 bg-white border border-[#E6D5C3] rounded-2xl shadow-xs hover:border-[#8B5E34] cursor-pointer transition-all">
                <Upload className="w-8 h-8 text-[#8B5E34] mb-2" />
                <span className="text-sm font-bold text-[#3E2723]">{isHi ? 'फ़ोटो अपलोड / कैप्चर करें' : 'Upload / Take Photo'}</span>
                <span className="text-[11px] text-[#8C7355] mt-0.5">
                  {isHi ? 'कैमरा या गैलरी से JPG, PNG, WEBP समर्थित' : 'Supports JPG, PNG, WEBP from camera or gallery'}
                </span>
                <input type="file" accept="image/*" capture="environment" className="hidden" onChange={handlePhotoUpload} />
              </label>
            </div>
          )}

          <div className="flex justify-start pt-4 border-t border-[#E6D5C3]">
            <button
              type="button"
              onClick={handleSafeCancel}
              className="text-xs font-semibold text-[#8C7355] hover:text-[#3E2723] cursor-pointer"
            >
              {isHi ? 'रद्द करें और डैशबोर्ड पर लौटें' : 'Cancel to Dashboard'}
            </button>
          </div>
        </div>
      )}

      {/* STEP 2: Photo Studio & Remove.bg Enhancement */}
      {step === 2 && (
        <div className="p-6 bg-white border border-[#E6D5C3] rounded-3xl shadow-xs space-y-6">
          <PhotoEnhancerStudio
            originalImage={originalPhoto}
            enhancedImage={enhancedPhoto}
            onApplyEnhanced={(enhancedUrl, mode) => {
              setEnhancedPhoto(enhancedUrl);
              setEnhanceMode(mode);
              setStep(3); // Move to Text Identification
            }}
            onCancel={() => setStep(1)}
          />
        </div>
      )}

      {/* STEP 3: Text Identification & Spoken Description */}
      {step === 3 && (
        <div className="p-6 bg-white border border-[#E6D5C3] rounded-3xl shadow-xs space-y-6">
          <div className="flex items-center justify-between pb-3 border-b border-[#E6D5C3]">
            <div>
              <h3 className="text-lg font-bold font-serif text-[#3E2723] flex items-center gap-2">
                <Mic className="w-5 h-5 text-[#8B5E34]" /> {isHi ? 'पाठ पहचान और वॉइस इनपुट' : 'Text Identification & Voice Input'}
              </h3>
              <p className="text-xs text-[#8C7355]">
                {isHi
                  ? 'हिंदी, गुजराती, अंग्रेज़ी या किसी भी भारतीय भाषा में बोलें या लिखें। हमारा AI आपकी आवाज़ को सीधे टेक्स्ट और लिस्टिंग में बदलता है।'
                  : 'Speak or type naturally in Hindi, Gujarati, English, or any Indian language. Our AI converts your voice directly into text and structures your listing.'}
              </p>
            </div>
            <button
              type="button"
              onClick={handleSafeCancel}
              className="text-xs font-semibold text-[#8C7355] hover:text-[#3E2723] px-2.5 py-1 rounded-md hover:bg-[#FAF9F7]"
            >
              {isHi ? 'बाहर निकलें' : 'Exit'}
            </button>
          </div>

          {/* Inline Error & Retry Banner if AI encountered an error */}
          {step3Error && (
            <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl space-y-3">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                <div className="text-xs text-amber-900">
                  <span className="font-bold block">{isHi ? 'AI प्रोसेसिंग सूचना' : 'AI Processing Notice'}</span>
                  <span>{step3Error}</span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1 pl-7">
                <button
                  type="button"
                  onClick={handleGenerateListing}
                  className="px-3 py-1.5 bg-[#8B5E34] text-white text-xs font-bold rounded-lg shadow-xs hover:bg-[#734B26] transition-colors cursor-pointer"
                >
                  {isHi ? '🔄 AI पहचान पुनः आज़माएँ' : '🔄 Retry AI Identification'}
                </button>
                <button
                  type="button"
                  onClick={() => setStep(4)}
                  className="px-3 py-1.5 bg-white border border-amber-300 text-amber-900 text-xs font-bold rounded-lg hover:bg-amber-100 transition-colors cursor-pointer"
                >
                  {isHi ? 'चरण 4 पर मैन्युअल रूप से जाएँ →' : 'Continue to Step 4 Manually →'}
                </button>
              </div>
            </div>
          )}

          {/* Voice-to-Text Action Card */}
          <div className="p-6 bg-[#FAF9F7] rounded-2xl border border-[#E6D5C3] text-center space-y-3">
            <button
              type="button"
              onClick={() => setIsVoiceModalOpen(true)}
              className="inline-flex items-center gap-2 px-6 py-3.5 bg-[#8B5E34] hover:bg-[#734B26] text-white font-bold text-sm rounded-2xl shadow-md transition-all hover:scale-105 cursor-pointer"
            >
              <Mic className="w-5 h-5" /> {isHi ? '🎙️ वॉइस-टू-टेक्स्ट रिकॉर्डर खोलें' : '🎙️ Open Voice-to-Text Recorder'}
            </button>
            <p className="text-xs text-[#6D5843]">
              {isHi
                ? 'रियल-टाइम ट्रांसक्रिप्शन के साथ हिंदी, अंग्रेज़ी, गुजराती, मराठी, बंगाली, तमिल, तेलुगु समर्थित।'
                : 'Supports Hindi, English, Gujarati, Marathi, Bengali, Tamil, Telugu with real-time transcription.'}
            </p>
          </div>

          {/* Spoken / Typed Transcript Textarea */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-[#8B5E34] uppercase tracking-wider block">
                {isHi ? 'शिल्प विवरण और ट्रांसक्रिप्ट' : 'Craft Description & Transcript'}
              </label>
              <span className="text-[11px] text-[#8C7355]">
                {voiceText.length} {isHi ? 'अक्षर' : 'characters'}
              </span>
            </div>
            <textarea
              value={voiceText}
              onChange={(e) => {
                setVoiceText(e.target.value);
                if (step3Error) setStep3Error('');
              }}
              placeholder={
                isHi
                  ? 'उदा. यह जैविक नील और मजीठ रंगों से बना हाथ से बुना काला कॉटन दुपट्टा है। पारंपरिक पिट लूम और मिरर कढ़ाई में 14 घंटे लगे...'
                  : 'e.g. This is a handwoven Kala cotton dupatta made with organic indigo and madder dyes. It took 14 hours on a traditional pit loom with mirror embroidery...'
              }
              rows={4}
              className="w-full p-3.5 text-xs bg-white border border-[#E6D5C3] rounded-xl focus:ring-2 focus:ring-[#8B5E34] text-[#3E2723]"
            />
          </div>

          {/* Informational Guidance Notice (Never silently trapping the user) */}
          {!voiceText.trim() && !step3Error && (
            <div className="p-3 bg-[#FAF9F7] border border-[#E6D5C3] rounded-xl text-xs text-[#8C7355] flex items-center gap-2">
              <HelpCircle className="w-4 h-4 text-[#8B5E34] shrink-0" />
              <span>
                {isHi
                  ? '💡 AI द्वारा शीर्षक और टैग तैयार करने के लिए ऊपर शिल्प का विवरण बोलें या लिखें, या मैन्युअल रूप से विवरण दर्ज करने के लिए "AI छोड़ें और मैन्युअल दर्ज करें" पर क्लिक करें।'
                  : '💡 Speak or type a craft description above to let AI structure your title and tags, or click "Skip AI & Enter Manually" to enter details manually.'}
              </span>
            </div>
          )}

          {/* Loading State Banner during AI generation with Cancel option */}
          {isGeneratingListing && (
            <div className="p-4 bg-blue-50 border border-blue-200 rounded-2xl flex items-center justify-between gap-3 text-xs text-blue-900">
              <div className="flex items-center gap-2">
                <RefreshCw className="w-4 h-4 animate-spin text-blue-700" />
                <span>
                  {isHi
                    ? 'AI आपके शिल्प विवरण का विश्लेषण कर सामग्री पहचान रहा है और द्विभाषी विवरण बना रहा है...'
                    : 'AI is analyzing your craft description, identifying materials, and generating bilingual copy...'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsGeneratingListing(false)}
                className="px-2.5 py-1 bg-white border border-blue-300 text-blue-800 rounded-lg font-bold hover:bg-blue-100"
              >
                {isHi ? 'रद्द करें' : 'Cancel'}
              </button>
            </div>
          )}

          {/* Step 3 Navigation Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#E6D5C3]">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="px-4 py-2 text-xs font-semibold text-[#8C7355] hover:text-[#3E2723] hover:bg-[#FAF9F7] rounded-xl transition-all cursor-pointer"
              >
                {isHi ? '← पिछला: फ़ोटो स्टूडियो' : '← Previous: Photo Studio'}
              </button>
              <button
                type="button"
                onClick={handleSafeCancel}
                className="px-3 py-2 text-xs font-semibold text-[#8C7355] hover:text-[#3E2723] transition-colors cursor-pointer"
              >
                {isHi ? 'बाहर निकलें' : 'Exit'}
              </button>
            </div>

            <div className="flex items-center gap-2">
              {/* Skip AI / Manual Entry is ALWAYS accessible so the artisan is never trapped */}
              <button
                type="button"
                onClick={() => {
                  if (voiceText.trim() && !descriptionEnglish) {
                    setDescriptionEnglish(voiceText);
                    if (!name) setName(voiceText.slice(0, 45));
                  }
                  setStep(4);
                }}
                className="px-4 py-2.5 text-xs font-bold text-[#8B5E34] bg-[#FAF9F7] hover:bg-[#F5F1EE] border border-[#E6D5C3] rounded-xl transition-colors cursor-pointer"
              >
                {isHi ? 'AI छोड़ें और मैन्युअल दर्ज करें →' : 'Skip AI & Enter Manually →'}
              </button>

              {/* AI Generation Button */}
              <button
                type="button"
                onClick={handleGenerateListing}
                disabled={isGeneratingListing}
                className="flex items-center gap-2 px-6 py-2.5 text-xs font-bold text-white bg-[#8B5E34] hover:bg-[#734B26] disabled:opacity-50 rounded-xl shadow-xs transition-all cursor-pointer"
              >
                {isGeneratingListing ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" /> {isHi ? 'AI लिस्टिंग तैयार कर रहा है...' : 'AI Organizing Listing...'}
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4 text-white" /> {isHi ? 'AI उत्पाद लिस्टिंग बनाएँ →' : 'Generate AI Product Listing →'}
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* STEP 4: Review & Refine AI Listing (English + Hindi) */}
      {step === 4 && (
        <div className="p-6 bg-white border border-[#E6D5C3] rounded-3xl shadow-xs space-y-6">
          <div className="flex items-center justify-between pb-3 border-b border-[#E6D5C3]">
            <div>
              <h3 className="text-lg font-bold font-serif text-[#3E2723] flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-[#8B5E34]" /> {isHi ? 'अपनी लिस्टिंग विवरण की समीक्षा करें' : 'Review Your Listing Details'}
              </h3>
              <p className="text-xs text-[#8C7355]">
                {isHi
                  ? 'शीर्षक, सामग्री, शिल्प तकनीक और द्विभाषी विवरण की समीक्षा या संपादन करें।'
                  : 'Review or edit title, materials, craft technique, and bilingual descriptions.'}
              </p>
            </div>
            <button
              type="button"
              onClick={handleSafeCancel}
              className="text-xs font-semibold text-[#8C7355] hover:text-[#3E2723] px-2.5 py-1 rounded-md hover:bg-[#FAF9F7]"
            >
              {isHi ? 'बाहर निकलें' : 'Exit'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="sm:col-span-2">
              <label className="font-bold text-[#8B5E34] block mb-1">{isHi ? 'उत्पाद शीर्षक *' : 'Product Title *'}</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={isHi ? 'उदा. सोज़नी कढ़ाई के साथ हाथ से बुनी पश्मीना शॉल' : 'e.g. Handwoven Pashmina Shawl with Sozni Needlework'}
                className="w-full p-2.5 bg-white border border-[#E6D5C3] rounded-xl font-bold text-[#3E2723]"
              />
            </div>

            <div>
              <label className="font-bold text-[#8B5E34] block mb-1">{isHi ? 'शिल्प श्रेणी *' : 'Craft Category *'}</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ProductCategory)}
                className="w-full p-2.5 bg-white border border-[#E6D5C3] rounded-xl text-[#3E2723]"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {translateCategory(cat, language)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="font-bold text-[#8B5E34] block mb-1">{isHi ? 'उपलब्ध स्टॉक / मात्रा' : 'Available Stock / Quantity'}</label>
              <input
                type="number"
                min="0"
                value={quantity}
                onChange={(e) => {
                  const parsed = parseInt(e.target.value, 10);
                  setQuantity(Number.isNaN(parsed) ? 0 : Math.max(0, parsed));
                }}
                className="w-full p-2.5 bg-white border border-[#E6D5C3] rounded-xl text-[#3E2723]"
              />
            </div>

            <div>
              <label className="font-bold text-[#8B5E34] block mb-1">{isHi ? 'पूर्ति मोड और तैयारी समय' : 'Fulfillment Mode & Prep Time'}</label>
              <div className="flex items-center gap-3 p-2 bg-[#FAF9F7] border border-[#E6D5C3] rounded-xl">
                <label className="flex items-center gap-1.5 text-xs font-semibold text-[#3E2723] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={madeToOrder}
                    onChange={(e) => setMadeToOrder(e.target.checked)}
                    className="accent-[#8B5E34] cursor-pointer"
                  />
                  <span>{isHi ? 'ऑर्डर पर निर्मित' : 'Made to Order'}</span>
                </label>
                <div className="flex items-center gap-1 ml-auto">
                  <span className="text-[11px] text-[#8C7355]">{isHi ? 'तैयारी (घंटे):' : 'Prep (hrs):'}</span>
                  <input
                    type="number"
                    min="4"
                    max="720"
                    value={estimatedPrepHours}
                    onChange={(e) => setEstimatedPrepHours(Math.max(4, parseInt(e.target.value, 10) || 24))}
                    className="w-16 p-1 bg-white border border-[#E6D5C3] rounded-lg text-xs text-[#3E2723]"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="font-bold text-[#8B5E34] block mb-1">{isHi ? 'प्रयुक्त सामग्री *' : 'Materials Used *'}</label>
              <input
                type="text"
                value={materials}
                onChange={(e) => setMaterials(e.target.value)}
                placeholder={isHi ? 'उदा. जैविक काला कॉटन, प्राकृतिक मजीठ और नील रंग' : 'e.g. Organic Kala cotton, natural madder and indigo dyes'}
                className="w-full p-2.5 bg-white border border-[#E6D5C3] rounded-xl text-[#3E2723]"
              />
            </div>

            <div>
              <label className="font-bold text-[#8B5E34] block mb-1">{isHi ? 'शिल्प तकनीक / पारंपरिक विरासत' : 'Craft Technique / Heritage Lineage'}</label>
              <input
                type="text"
                value={craftTechnique}
                onChange={(e) => setCraftTechnique(e.target.value)}
                placeholder={isHi ? 'उदा. पारंपरिक पिट लूम बुनाई' : 'e.g. Traditional Pit Loom Weaving'}
                className="w-full p-2.5 bg-white border border-[#E6D5C3] rounded-xl text-[#3E2723]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="font-bold text-[#8B5E34] block mb-1">{isHi ? 'अंग्रेज़ी ग्राहक विवरण *' : 'English Customer Description *'}</label>
              <textarea
                value={descriptionEnglish}
                onChange={(e) => setDescriptionEnglish(e.target.value)}
                rows={3}
                className="w-full p-2.5 bg-white border border-[#E6D5C3] rounded-xl text-[#3E2723]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="font-bold text-[#8B5E34] block mb-1">हिंदी विवरण (Hindi Description)</label>
              <textarea
                value={descriptionHindi}
                onChange={(e) => setDescriptionHindi(e.target.value)}
                rows={2}
                className="w-full p-2.5 bg-white border border-[#E6D5C3] rounded-xl text-[#3E2723]"
              />
            </div>

            {/* Tags */}
            <div className="sm:col-span-2 space-y-1.5">
              <label className="font-bold text-[#8B5E34] block">{isHi ? 'खोज टैग (Search Tags)' : 'Search Tags'}</label>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {tags.map((t, idx) => (
                  <span
                    key={idx}
                    className="text-xs bg-[#FAF9F7] text-[#3E2723] border border-[#E6D5C3] px-2.5 py-1 rounded-lg flex items-center gap-1"
                  >
                    #{t}
                    <button type="button" onClick={() => handleRemoveTag(t)} className="hover:text-[#8B5E34] cursor-pointer">
                      ×
                    </button>
                  </span>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddTag();
                    }
                  }}
                  placeholder={isHi ? 'कस्टम टैग जोड़ें (उदा. eco-friendly)...' : 'Add custom tag (e.g. eco-friendly)...'}
                  className="flex-1 p-2 bg-white border border-[#E6D5C3] rounded-xl text-[#3E2723]"
                />
                <button
                  type="button"
                  onClick={handleAddTag}
                  className="px-4 py-2 bg-[#FAF9F7] border border-[#E6D5C3] text-[#3E2723] hover:bg-[#F5F1EE] font-bold text-xs rounded-xl cursor-pointer"
                >
                  {isHi ? '+ टैग जोड़ें' : '+ Add Tag'}
                </button>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between pt-4 border-t border-[#E6D5C3]">
            <button
              type="button"
              onClick={() => setStep(3)}
              className="px-4 py-2 text-xs font-semibold text-[#8C7355] hover:text-[#3E2723] cursor-pointer"
            >
              {isHi ? '← पाठ पहचान पर वापस जाएँ' : '← Back to Text Identification'}
            </button>
            <button
              type="button"
              onClick={() => {
                setStep(5);
                handleFetchPriceSuggestion();
              }}
              className="flex items-center gap-2 px-6 py-2.5 text-xs font-bold text-white bg-[#8B5E34] hover:bg-[#734B26] rounded-xl shadow-xs cursor-pointer"
            >
              {isHi ? 'उचित मूल्य निर्धारण पर जाएँ →' : 'Continue to Fair Pricing →'}
            </button>
          </div>
        </div>
      )}

      {/* STEP 5: Fair-Trade Pricing & Publish */}
      {step === 5 && (
        <div className="p-6 bg-white border border-[#E6D5C3] rounded-3xl shadow-xs space-y-6">
          <div className="flex items-center justify-between pb-3 border-b border-[#E6D5C3]">
            <div>
              <h3 className="text-lg font-bold font-serif text-[#3E2723] flex items-center gap-2">
                <IndianRupee className="w-5 h-5 text-[#8B5E34]" /> {isHi ? 'AI उचित मूल्य निर्धारण और त्वरित प्रकाशन' : 'AI Fair Pricing & Instant Publish'}
              </h3>
              <p className="text-xs text-[#8C7355]">
                {isHi
                  ? 'कलाकृति कारीगर के श्रम, सामग्री लागत और बाज़ार दरों का आकलन करता है ताकि आपको हमेशा उचित पारिश्रमिक मिले।'
                  : 'KalaKriti benchmarks artisan labor, material costs, and market rates so you always earn a fair wage.'}
              </p>
            </div>
            <button
              type="button"
              onClick={handleSafeCancel}
              className="text-xs font-semibold text-[#8C7355] hover:text-[#3E2723] px-2.5 py-1 rounded-md hover:bg-[#FAF9F7]"
            >
              {isHi ? 'बाहर निकलें' : 'Exit'}
            </button>
          </div>

          {/* AI Price Calculation Card */}
          <div className="p-5 bg-[#FAF9F7] border border-[#E6D5C3] rounded-2xl space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs uppercase tracking-wider font-bold text-[#8B5E34] flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5" /> {isHi ? 'AI अनुशंसित मूल्य' : 'AI Recommended Price'}
              </span>
              {isCalculatingPrice && (
                <span className="text-xs text-[#8B5E34] flex items-center gap-1">
                  <RefreshCw className="w-3 h-3 animate-spin" /> {isHi ? 'उचित दर की गणना हो रही है...' : 'Calculating fair rate...'}
                </span>
              )}
            </div>

            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-bold font-serif text-[#3E2723]">
                ₹{suggestedPrice.toLocaleString('en-IN')}
              </span>
              <span className="text-xs text-[#8C7355]">
                ({isHi ? 'अनुशंसित सीमा:' : 'Recommended Range:'} ₹{minPrice.toLocaleString('en-IN')} – ₹{maxPrice.toLocaleString('en-IN')})
              </span>
            </div>

            <p className="text-xs text-[#6D5843] leading-relaxed italic">
              "{pricingReasoning || defaultReasoning}"
            </p>
          </div>

          {/* Artisan Final Set Price Input */}
          <div className="space-y-2">
            <label className="text-xs font-bold text-[#8B5E34] uppercase tracking-wider block">
              {isHi ? 'अपना अंतिम खुदरा विक्रय मूल्य (₹) निर्धारित करें *' : 'Set Your Final Retail Selling Price (₹) *'}
            </label>
            <div className="relative max-w-xs">
              <span className="absolute left-3.5 top-2.5 text-base font-bold text-[#3E2723]">₹</span>
              <input
                type="number"
                min="1"
                value={price}
                onChange={(e) => setPrice(Number(e.target.value))}
                className="w-full pl-8 pr-4 py-2.5 text-lg font-bold font-serif bg-white border-2 border-[#8B5E34] rounded-xl focus:ring-2 focus:ring-[#8B5E34] text-[#3E2723]"
              />
            </div>
            <p className="text-[11px] text-[#8C7355]">
              {isHi
                ? `डिलीवरी के बाद इस बिक्री का 100% सीधे आपकी पंजीकृत UPI आईडी (${artisanProfile.upiId}) पर जाता है।`
                : `100% of this sale goes to your registered UPI ID (${artisanProfile.upiId}) upon delivery.`}
            </p>
          </div>

          {/* Product Preview Snippet */}
          <div className="p-4 bg-[#FAF9F7] border border-[#E6D5C3] rounded-2xl flex items-center gap-4">
            <div className="w-16 h-16 rounded-xl bg-white border border-[#E6D5C3] overflow-hidden flex items-center justify-center shrink-0">
              {enhancedPhoto ? (
                <img src={enhancedPhoto} alt={name} className="w-full h-full object-cover" />
              ) : (
                <span className="text-3xl">🧵</span>
              )}
            </div>
            <div>
              <h4 className="font-bold text-sm text-[#3E2723]">{name || (isHi ? 'आपका उत्पाद' : 'Your Product')}</h4>
              <p className="text-xs text-[#8C7355]">{translateCategory(category, language)} · {artisanProfile.name}</p>
              <p className="text-xs font-bold text-[#8B5E34] mt-0.5">₹{price.toLocaleString('en-IN')}</p>
            </div>
          </div>

          {publishError && (
            <div className="p-3.5 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{publishError}</span>
            </div>
          )}

          <div className="flex items-center justify-between pt-4 border-t border-[#E6D5C3]">
            <button
              type="button"
              onClick={() => setStep(4)}
              className="px-4 py-2 text-xs font-semibold text-[#8C7355] hover:text-[#3E2723] cursor-pointer"
            >
              {isHi ? '← समीक्षा पर वापस जाएँ' : '← Back to Review'}
            </button>
            <button
              type="button"
              onClick={handlePublish}
              className="flex items-center gap-2 px-8 py-3 text-sm font-bold text-white bg-[#8B5E34] hover:bg-[#734B26] rounded-xl shadow-md hover:scale-[1.02] transition-all cursor-pointer"
            >
              <Check className="w-4 h-4" /> {isHi ? 'कलाकृति बाज़ार में उत्पाद प्रकाशित करें' : 'Publish Product to KalaKriti Marketplace'}
            </button>
          </div>
        </div>
      )}

      {/* Voice Recorder Modal */}
      <VoiceRecorderModal
        isOpen={isVoiceModalOpen}
        onClose={() => setIsVoiceModalOpen(false)}
        initialText={voiceText}
        onTranscriptComplete={(text) => {
          setVoiceText(text);
          setIsVoiceModalOpen(false);
          setStep3Error('');
        }}
      />
    </div>
  );
};
