import React, { useState } from 'react';
import { CustomizationRequest, ArtisanProfile } from '../types';
import { useLanguage } from '../context/LanguageContext';
import {
  Sparkles,
  Clock,
  CheckCircle2,
  XCircle,
  MessageSquare,
  Palette,
  Scissors,
  Ruler,
  Phone,
  Mail,
  User,
  IndianRupee,
  Calendar,
  Filter,
  Image as ImageIcon,
  Layers,
  Shapes,
  Hash,
  RefreshCw,
  X,
  Feather,
  Type,
} from 'lucide-react';

interface ArtisanCustomizationManagementProps {
  customizations: CustomizationRequest[];
  profile: ArtisanProfile;
  onRefresh?: () => Promise<void>;
  onUpdateStatus: (
    id: string,
    status: 'Accepted' | 'Declined' | 'Changes Requested',
    details?: { artisanResponse?: string; estimatedDays?: number; estimatedPrice?: number }
  ) => void;
}

export const ArtisanCustomizationManagement: React.FC<ArtisanCustomizationManagementProps> = ({
  customizations,
  profile,
  onRefresh,
  onUpdateStatus,
}) => {
  const { language, t } = useLanguage();
  const [filter, setFilter] = useState<'all' | 'Pending' | 'Accepted' | 'Declined' | 'Changes Requested'>('all');
  const [selectedReq, setSelectedReq] = useState<CustomizationRequest | null>(null);
  const [actionType, setActionType] = useState<'accept' | 'decline' | 'request_changes' | null>(null);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Auto-refresh on mount when viewing customization management
  React.useEffect(() => {
    if (onRefresh) {
      onRefresh().catch((err) => console.warn('Could not refresh customizations:', err));
    }
  }, [onRefresh]);

  const handleManualRefresh = async () => {
    if (onRefresh) {
      setIsRefreshing(true);
      try {
        await onRefresh();
      } catch (err) {
        console.warn('Manual refresh failed:', err);
      } finally {
        setIsRefreshing(false);
      }
    }
  };

  // Modal response form state
  const [estDays, setEstDays] = useState<number>(7);
  const [estPrice, setEstPrice] = useState<number>(0);
  const [responseText, setResponseText] = useState('');

  // Strict scoping: An artisan ONLY sees requests for their own products / artisan ID
  const myRequests = customizations.filter((c) => {
    if (profile.id && c.artisanId) {
      return c.artisanId === profile.id;
    }
    return c.artisanName?.trim().toLowerCase() === profile.name?.trim().toLowerCase();
  });

  const filteredRequests =
    filter === 'all' ? myRequests : myRequests.filter((r) => r.status === filter);

  const pendingCount = myRequests.filter((r) => r.status === 'Pending').length;

  const handleOpenAction = (req: CustomizationRequest, type: 'accept' | 'decline' | 'request_changes') => {
    setSelectedReq(req);
    setActionType(type);
    const qty = req.quantity || 1;
    setEstPrice(req.productPrice * qty);
    setEstDays(7);

    if (type === 'accept') {
      setResponseText(
        language === 'hi'
          ? 'नमस्ते! हमें आपके लिए यह पारंपरिक शिल्प तैयार करने में अत्यधिक प्रसन्नता होगी। हम प्रामाणिक सामग्री और हस्तकला का उपयोग करेंगे।'
          : 'Hello! We would be honored to craft this custom piece for you using traditional artisan techniques and sustainable natural materials.'
      );
    } else if (type === 'request_changes') {
      setResponseText(
        language === 'hi'
          ? 'नमस्ते! हम आपके अनुरोध पर काम कर सकते हैं, लेकिन हमें रंग या डिज़ाइन रूपांकन में थोड़ा संशोधन सुझाना होगा।'
          : 'Hello! We can craft this, but would recommend a slight adjustment to the color shades or motif dimensions for the best artisan finish.'
      );
    } else {
      setResponseText(
        language === 'hi'
          ? 'दुर्भाग्यवश वर्तमान में इस विशेष माप या रंग की कच्ची सामग्री उपलब्ध नहीं है।'
          : 'Unfortunately, the specific natural dye or loom dimensions are currently unavailable for this customization.'
      );
    }
  };

  const handleConfirmAction = () => {
    if (!selectedReq || !actionType) return;

    if (actionType === 'accept') {
      onUpdateStatus(selectedReq.id, 'Accepted', {
        artisanResponse: responseText.trim(),
        estimatedDays: estDays || 7,
        estimatedPrice: estPrice || selectedReq.productPrice,
      });
    } else if (actionType === 'request_changes') {
      onUpdateStatus(selectedReq.id, 'Changes Requested', {
        artisanResponse: responseText.trim(),
        estimatedDays: estDays || 7,
        estimatedPrice: estPrice || selectedReq.productPrice,
      });
    } else {
      onUpdateStatus(selectedReq.id, 'Declined', {
        artisanResponse: responseText.trim(),
      });
    }

    setSelectedReq(null);
    setActionType(null);
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="p-6 sm:p-8 bg-[#3E2723] text-white rounded-3xl shadow-md border border-[#8B5E34]/30 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-[#E6D5C3]" />
            <span className="text-xs uppercase tracking-wider font-bold text-[#E6D5C3]">
              {language === 'hi' ? 'सीधे ग्राहक कस्टमाइज़ेशन अनुरोध' : 'Direct Customer Customization Requests'}
            </span>
          </div>
          {pendingCount > 0 && (
            <span className="text-xs font-bold bg-[#8B5E34] text-white px-3 py-1 rounded-full shadow-2xs">
              {pendingCount} {language === 'hi' ? 'समीक्षा हेतु लंबित' : 'Pending Review'}
            </span>
          )}
        </div>
        <h2 className="text-2xl sm:text-3xl font-bold font-serif text-white">
          {t.customizationRequestsTab}
        </h2>
        <p className="text-xs text-[#E6D5C3] max-w-2xl leading-relaxed">
          {language === 'hi'
            ? 'ग्राहक आपके मूल उत्पादों के लिए विशेष रंग, पैटर्न, प्रिंट या आकार का अनुरोध कर सकते हैं। आप यहाँ अनुरोध स्वीकार कर सकते हैं, बदलाव सुझा सकते हैं, या अस्वीकार कर सकते हैं।'
            : 'Customers can request custom colors, patterns, bespoke shapes, or heirloom motifs for your crafts. Review requested changes, propose estimates, or decline respectfully.'}
        </p>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E6D5C3] pb-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <Filter className="w-4 h-4 text-[#8C7355]" />
          {(['all', 'Pending', 'Accepted', 'Changes Requested', 'Declined'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setFilter(st)}
              className={`px-3 py-1.5 rounded-xl font-bold transition-all ${
                filter === st
                  ? 'bg-[#8B5E34] text-white shadow-2xs'
                  : 'bg-white text-[#6D5843] border border-[#E6D5C3] hover:bg-[#FAF9F7]'
              }`}
            >
              {st === 'all'
                ? language === 'hi'
                  ? `सभी (${myRequests.length})`
                  : `All (${myRequests.length})`
                : st === 'Pending'
                ? language === 'hi'
                  ? `लंबित (${myRequests.filter((r) => r.status === 'Pending').length})`
                  : `Pending (${myRequests.filter((r) => r.status === 'Pending').length})`
                : st === 'Accepted'
                ? language === 'hi'
                  ? `स्वीकृत (${myRequests.filter((r) => r.status === 'Accepted').length})`
                  : `Accepted (${myRequests.filter((r) => r.status === 'Accepted').length})`
                : st === 'Changes Requested'
                ? language === 'hi'
                  ? `बदलाव सुझाए (${myRequests.filter((r) => r.status === 'Changes Requested').length})`
                  : `Changes Requested (${myRequests.filter((r) => r.status === 'Changes Requested').length})`
                : language === 'hi'
                ? `अस्वीकृत (${myRequests.filter((r) => r.status === 'Declined').length})`
                : `Declined (${myRequests.filter((r) => r.status === 'Declined').length})`}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3">
          {onRefresh && (
            <button
              type="button"
              onClick={handleManualRefresh}
              disabled={isRefreshing}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-[#8B5E34] hover:bg-[#734B26] rounded-xl transition-all shadow-xs disabled:opacity-50"
              title={language === 'hi' ? 'अनुरोध ताज़ा करें' : 'Refresh requests'}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>{isRefreshing ? (language === 'hi' ? 'ताज़ा हो रहा है...' : 'Refreshing...') : (language === 'hi' ? 'ताज़ा करें' : 'Refresh')}</span>
            </button>
          )}
          <span className="text-[11px] text-[#8C7355] hidden sm:inline">
            {language === 'hi' ? 'मूल उत्पाद अप्रभावित रहता है' : 'Original product remains completely unchanged'}
          </span>
        </div>
      </div>

      {/* Requests List */}
      {filteredRequests.length === 0 ? (
        <div className="p-12 text-center bg-white border border-[#E6D5C3] rounded-3xl space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-[#FAF9F7] text-[#8B5E34] flex items-center justify-center mx-auto border border-[#E6D5C3]">
            <Sparkles className="w-6 h-6" />
          </div>
          <h4 className="text-sm font-bold text-[#3E2723]">{t.noCustomizationRequests}</h4>
          <p className="text-xs text-[#8C7355] max-w-sm mx-auto">
            {language === 'hi'
              ? 'जब ग्राहक आपके हस्तशिल्प के लिए विशेष कस्टमाइज़ेशन का अनुरोध करेंगे, वे यहाँ दिखाई देंगे।'
              : 'When customers request customized variations of your handcrafted products, they will appear right here.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {filteredRequests.map((req) => (
            <div
              key={req.id}
              className="p-5 bg-white border border-[#E6D5C3] rounded-3xl shadow-xs space-y-4 hover:border-[#8B5E34]/50 transition-colors"
            >
              {/* Card Top Row */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E6D5C3] pb-3">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl bg-[#FAF9F7] border border-[#E6D5C3] flex items-center justify-center text-2xl overflow-hidden shrink-0">
                    {req.productImage ? (
                      <img src={req.productImage} alt={req.productName} className="w-full h-full object-cover" />
                    ) : (
                      <span>{req.productEmoji || '🧵'}</span>
                    )}
                  </div>
                  <div>
                    <h4 className="font-bold text-sm text-[#3E2723]">{req.productName}</h4>
                    <p className="text-[11px] text-[#8C7355]">
                      {language === 'hi' ? 'मूल मूल्य:' : 'Original Base Price:'}{' '}
                      <span className="font-bold text-[#8B5E34]">₹{req.productPrice.toLocaleString('en-IN')}</span> ·{' '}
                      <span className="font-mono text-[10px]">
                        {new Date(req.createdAt).toLocaleDateString(language === 'hi' ? 'hi-IN' : 'en-IN')}
                      </span>
                    </p>
                  </div>
                </div>

                {/* Status Pill */}
                <div>
                  {req.status === 'Pending' && (
                    <span className="text-xs font-bold text-amber-800 bg-amber-50 border border-amber-300 px-3 py-1 rounded-full flex items-center gap-1.5 shadow-2xs">
                      <Clock className="w-3.5 h-3.5 text-amber-700" /> {t.customizationStatusPending}
                    </span>
                  )}
                  {req.status === 'Accepted' && (
                    <span className="text-xs font-bold text-green-800 bg-green-50 border border-green-300 px-3 py-1 rounded-full flex items-center gap-1.5 shadow-2xs">
                      <CheckCircle2 className="w-3.5 h-3.5 text-green-700" /> {t.customizationStatusAccepted}
                    </span>
                  )}
                  {req.status === 'Changes Requested' && (
                    <span className="text-xs font-bold text-purple-800 bg-purple-50 border border-purple-300 px-3 py-1 rounded-full flex items-center gap-1.5 shadow-2xs">
                      <RefreshCw className="w-3.5 h-3.5 text-purple-700" /> {t.customizationStatusChangesRequested}
                    </span>
                  )}
                  {req.status === 'Declined' && (
                    <span className="text-xs font-bold text-red-800 bg-red-50 border border-red-300 px-3 py-1 rounded-full flex items-center gap-1.5 shadow-2xs">
                      <XCircle className="w-3.5 h-3.5 text-red-700" /> {t.customizationStatusDeclined}
                    </span>
                  )}
                </div>
              </div>

              {/* Customization Details Grid (All Fields) */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
                <div className="p-3 bg-[#FAF9F7] rounded-xl border border-[#E6D5C3] space-y-1">
                  <span className="text-[10px] uppercase font-bold text-[#8C7355] flex items-center gap-1">
                    <Palette className="w-3 h-3 text-[#8B5E34]" /> {t.customColorLabel}
                  </span>
                  <p className="font-bold text-[#3E2723] truncate">{req.color}</p>
                </div>

                <div className="p-3 bg-[#FAF9F7] rounded-xl border border-[#E6D5C3] space-y-1">
                  <span className="text-[10px] uppercase font-bold text-[#8C7355] flex items-center gap-1">
                    <Scissors className="w-3 h-3 text-[#8B5E34]" /> {t.customPatternLabel}
                  </span>
                  <p className="font-bold text-[#3E2723] truncate">{req.pattern}</p>
                </div>

                <div className="p-3 bg-[#FAF9F7] rounded-xl border border-[#E6D5C3] space-y-1">
                  <span className="text-[10px] uppercase font-bold text-[#8C7355] flex items-center gap-1">
                    <Layers className="w-3 h-3 text-[#8B5E34]" /> {t.customDesignLabel}
                  </span>
                  <p className="font-bold text-[#3E2723] truncate">
                    {req.printDesign || (language === 'hi' ? 'मानक' : 'Standard')}
                  </p>
                </div>

                <div className="p-3 bg-[#FAF9F7] rounded-xl border border-[#E6D5C3] space-y-1">
                  <span className="text-[10px] uppercase font-bold text-[#8C7355] flex items-center gap-1">
                    <Shapes className="w-3 h-3 text-[#8B5E34]" /> {t.customShapeLabel}
                  </span>
                  <p className="font-bold text-[#3E2723] truncate">
                    {req.shape || (language === 'hi' ? 'मानक' : 'Standard')}
                  </p>
                </div>

                <div className="p-3 bg-[#FAF9F7] rounded-xl border border-[#E6D5C3] space-y-1">
                  <span className="text-[10px] uppercase font-bold text-[#8C7355] flex items-center gap-1">
                    <Ruler className="w-3 h-3 text-[#8B5E34]" /> {t.customSizeLabel}
                  </span>
                  <p className="font-bold text-[#3E2723] truncate">{req.size}</p>
                </div>

                <div className="p-3 bg-[#FAF9F7] rounded-xl border border-[#E6D5C3] space-y-1">
                  <span className="text-[10px] uppercase font-bold text-[#8C7355] flex items-center gap-1">
                    <Hash className="w-3 h-3 text-[#8B5E34]" /> {t.customQuantityLabel}
                  </span>
                  <p className="font-bold text-[#3E2723]">{req.quantity || 1} {language === 'hi' ? 'इकाई' : 'pcs'}</p>
                </div>

                {req.materialFinish && (
                  <div className="p-3 bg-[#FAF9F7] rounded-xl border border-[#E6D5C3] space-y-1">
                    <span className="text-[10px] uppercase font-bold text-[#8C7355] flex items-center gap-1">
                      <Feather className="w-3 h-3 text-[#8B5E34]" />{' '}
                      {language === 'hi' ? 'सामग्री / फ़िनिश' : 'Material / Finish'}
                    </span>
                    <p className="font-bold text-[#3E2723] truncate" title={req.materialFinish}>{req.materialFinish}</p>
                  </div>
                )}

                {req.personalizationText && (
                  <div className="p-3 bg-[#FAF9F7] rounded-xl border border-[#E6D5C3] space-y-1">
                    <span className="text-[10px] uppercase font-bold text-[#8C7355] flex items-center gap-1">
                      <Type className="w-3 h-3 text-[#8B5E34]" />{' '}
                      {language === 'hi' ? 'मोनोग्राम / पाठ' : 'Engraving / Text'}
                    </span>
                    <p className="font-bold text-[#3E2723] truncate" title={req.personalizationText}>"{req.personalizationText}"</p>
                  </div>
                )}

                {req.occasionTimeline && (
                  <div className="p-3 bg-[#FAF9F7] rounded-xl border border-[#E6D5C3] space-y-1">
                    <span className="text-[10px] uppercase font-bold text-[#8C7355] flex items-center gap-1">
                      <Calendar className="w-3 h-3 text-[#8B5E34]" />{' '}
                      {language === 'hi' ? 'अवसर / समय' : 'Occasion / Timeline'}
                    </span>
                    <p className="font-bold text-[#3E2723] truncate" title={req.occasionTimeline}>{req.occasionTimeline}</p>
                  </div>
                )}
              </div>

              {/* Reference Image, Special Message & Customer Info */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                {/* Reference Image */}
                <div className="p-3 bg-[#FAF9F7] rounded-xl border border-[#E6D5C3] space-y-1">
                  <span className="text-[10px] uppercase font-bold text-[#8C7355] flex items-center gap-1">
                    <ImageIcon className="w-3 h-3 text-[#8B5E34]" /> {t.customReferenceImageLabel}
                  </span>
                  {req.referenceImage ? (
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setPreviewImageUrl(req.referenceImage || null)}
                        className="relative group w-16 h-16 rounded-lg overflow-hidden border border-[#E6D5C3] block shrink-0 cursor-pointer"
                      >
                        <img
                          src={req.referenceImage}
                          alt="Customer Reference"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                        />
                        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white text-[9px] font-bold transition-opacity">
                          {language === 'hi' ? 'देखें' : 'View'}
                        </div>
                      </button>
                      <div className="text-[11px] text-[#6D5843]">
                        <p className="font-medium text-[#3E2723]">
                          {language === 'hi' ? 'ग्राहक द्वारा संलग्न' : 'Provided by customer'}
                        </p>
                        <p className="text-[10px] text-[#8C7355]">
                          {language === 'hi' ? 'बड़ा देखने के लिए क्लिक करें' : 'Click to zoom'}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <p className="text-[#8C7355] text-[11px] italic pt-1">
                      {language === 'hi' ? 'कोई संदर्भ छवि संलग्न नहीं' : 'No reference image attached'}
                    </p>
                  )}
                </div>

                {/* Message */}
                <div className="p-3 bg-[#FAF9F7] rounded-xl border border-[#E6D5C3] space-y-1">
                  <span className="text-[10px] uppercase font-bold text-[#8C7355] flex items-center gap-1">
                    <MessageSquare className="w-3 h-3 text-[#8B5E34]" /> {t.customMessageLabel}
                  </span>
                  <p className="text-[#3E2723] italic leading-relaxed">
                    {req.message ? `"${req.message}"` : language === 'hi' ? 'कोई अतिरिक्त टिप्पणी नहीं' : 'No additional message provided.'}
                  </p>
                </div>

                {/* Customer Contact */}
                <div className="p-3 bg-[#FAF9F7] rounded-xl border border-[#E6D5C3] space-y-1">
                  <span className="text-[10px] uppercase font-bold text-[#8C7355] flex items-center gap-1">
                    <User className="w-3 h-3 text-[#8B5E34]" /> {language === 'hi' ? 'ग्राहक विवरण' : 'Customer Info'}
                  </span>
                  <div className="text-[#3E2723] space-y-0.5">
                    <p className="font-bold">{req.customerName}</p>
                    <p className="flex items-center gap-1 text-[11px] text-[#8C7355]">
                      <Phone className="w-3 h-3 text-[#8B5E34]" /> {req.customerPhone}
                    </p>
                    {req.customerEmail && (
                      <p className="flex items-center gap-1 text-[11px] text-[#8C7355]">
                        <Mail className="w-3 h-3 text-[#8B5E34]" /> {req.customerEmail}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Completed / Handled Status Note */}
              {req.status !== 'Pending' && req.artisanResponse && (
                <div className={`p-3.5 rounded-xl text-xs border ${
                  req.status === 'Accepted'
                    ? 'bg-green-50/70 border-green-200 text-green-900'
                    : req.status === 'Changes Requested'
                    ? 'bg-purple-50/70 border-purple-200 text-purple-900'
                    : 'bg-red-50/70 border-red-200 text-red-900'
                }`}>
                  <div className="flex items-center justify-between font-bold mb-1">
                    <span>{language === 'hi' ? 'आपकी प्रतिक्रिया:' : 'Your Response to Customer:'}</span>
                    {req.status === 'Accepted' && req.estimatedDays && (
                      <span className="flex items-center gap-2">
                        <span className="flex items-center gap-0.5"><Calendar className="w-3.5 h-3.5" /> {req.estimatedDays} {language === 'hi' ? 'दिन' : 'days'}</span>
                        {req.estimatedPrice && <span>· ₹{req.estimatedPrice.toLocaleString('en-IN')}</span>}
                      </span>
                    )}
                  </div>
                  <p className="italic">"{req.artisanResponse}"</p>
                </div>
              )}

              {/* Action Buttons: Accept, Request Changes, Decline */}
              {(req.status === 'Pending' || req.status === 'Changes Requested') && (
                <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#E6D5C3]">
                  <button
                    type="button"
                    onClick={() => handleOpenAction(req, 'decline')}
                    className="px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-50 border border-red-200 rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <XCircle className="w-3.5 h-3.5" /> {t.declineCustomizationBtn}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpenAction(req, 'request_changes')}
                    className="px-3.5 py-1.5 text-xs font-bold text-purple-800 bg-purple-50 hover:bg-purple-100 border border-purple-300 rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> {language === 'hi' ? 'बदलाव का सुझाव दें' : 'Request Changes'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpenAction(req, 'accept')}
                    className="px-4 py-1.5 text-xs font-bold text-white bg-[#8B5E34] hover:bg-[#734B26] rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> {t.acceptCustomizationBtn}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Accept / Decline / Request Changes Modal Dialog */}
      {selectedReq && actionType && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#3E2723]/60 backdrop-blur-xs">
          <div className="w-full max-w-lg bg-white border border-[#E6D5C3] rounded-3xl shadow-2xl p-6 space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-[#E6D5C3] pb-3">
              <h3 className="text-base font-bold font-serif text-[#3E2723] flex items-center gap-2">
                {actionType === 'accept' ? (
                  <>
                    <CheckCircle2 className="w-5 h-5 text-green-600" />
                    <span>{t.acceptCustomizationBtn}</span>
                  </>
                ) : actionType === 'request_changes' ? (
                  <>
                    <RefreshCw className="w-5 h-5 text-purple-600" />
                    <span>{language === 'hi' ? 'बदलाव व अनुमानित मूल्य प्रस्तावित करें' : 'Propose Changes & Estimate'}</span>
                  </>
                ) : (
                  <>
                    <XCircle className="w-5 h-5 text-red-600" />
                    <span>{t.declineCustomizationBtn}</span>
                  </>
                )}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setSelectedReq(null);
                  setActionType(null);
                }}
                className="text-[#8C7355] hover:text-[#3E2723] text-sm"
              >
                ✕
              </button>
            </div>

            <div className="text-xs text-[#6D5843] space-y-1 bg-[#FAF9F7] p-3 rounded-xl border border-[#E6D5C3]">
              <p>
                <strong className="text-[#3E2723]">{language === 'hi' ? 'उत्पाद:' : 'Craft:'}</strong> {selectedReq.productName}
              </p>
              <p>
                <strong className="text-[#3E2723]">{language === 'hi' ? 'मात्रा:' : 'Quantity:'}</strong> {selectedReq.quantity || 1}
              </p>
              <p>
                <strong className="text-[#3E2723]">{language === 'hi' ? 'ग्राहक:' : 'Customer:'}</strong> {selectedReq.customerName} ({selectedReq.customerPhone})
              </p>
            </div>

            {(actionType === 'accept' || actionType === 'request_changes') && (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-[#3E2723]">{t.artisanEstimateDaysLabel}</label>
                  <input
                    type="number"
                    min={1}
                    max={90}
                    value={estDays}
                    onChange={(e) => setEstDays(parseInt(e.target.value) || 7)}
                    className="w-full p-2 bg-white border border-[#E6D5C3] rounded-xl text-xs font-mono font-bold"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-[#3E2723]">{t.artisanEstimatePriceLabel}</label>
                  <input
                    type="number"
                    min={selectedReq.productPrice}
                    value={estPrice}
                    onChange={(e) => setEstPrice(parseInt(e.target.value) || selectedReq.productPrice)}
                    className="w-full p-2 bg-white border border-[#E6D5C3] rounded-xl text-xs font-mono font-bold text-[#8B5E34]"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1">
              <label className="text-xs font-semibold text-[#3E2723]">
                {actionType === 'accept'
                  ? language === 'hi' ? 'ग्राहक को संदेश' : 'Message to Customer'
                  : actionType === 'request_changes'
                  ? language === 'hi' ? 'प्रस्तावित बदलाव व टिप्पणी' : 'Feedback / Proposed Modifications'
                  : language === 'hi' ? 'अस्वीकृति का कारण' : 'Decline Reason'}
              </label>
              <textarea
                rows={3}
                value={responseText}
                onChange={(e) => setResponseText(e.target.value)}
                placeholder={
                  actionType === 'accept'
                    ? t.artisanNotePlaceholder
                    : actionType === 'request_changes'
                    ? language === 'hi'
                      ? 'कृपया बताएं कि कौन से रंग, माप या विवरण बदले जा सकते हैं...'
                      : 'Describe the modifications needed (e.g. alternative dye colors, minimum dimensions)...'
                    : t.declineReasonPlaceholder
                }
                className="w-full p-2.5 bg-white border border-[#E6D5C3] rounded-xl text-xs text-[#3E2723] leading-relaxed resize-y"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#E6D5C3]">
              <button
                type="button"
                onClick={() => {
                  setSelectedReq(null);
                  setActionType(null);
                }}
                className="px-4 py-2 text-xs font-semibold text-[#8C7355] hover:text-[#3E2723]"
              >
                {language === 'hi' ? 'रद्द करें' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={handleConfirmAction}
                className={`px-5 py-2 text-xs font-bold text-white rounded-xl shadow-xs transition-colors cursor-pointer ${
                  actionType === 'accept'
                    ? 'bg-[#8B5E34] hover:bg-[#734B26]'
                    : actionType === 'request_changes'
                    ? 'bg-purple-800 hover:bg-purple-900'
                    : 'bg-red-700 hover:bg-red-800'
                }`}
              >
                {actionType === 'accept'
                  ? t.acceptCustomizationBtn
                  : actionType === 'request_changes'
                  ? language === 'hi'
                    ? 'बदलाव का अनुरोध भेजें'
                    : 'Send Change Proposal'
                  : t.declineCustomizationBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reference Image Lightbox Modal */}
      {previewImageUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs"
          onClick={() => setPreviewImageUrl(null)}
        >
          <div
            className="relative max-w-2xl max-h-[85vh] bg-white rounded-2xl overflow-hidden shadow-2xl p-2"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setPreviewImageUrl(null)}
              className="absolute top-4 right-4 p-2 bg-black/60 hover:bg-black/80 text-white rounded-full transition-colors z-10 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={previewImageUrl}
              alt="Reference Preview"
              className="w-full h-auto max-h-[80vh] object-contain rounded-xl"
            />
          </div>
        </div>
      )}
    </div>
  );
};
