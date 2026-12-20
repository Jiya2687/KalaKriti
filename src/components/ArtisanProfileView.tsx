import React, { useState, useEffect, useRef } from 'react';
import { ArtisanProfile, Product, Order, OrderStatus, ProductReview } from '../types';
import { VoiceRecorderModal } from './VoiceRecorderModal';
import { ArtisanAnnualReport } from './ArtisanAnnualReport';
import { useLanguage } from '../context/LanguageContext';
import {
  AudioPlaybackController,
  normalizeVoiceLangCode,
  matchesExpectedTargetScript,
  playTargetLanguageAudio,
  transcribeRecordedAudioBlob,
} from '../lib/voiceUtils';
import {
  User,
  QrCode,
  Mic,
  Check,
  AlertCircle,
  Sparkles,
  Edit3,
  BarChart3,
  RefreshCw,
  Copy,
  X,
  ArrowLeft,
  ArrowRight,
  Camera,
  Upload,
  Trash2,
  Volume2,
  Play,
  Square,
  Loader2,
  Building2,
  CheckCircle2,
  XCircle,
  Truck,
} from 'lucide-react';

interface ArtisanProfileViewProps {
  profile: ArtisanProfile;
  onUpdateProfile: (updated: ArtisanProfile) => void;
  products?: Product[];
  orders?: Order[];
  reviews?: ProductReview[];
  initialTab?: 'report' | 'details';
  onUpdateOrderStatus?: (
    orderId: string,
    newStatus: OrderStatus,
    courierPartner?: string,
    note?: string,
    trackingId?: string
  ) => void;
  onOpenOrdersTab?: () => void;
}

const VOICE_LANG_TO_ISO: Record<string, string> = {
  hi: 'hi-IN',
  en: 'en-IN',
  gu: 'gu-IN',
  mr: 'mr-IN',
  bn: 'bn-IN',
  ta: 'ta-IN',
  te: 'te-IN',
};

const STORY_TRANSLATE_TARGETS = [
  { code: 'en-IN', label: 'English (India)' },
  { code: 'hi-IN', label: 'हिन्दी (Hindi)' },
  { code: 'gu-IN', label: 'ગુજરાતી (Gujarati)' },
  { code: 'mr-IN', label: 'मराठी (Marathi)' },
  { code: 'bn-IN', label: 'বাংলা (Bengali)' },
  { code: 'ta-IN', label: 'தமிழ் (Tamil)' },
  { code: 'te-IN', label: 'తెలుగు (Telugu)' },
];

export const ArtisanProfileView: React.FC<ArtisanProfileViewProps> = ({
  profile,
  onUpdateProfile,
  products = [],
  orders = [],
  reviews = [],
  initialTab = 'report',
  onUpdateOrderStatus,
  onOpenOrdersTab,
}) => {
  const { language } = useLanguage();
  const [rejectingB2BId, setRejectingB2BId] = useState<string | null>(null);
  const [b2bRejectReason, setB2bRejectReason] = useState<string>('');

  // Read saved draft on mount to survive page refresh
  const getInitialDraft = () => {
    try {
      const saved = sessionStorage.getItem('kalakriti_artisan_profile_draft');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  };

  const draft = getInitialDraft();

  const [profileTab, setProfileTab] = useState<'report' | 'details'>(
    draft?.profileTab || initialTab
  );
  const [formData, setFormData] = useState<ArtisanProfile>(draft?.formData || profile);
  const [isSaved, setIsSaved] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [isVoiceOpen, setIsVoiceOpen] = useState(false);
  const [isPlayingVoiceStory, setIsPlayingVoiceStory] = useState(false);
  const [isPlayingTranslatedStory, setIsPlayingTranslatedStory] = useState(false);
  const [isRecordingVoiceStory, setIsRecordingVoiceStory] = useState(false);
  const [storyTranslateTarget, setStoryTranslateTarget] = useState<string>(
    draft?.formData?.translatedStoryLanguage || 'en-IN'
  );
  const [isTranslatingStory, setIsTranslatingStory] = useState(false);
  const [isTranscribingStory, setIsTranscribingStory] = useState(false);
  const [storyTranslateError, setStoryTranslateError] = useState<string | null>(null);
  const [storyAudioNotice, setStoryAudioNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const storyRecognitionRef = useRef<any>(null);
  const storyMediaRecorderRef = useRef<MediaRecorder | null>(null);
  const storyMediaStreamRef = useRef<MediaStream | null>(null);
  const storyAudioChunksRef = useRef<Blob[]>([]);
  const storyAudioControllerRef = useRef<AudioPlaybackController | null>(null);

  // QR Modal Section State
  const [isQrModalOpen, setIsQrModalOpen] = useState<boolean>(draft?.isQrModalOpen || false);
  const [qrStatus, setQrStatus] = useState<'ready' | 'generating' | 'error'>('ready');
  const [qrError, setQrError] = useState('');
  const [qrCopied, setQrCopied] = useState(false);
  const [qrKey, setQrKey] = useState<number>(Date.now());

  const stopStoryAudioPlayback = () => {
    if (storyAudioControllerRef.current) {
      storyAudioControllerRef.current.stop();
      storyAudioControllerRef.current = null;
    } else if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsPlayingVoiceStory(false);
    setIsPlayingTranslatedStory(false);
  };

  const cleanupStoryRecording = () => {
    if (storyRecognitionRef.current) {
      try {
        storyRecognitionRef.current.onresult = null;
        storyRecognitionRef.current.onerror = null;
        storyRecognitionRef.current.onend = null;
        storyRecognitionRef.current.abort();
      } catch {
        // ignore
      }
      storyRecognitionRef.current = null;
    }
    if (storyMediaRecorderRef.current && storyMediaRecorderRef.current.state !== 'inactive') {
      try {
        storyMediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    storyMediaRecorderRef.current = null;
    if (storyMediaStreamRef.current) {
      storyMediaStreamRef.current.getTracks().forEach((track) => track.stop());
      storyMediaStreamRef.current = null;
    }
    setIsRecordingVoiceStory(false);
  };

  useEffect(() => {
    return () => {
      cleanupStoryRecording();
      stopStoryAudioPlayback();
    };
  }, []);

  // Photo Upload Handler
  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setErrorMsg(
        language === 'hi'
          ? 'प्रोफ़ाइल फ़ोटो का आकार 5MB से कम होना चाहिए।'
          : 'Profile photo size should be under 5MB.'
      );
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setFormData((prev) => ({ ...prev, photo: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  };

  const resolveStoryLocale = (shortCode?: string) =>
    VOICE_LANG_TO_ISO[shortCode || 'hi'] || normalizeVoiceLangCode(shortCode) || 'hi-IN';

  // Voice Story Speech Synthesis (all 7 languages)
  const handleTogglePlayVoiceStory = async () => {
    if (isPlayingVoiceStory) {
      stopStoryAudioPlayback();
      return;
    }

    stopStoryAudioPlayback();
    setStoryAudioNotice(null);
    const text =
      formData.story ||
      formData.bio ||
      `नमस्ते, मेरा नाम ${formData.name} है। मैं ${formData.location} से हूँ और विगत ${formData.experienceYears} वर्षों से ${formData.craft} की पारंपरिक हस्तकला का निर्माण कर रहा हूँ।`;

    const controller = await playTargetLanguageAudio({
      text,
      targetLang: resolveStoryLocale(formData.voiceStoryLanguage),
      uiLanguage: language,
      onStart: () => setIsPlayingVoiceStory(true),
      onEnd: () => {
        setIsPlayingVoiceStory(false);
        storyAudioControllerRef.current = null;
      },
      onNotice: (msg) => setStoryAudioNotice(msg),
      onError: (msg) => {
        setStoryAudioNotice(msg);
        setIsPlayingVoiceStory(false);
      },
    });
    if (controller) {
      storyAudioControllerRef.current = controller;
    }
  };

  // Play Translated Story Audio
  const handleTogglePlayTranslatedStory = async () => {
    if (!formData.translatedStory) return;
    if (isPlayingTranslatedStory) {
      stopStoryAudioPlayback();
      return;
    }

    stopStoryAudioPlayback();
    setStoryAudioNotice(null);
    const targetIso =
      normalizeVoiceLangCode(formData.translatedStoryLanguage || storyTranslateTarget) || 'en-IN';

    const controller = await playTargetLanguageAudio({
      text: formData.translatedStory,
      targetLang: targetIso,
      uiLanguage: language,
      onStart: () => setIsPlayingTranslatedStory(true),
      onEnd: () => {
        setIsPlayingTranslatedStory(false);
        storyAudioControllerRef.current = null;
      },
      onNotice: (msg) => setStoryAudioNotice(msg),
      onError: (msg) => {
        setStoryAudioNotice(msg);
        setIsPlayingTranslatedStory(false);
      },
    });
    if (controller) {
      storyAudioControllerRef.current = controller;
    }
  };

  // Non-destructive Translate Oral Story (preserves formData.story untouched; clears stale/failed output)
  const handleTranslateOralStory = async () => {
    const sourceText = (formData.story || '').trim();
    if (!sourceText) {
      setStoryTranslateError(
        language === 'hi'
          ? 'कृपया पहले अपनी मौखिक शिल्प कहानी बोलें या लिखें।'
          : 'Please dictate or enter your oral craft story first.'
      );
      return;
    }
    const targetIso = normalizeVoiceLangCode(storyTranslateTarget);
    if (!targetIso) {
      setStoryTranslateError(
        language === 'hi'
          ? `असमर्थित लक्ष्य भाषा: ${storyTranslateTarget}`
          : `Unsupported target language: ${storyTranslateTarget}`
      );
      return;
    }

    stopStoryAudioPlayback();
    setIsTranslatingStory(true);
    setStoryTranslateError(null);
    setStoryAudioNotice(null);
    try {
      const res = await fetch('/api/gemini/translate-voice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: sourceText,
          sourceLang: resolveStoryLocale(formData.voiceStoryLanguage),
          targetLang: targetIso,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (
        !res.ok ||
        !data.translated ||
        !data.translatedText ||
        !matchesExpectedTargetScript(String(data.translatedText), targetIso)
      ) {
        setFormData((prev) => ({
          ...prev,
          translatedStory: '',
          translatedStoryLanguage: undefined,
        }));
        setStoryTranslateError(
          data.error ||
            (language === 'hi'
              ? 'कहानी का अनुवाद उपलब्ध नहीं है। सुनिश्चित करें कि GEMINI_API_KEY कॉन्फ़िगर है।'
              : 'Story translation unavailable. Ensure GEMINI_API_KEY is configured.')
        );
        return;
      }
      setFormData((prev) => ({
        ...prev,
        translatedStory: String(data.translatedText).trim(),
        translatedStoryLanguage: targetIso,
      }));
    } catch (err: any) {
      setFormData((prev) => ({
        ...prev,
        translatedStory: '',
        translatedStoryLanguage: undefined,
      }));
      setStoryTranslateError(
        err?.message || (language === 'hi' ? 'मौखिक कहानी का अनुवाद करने में विफल।' : 'Failed to translate oral story.')
      );
    } finally {
      setIsTranslatingStory(false);
    }
  };

  const startStoryMediaRecorderFallback = async () => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setIsRecordingVoiceStory(false);
      setStoryTranslateError(
        language === 'hi'
          ? 'इस ब्राउज़र में वॉइस डिक्टेशन समर्थित नहीं है। कृपया कहानी सीधे टाइप करें।'
          : 'Voice dictation is not supported in this browser. Please type your story directly.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      storyMediaStreamRef.current = stream;
      storyAudioChunksRef.current = [];
      const mimeCandidate = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/mp4')
        ? 'audio/mp4'
        : '';
      const recorder = mimeCandidate
        ? new MediaRecorder(stream, { mimeType: mimeCandidate })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) storyAudioChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        setIsRecordingVoiceStory(false);
        if (storyMediaStreamRef.current) {
          storyMediaStreamRef.current.getTracks().forEach((track) => track.stop());
          storyMediaStreamRef.current = null;
        }
        const blob = new Blob(storyAudioChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        storyAudioChunksRef.current = [];
        setIsTranscribingStory(true);
        setStoryTranslateError(null);
        try {
          const result = await transcribeRecordedAudioBlob(
            blob,
            resolveStoryLocale(formData.voiceStoryLanguage),
            language
          );
          if (result.ok === false) {
            setStoryTranslateError(result.error);
            return;
          }
          setFormData((prev) => ({
            ...prev,
            story: prev.story ? `${prev.story.trim()} ${result.transcript}` : result.transcript,
          }));
        } catch (err: any) {
          setStoryTranslateError(
            err?.message ||
              (language === 'hi' ? 'रिकॉर्ड की गई आवाज़ ट्रांसक्राइब नहीं हो सकी।' : 'Failed to transcribe recorded audio.')
          );
        } finally {
          setIsTranscribingStory(false);
        }
      };

      storyMediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecordingVoiceStory(true);
      setStoryTranslateError(null);
    } catch (err: any) {
      setIsRecordingVoiceStory(false);
      setStoryTranslateError(
        err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError'
          ? language === 'hi'
            ? 'माइक्रोफ़ोन अनुमति अवरुद्ध है। कृपया ब्राउज़र सेटिंग्स में अनुमति दें।'
            : 'Microphone permission was denied. Enable mic permissions in your browser.'
          : language === 'hi'
          ? 'माइक्रोफ़ोन शुरू नहीं हो सका। कृपया सीधे टाइप करें।'
          : 'Could not access microphone. Please type directly.'
      );
    }
  };

  // Voice Story Dictation (all 7 languages mapped cleanly with stop & MediaRecorder fallback)
  const handleToggleRecordVoiceStory = () => {
    if (isRecordingVoiceStory) {
      if (storyMediaRecorderRef.current && storyMediaRecorderRef.current.state !== 'inactive') {
        storyMediaRecorderRef.current.stop();
      } else if (storyRecognitionRef.current) {
        try {
          storyRecognitionRef.current.stop();
        } catch {
          setIsRecordingVoiceStory(false);
        }
      } else {
        setIsRecordingVoiceStory(false);
      }
      return;
    }

    stopStoryAudioPlayback();
    setStoryTranslateError(null);

    const SpeechRecognition =
      (window as unknown as { SpeechRecognition?: any; webkitSpeechRecognition?: any }).SpeechRecognition ||
      (window as unknown as { SpeechRecognition?: any; webkitSpeechRecognition?: any }).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      void startStoryMediaRecorderFallback();
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.lang = resolveStoryLocale(formData.voiceStoryLanguage);
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => {
        setIsRecordingVoiceStory(true);
      };

      recognition.onresult = (event: any) => {
        const transcript = (event.results?.[0]?.[0]?.transcript || '').trim();
        if (transcript) {
          setFormData((prev) => ({
            ...prev,
            story: prev.story ? `${prev.story.trim()} ${transcript}` : transcript,
          }));
        }
        setIsRecordingVoiceStory(false);
      };

      recognition.onerror = (event: any) => {
        const code = event?.error;
        setIsRecordingVoiceStory(false);
        if (code === 'not-allowed' || code === 'permission-denied') {
          setStoryTranslateError(
            language === 'hi'
              ? 'माइक्रोफ़ोन अनुमति अवरुद्ध है। कृपया ब्राउज़र सेटिंग्स में अनुमति दें।'
              : 'Microphone access was blocked. Please enable mic permissions in your browser.'
          );
        } else if (code === 'no-speech') {
          setStoryTranslateError(
            language === 'hi'
              ? 'कोई आवाज़ नहीं सुनी गई। कृपया पुनः प्रयास करें।'
              : 'No speech detected. Please speak clearly and try again.'
          );
        } else if (code === 'language-not-supported' || code === 'network' || code === 'service-not-allowed') {
          storyRecognitionRef.current = null;
          void startStoryMediaRecorderFallback();
        } else if (code !== 'aborted') {
          setStoryTranslateError(
            language === 'hi'
              ? `वॉइस डिक्टेशन सूचना: ${code}`
              : `Voice dictation error: ${code}`
          );
        }
      };

      recognition.onend = () => {
        setIsRecordingVoiceStory(false);
      };

      storyRecognitionRef.current = recognition;
      recognition.start();
    } catch {
      setIsRecordingVoiceStory(false);
      void startStoryMediaRecorderFallback();
    }
  };

  // Persist draft to sessionStorage
  useEffect(() => {
    try {
      sessionStorage.setItem(
        'kalakriti_artisan_profile_draft',
        JSON.stringify({
          profileTab,
          formData,
          isQrModalOpen,
        })
      );
    } catch {
      // Ignore
    }
  }, [profileTab, formData, isQrModalOpen]);

  // Strictly enforce non-negative experience validation
  const handleExperienceChange = (value: string) => {
    const parsed = parseInt(value, 10);
    if (isNaN(parsed)) {
      setFormData({ ...formData, experienceYears: 0 });
      return;
    }
    // Strictly prevent negative values
    const nonNegativeValue = Math.max(0, parsed);
    setFormData({ ...formData, experienceYears: nonNegativeValue });
  };

  const handleSave = () => {
    if (!formData.name.trim() || !formData.craft.trim() || !formData.location.trim()) {
      setErrorMsg(
        language === 'hi'
          ? 'कृपया अपना नाम, शिल्प श्रेणी और स्थान भरें।'
          : 'Please fill in your Name, Craft Category, and Location.'
      );
      return;
    }

    if (formData.experienceYears < 0) {
      setErrorMsg(
        language === 'hi'
          ? 'अनुभव के वर्ष ऋणात्मक नहीं हो सकते। न्यूनतम 0 है।'
          : 'Experience years cannot be negative. Minimum is 0.'
      );
      return;
    }

    setErrorMsg('');
    sessionStorage.removeItem('kalakriti_artisan_profile_draft');
    onUpdateProfile({
      ...formData,
      experienceYears: Math.max(0, formData.experienceYears),
    });
    setIsSaved(true);
    setTimeout(() => setIsSaved(false), 3000);
  };

  // Safe QR generation with duplicate request prevention
  const handleGenerateOrRefreshQr = () => {
    if (qrStatus === 'generating') return; // Guard against duplicate requests
    setQrStatus('generating');
    setQrError('');

    setTimeout(() => {
      setQrKey(Date.now());
      setQrStatus('ready');
    }, 500);
  };

  const handleCopyUpi = () => {
    if (formData.upiId) {
      navigator.clipboard.writeText(formData.upiId);
      setQrCopied(true);
      setTimeout(() => setQrCopied(false), 2000);
    }
  };

  const myProductIdSet = new Set(
    products
      .filter((p) => p.artisanId === profile.id || p.artisanName === profile.name)
      .map((p) => p.id)
  );
  const pendingB2BOrders = orders.filter(
    (o) =>
      o.isB2B &&
      o.status === 'Artisan Confirmation Required' &&
      (o.items || []).some(
        (i) =>
          i.artisanId === profile.id ||
          i.artisanName === profile.name ||
          myProductIdSet.has(i.productId)
      )
  );
  const activeAcceptedB2BOrders = orders.filter(
    (o) =>
      o.isB2B &&
      ['Confirmed', 'Production Confirmed', 'Preparing', 'Ready for Dispatch', 'Shipped', 'In Transit', 'Out for Delivery'].includes(o.status) &&
      (o.items || []).some(
        (i) =>
          i.artisanId === profile.id ||
          i.artisanName === profile.name ||
          myProductIdSet.has(i.productId)
      )
  );

  return (
    <div className="space-y-6">
      {/* B2B Wholesale Orders Waiting for Artisan Decision */}
      {(pendingB2BOrders.length > 0 || activeAcceptedB2BOrders.length > 0) && (
        <div className="p-5 sm:p-6 bg-gradient-to-br from-[#FAF6F0] to-white border-2 border-[#8B5E34]/40 rounded-3xl shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-[#244238] text-white flex items-center justify-center shrink-0">
                <Building2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold font-serif text-[#3E2723]">
                  {language === 'hi'
                    ? `B2B थोक खरीदार ऑर्डर अनुरोध (${pendingB2BOrders.length} निर्णय लंबित)`
                    : `B2B Wholesale Buyer Orders (${pendingB2BOrders.length} Awaiting Decision)`}
                </h3>
                <p className="text-xs text-[#6D5843]">
                  {language === 'hi'
                    ? 'चुनें कि आप B2B ऑर्डर स्वीकार करना चाहते हैं या अस्वीकार। स्वीकार करने के बाद मानक तैयारी और डिस्पैच प्रक्रिया शुरू होती है।'
                    : 'Choose whether to accept or reject incoming B2B wholesale orders. Accepted orders continue into the standard delivery and dispatch workflow.'}
                </p>
              </div>
            </div>

            {onOpenOrdersTab && (
              <button
                type="button"
                onClick={onOpenOrdersTab}
                className="px-3.5 py-2 text-xs font-bold text-[#8B5E34] bg-[#FAF9F7] hover:bg-[#F5F1EE] border border-[#E6D5C3] rounded-xl flex items-center gap-1.5 cursor-pointer"
              >
                <Truck className="w-3.5 h-3.5" />
                <span>{language === 'hi' ? 'डिस्पैच और डिलीवरी पर जाएं' : 'Open Dispatch & Delivery'}</span>
              </button>
            )}
          </div>

          {pendingB2BOrders.length > 0 && (
            <div className="space-y-3">
              {pendingB2BOrders.map((order) => (
                <div
                  key={order.id}
                  className="p-4 bg-white border border-[#E6D5C3] rounded-2xl flex flex-wrap items-center justify-between gap-4 text-xs"
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-[#8B5E34]">
                        {order.orderCode || order.id}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold text-[10px] border border-amber-200">
                        {language === 'hi' ? 'स्वीकृति या अस्वीकृति आवश्यक' : 'Accept or Reject Required'}
                      </span>
                      {order.b2bCompanyName && (
                        <span className="font-bold text-[#3E2723]">{order.b2bCompanyName}</span>
                      )}
                    </div>
                    <p className="text-[#3E2723] font-semibold">
                      {(order.items || [])
                        .map((i) => `${i.name} × ${i.qty}`)
                        .join(', ')}{' '}
                      · <span className="font-serif text-[#8B5E34]">₹{order.totalAmount.toLocaleString('en-IN')}</span>
                    </p>
                    {order.shippingDetails && (
                      <p className="text-[11px] text-[#8C7355]">
                        {order.shippingDetails.fullName} · {order.shippingDetails.city}, {order.shippingDetails.state} ({order.shippingDetails.pincode})
                      </p>
                    )}
                    {order.b2bRequirementNote && (
                      <p className="text-[11px] text-[#6D5843] italic">
                        "{order.b2bRequirementNote}"
                      </p>
                    )}
                  </div>

                  {onUpdateOrderStatus && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setRejectingB2BId(null);
                          setB2bRejectReason('');
                          onUpdateOrderStatus(
                            order.id,
                            'Confirmed',
                            order.courierPartner,
                            'Artisan accepted B2B wholesale order from Artisan Profile.'
                          );
                        }}
                        className="px-4 py-2 text-xs font-bold text-white bg-[#244238] hover:bg-[#1A3129] rounded-xl flex items-center gap-1.5 cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>{language === 'hi' ? 'ऑर्डर स्वीकार करें' : 'Accept Order'}</span>
                      </button>

                      {rejectingB2BId === order.id ? (
                        <div className="flex flex-wrap items-center gap-1.5 bg-red-50 border border-red-200 rounded-xl p-1.5">
                          <input
                            type="text"
                            value={b2bRejectReason}
                            onChange={(e) => setB2bRejectReason(e.target.value)}
                            placeholder={language === 'hi' ? 'अस्वीकृति कारण (वैकल्पिक)...' : 'Rejection reason (optional)...'}
                            className="px-2.5 py-1 text-xs bg-white border border-red-200 rounded-lg text-[#3E2723] w-44"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              onUpdateOrderStatus(
                                order.id,
                                'Rejected by Artisan',
                                order.courierPartner,
                                b2bRejectReason.trim() ||
                                  (language === 'hi'
                                    ? 'कारीगर द्वारा अस्वीकार किया गया।'
                                    : 'Declined by artisan workshop.')
                              );
                              setRejectingB2BId(null);
                              setB2bRejectReason('');
                            }}
                            className="px-3 py-1.5 text-xs font-bold text-white bg-red-700 hover:bg-red-800 rounded-lg cursor-pointer"
                          >
                            {language === 'hi' ? 'अस्वीकार करें' : 'Confirm Reject'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRejectingB2BId(null);
                              setB2bRejectReason('');
                            }}
                            className="px-2 py-1 text-xs text-[#6D5843] cursor-pointer"
                          >
                            {language === 'hi' ? 'रद्द' : 'Cancel'}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setRejectingB2BId(order.id);
                            setB2bRejectReason('');
                          }}
                          className="px-3.5 py-2 text-xs font-bold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-xl flex items-center gap-1.5 cursor-pointer"
                        >
                          <XCircle className="w-4 h-4" />
                          <span>{language === 'hi' ? 'ऑर्डर अस्वीकार करें' : 'Reject Order'}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {activeAcceptedB2BOrders.length > 0 && pendingB2BOrders.length === 0 && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2">
              <span>
                {language === 'hi'
                  ? `${activeAcceptedB2BOrders.length} स्वीकृत B2B ऑर्डर वर्तमान में तैयारी/डिस्पैच प्रक्रिया में हैं।`
                  : `${activeAcceptedB2BOrders.length} accepted B2B wholesale order(s) are active in your delivery & dispatch workflow.`}
              </span>
              {onOpenOrdersTab && (
                <button
                  type="button"
                  onClick={onOpenOrdersTab}
                  className="font-bold underline text-emerald-900 cursor-pointer"
                >
                  {language === 'hi' ? 'डिस्पैच स्थिति अपडेट करें →' : 'Manage Dispatch →'}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Sub-Tab Navigation Bar */}
      <div className="flex items-center gap-2 border-b border-[#E6D5C3] pb-1 overflow-x-auto">
        <button
          type="button"
          onClick={() => setProfileTab('report')}
          className={`flex items-center gap-2 px-5 py-3 text-xs font-bold border-b-2 transition-all cursor-pointer whitespace-nowrap ${
            profileTab === 'report'
              ? 'border-[#8B5E34] text-[#8B5E34]'
              : 'border-transparent text-[#8C7355] hover:text-[#3E2723]'
          }`}
        >
          <BarChart3 className="w-4 h-4" />
          <span>{language === 'hi' ? 'वार्षिक प्रभाव रिपोर्ट व प्रगति' : 'Annual Impact Report & Progress'}</span>
        </button>

        <button
          type="button"
          onClick={() => setProfileTab('details')}
          className={`flex items-center gap-2 px-5 py-3 text-xs font-bold border-b-2 transition-all cursor-pointer whitespace-nowrap ${
            profileTab === 'details'
              ? 'border-[#8B5E34] text-[#8B5E34]'
              : 'border-transparent text-[#8C7355] hover:text-[#3E2723]'
          }`}
        >
          <Edit3 className="w-4 h-4" />
          <span>{language === 'hi' ? 'कारीगर प्रोफ़ाइल विवरण व कहानी' : 'Artisan Profile Details & Story'}</span>
        </button>
      </div>

      {/* TAB 1: Annual Report & Progress Dashboard */}
      {profileTab === 'report' && (
        <ArtisanAnnualReport
          profile={formData}
          products={products}
          orders={orders}
          reviews={reviews}
          onEditProfile={() => setProfileTab('details')}
        />
      )}

      {/* TAB 2: Edit Profile Details */}
      {profileTab === 'details' && (
        <div className="p-6 sm:p-8 bg-white border border-[#E6D5C3] rounded-3xl shadow-xs space-y-6">
          <div className="flex items-center justify-between pb-4 border-b border-[#E6D5C3]">
            <div>
              <h2 className="text-xl font-bold font-serif text-[#3E2723]">
                {language === 'hi' ? 'कारीगर प्रोफ़ाइल एवं शिल्प विरासत' : 'Artisan Profile & Craft Lineage'}
              </h2>
              <p className="text-xs text-[#8C7355]">
                {language === 'hi'
                  ? 'आपकी सार्वजनिक प्रोफ़ाइल ग्राहकों को आपकी शिल्प विरासत से जुड़ने में मदद करती है।'
                  : 'Your public profile helps conscious buyers connect with your heritage story.'}
              </p>
            </div>
            {isSaved && (
              <span className="text-xs text-green-700 bg-green-50 border border-green-200 px-3 py-1 rounded-full flex items-center gap-1 font-bold">
                <Check className="w-3.5 h-3.5" /> {language === 'hi' ? 'बदलाव सहेजे गए' : 'Changes Saved'}
              </span>
            )}
          </div>

          {errorMsg && (
            <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Artisan Profile Photo Card */}
          <div className="p-4 bg-[#FAF9F7] border border-[#E6D5C3] rounded-2xl flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="relative group w-20 h-20 rounded-full border-2 border-[#8B5E34] overflow-hidden bg-white flex items-center justify-center shadow-xs">
                {formData.photo ? (
                  <img
                    src={formData.photo}
                    alt={formData.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <User className="w-10 h-10 text-[#8C7355]" />
                )}
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="absolute inset-0 bg-black/40 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                  title={language === 'hi' ? 'फोटो बदलें' : 'Change photo'}
                >
                  <Camera className="w-6 h-6" />
                </button>
              </div>

              <div>
                <h3 className="text-sm font-bold text-[#3E2723]">
                  {language === 'hi' ? 'कारीगर प्रोफ़ाइल फोटो' : 'Artisan Profile Photo'}
                </h3>
                <p className="text-[11px] text-[#8C7355]">
                  {language === 'hi'
                    ? 'अपना कारीगर चित्र जोड़ें या संपादित करें। यह खरीदारों को दिखाई देता है।'
                    : 'Add or edit your artisan portrait. Visible to craft collectors and buyers.'}
                </p>
                <div className="flex items-center gap-2 pt-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-3 py-1.5 bg-[#8B5E34] hover:bg-[#734B26] text-white rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{language === 'hi' ? 'फोटो अपलोड / बदलें' : 'Upload / Change Photo'}</span>
                  </button>
                  {formData.photo && (
                    <button
                      type="button"
                      onClick={() => setFormData((prev) => ({ ...prev, photo: undefined }))}
                      className="px-3 py-1.5 bg-red-50 text-red-700 hover:bg-red-100 border border-red-200 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{language === 'hi' ? 'हटाएं' : 'Remove'}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="font-bold text-[#3E2723] block mb-1">
                {language === 'hi' ? 'पूरा नाम *' : 'Full Name *'}
              </label>
              <input
                type="text"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                className="w-full p-2.5 bg-white border border-[#E6D5C3] rounded-xl text-[#3E2723] font-bold"
              />
            </div>

            <div>
              <label className="font-bold text-[#3E2723] block mb-1">
                {language === 'hi' ? 'मुख्य शिल्प विशेषज्ञता *' : 'Primary Craft Specialization *'}
              </label>
              <input
                type="text"
                value={formData.craft}
                onChange={(e) => setFormData({ ...formData, craft: e.target.value })}
                className="w-full p-2.5 bg-white border border-[#E6D5C3] rounded-xl text-[#3E2723]"
              />
            </div>

            <div>
              <label className="font-bold text-[#3E2723] block mb-1">
                {language === 'hi' ? 'गाँव / क्षेत्र एवं राज्य *' : 'Village / Region & State *'}
              </label>
              <input
                type="text"
                value={formData.location}
                onChange={(e) => setFormData({ ...formData, location: e.target.value })}
                className="w-full p-2.5 bg-white border border-[#E6D5C3] rounded-xl text-[#3E2723]"
              />
            </div>

            <div>
              <label className="font-bold text-[#3E2723] block mb-1">
                {language === 'hi'
                  ? 'शिल्प अनुभव के वर्ष * (गैर-ऋणात्मक)'
                  : 'Years of Craft Experience * (Non-negative)'}
              </label>
              <input
                type="number"
                min="0"
                step="1"
                value={formData.experienceYears}
                onChange={(e) => handleExperienceChange(e.target.value)}
                className="w-full p-2.5 bg-white border border-[#E6D5C3] rounded-xl text-[#3E2723] font-bold"
              />
              <p className="text-[10px] text-[#8C7355] mt-0.5">
                {language === 'hi'
                  ? 'शून्य या उससे अधिक होना चाहिए। यह आपकी पारंपरिक विरासत को दर्शाता है।'
                  : 'Must be 0 or higher. Represents your lineage experience.'}
              </p>
            </div>

            <div>
              <label className="font-bold text-[#3E2723] block mb-1">
                {language === 'hi'
                  ? 'फ़ोन नंबर (व्हाट्सएप ऑर्डर अलर्ट हेतु)'
                  : 'Phone Number (For WhatsApp Order Alerts)'}
              </label>
              <input
                type="tel"
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                className="w-full p-2.5 bg-white border border-[#E6D5C3] rounded-xl text-[#3E2723]"
              />
            </div>

            {/* UPI ID Section with View & Test Store QR Code button */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="font-bold text-[#3E2723] block">
                  {language === 'hi'
                    ? 'ग्राहक QR भुगतान हेतु UPI ID *'
                    : 'UPI ID for Direct Customer QR Payments *'}
                </label>
                <button
                  type="button"
                  onClick={() => setIsQrModalOpen(true)}
                  className="text-[11px] font-bold text-[#8B5E34] hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  <span>{language === 'hi' ? 'स्टोर QR देखें / जांचें' : 'View / Test Store QR'}</span>
                </button>
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={formData.upiId}
                  onChange={(e) => setFormData({ ...formData, upiId: e.target.value })}
                  placeholder="e.g. devji.vankar@okhdfcbank"
                  className="flex-1 p-2.5 bg-white border border-[#E6D5C3] rounded-xl font-mono text-[#8B5E34] font-bold"
                />
                <button
                  type="button"
                  onClick={() => setIsQrModalOpen(true)}
                  className="px-3 py-2 bg-[#FAF9F7] hover:bg-[#F5F1EE] border border-[#E6D5C3] rounded-xl font-bold text-[#3E2723] flex items-center gap-1 cursor-pointer"
                  title={language === 'hi' ? 'QR अनुभाग खोलें' : 'Open QR Section'}
                >
                  <QrCode className="w-4 h-4 text-[#8B5E34]" />
                  <span>QR</span>
                </button>
              </div>
              <p className="text-[10px] text-[#8C7355] mt-0.5">
                {language === 'hi'
                  ? 'UPI QR से प्राप्त ग्राहक भुगतान 0% शुल्क के साथ सीधे इस VPA में जमा होगा।'
                  : 'Customer payments from UPI QR scan will be credited directly to this VPA with 0% platform fee.'}
              </p>
            </div>

            {/* Artisan Biography & Heritage Story */}
            <div className="sm:col-span-2 space-y-2">
              <div className="flex items-center justify-between">
                <label className="font-bold text-[#3E2723] block">
                  {language === 'hi'
                    ? 'कारीगर जीवनी व शिल्प परंपरा (लिखित परिचय)'
                    : 'Artisan Biography & Craft Lineage (Written Overview)'}
                </label>
                <button
                  type="button"
                  onClick={() => setIsVoiceOpen(true)}
                  className="text-xs font-bold text-[#8B5E34] hover:text-[#734B26] flex items-center gap-1.5 cursor-pointer"
                >
                  <Mic className="w-3.5 h-3.5" />{' '}
                  {language === 'hi' ? 'AI वॉयस बायो सहायक' : 'AI Bio Assistant'}
                </button>
              </div>
              <textarea
                value={formData.bio}
                onChange={(e) => setFormData({ ...formData, bio: e.target.value })}
                rows={3}
                placeholder={
                  language === 'hi'
                    ? 'खरीदारों को अपनी पारिवारिक परंपराओं, कच्चे माल, करघे और तकनीकों के बारे में बताएं...'
                    : 'Tell buyers about your family traditions, raw materials, looms, and techniques...'
                }
                className="w-full p-3 bg-white border border-[#E6D5C3] rounded-xl text-xs leading-relaxed text-[#3E2723]"
              />
            </div>

            {/* DEDICATED ARTISAN VOICE STORY SECTION */}
            <div className="sm:col-span-2 p-5 bg-[#FAF9F7] border border-[#E6D5C3] rounded-2xl space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6D5C3] pb-3">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-[#8B5E34] text-white flex items-center justify-center shadow-xs">
                    <Volume2 className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-xs font-bold text-[#3E2723]">
                      {language === 'hi'
                        ? 'कारीगर मौखिक शिल्प गाथा (Voice Story)'
                        : 'Artisan Oral Voice Story (कारीगर मौखिक शिल्प गाथा)'}
                    </h3>
                    <p className="text-[11px] text-[#8C7355]">
                      {language === 'hi'
                        ? 'अपनी क्षेत्रीय भाषा में खरीदारों के लिए कहानी रिकॉर्ड करें या सुनाएं।'
                        : 'Recorded in your own voice or narrated for craft buyers in your regional language.'}
                    </p>
                  </div>
                </div>

                {/* Voice Story Language Selector */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[11px] font-bold text-[#3E2723]">
                    {language === 'hi' ? 'कहानी की भाषा:' : 'Story Language:'}
                  </span>
                  {[
                    { code: 'hi', label: 'हिन्दी' },
                    { code: 'gu', label: 'ગુજરાતી' },
                    { code: 'mr', label: 'मराठी' },
                    { code: 'bn', label: 'বাংলা' },
                    { code: 'ta', label: 'தமிழ்' },
                    { code: 'te', label: 'తెలుగు' },
                    { code: 'en', label: 'English' },
                  ].map((l) => (
                    <button
                      key={l.code}
                      type="button"
                      onClick={() =>
                        setFormData((prev) => ({ ...prev, voiceStoryLanguage: l.code }))
                      }
                      className={`px-2 py-0.5 rounded-md text-[11px] font-bold transition-all ${
                        (formData.voiceStoryLanguage || 'hi') === l.code
                          ? 'bg-[#8B5E34] text-white'
                          : 'bg-white text-[#6D5843] border border-[#E6D5C3] hover:bg-[#F5F1EE]'
                      }`}
                    >
                      {l.label}
                    </button>
                  ))}
                </div>
              </div>

              <textarea
                value={formData.story || ''}
                onChange={(e) => setFormData({ ...formData, story: e.target.value })}
                rows={3}
                placeholder={
                  language === 'hi'
                    ? 'अपनी शिल्प यात्रा, पैतृक तकनीकों और प्रेरणा की कहानी लिखें या बोलकर दर्ज करें...'
                    : 'Enter or dictate the spoken story of your craft journey, ancestral techniques, and inspiration...'
                }
                className="w-full p-3 bg-white border border-[#E6D5C3] rounded-xl text-xs leading-relaxed text-[#3E2723]"
              />

              <div className="flex items-center justify-between gap-3 flex-wrap pt-1">
                <div className="flex items-center gap-2">
                  {/* Dictate Button */}
                  <button
                    type="button"
                    disabled={isTranscribingStory}
                    onClick={handleToggleRecordVoiceStory}
                    className={`px-3.5 py-2 text-xs font-bold rounded-xl flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-60 ${
                      isRecordingVoiceStory
                        ? 'bg-red-600 text-white animate-pulse'
                        : 'bg-white border border-[#E6D5C3] text-[#3E2723] hover:bg-[#F5F1EE]'
                    }`}
                  >
                    {isTranscribingStory ? (
                      <Loader2 className="w-4 h-4 animate-spin text-[#8B5E34]" />
                    ) : (
                      <Mic className={`w-4 h-4 ${isRecordingVoiceStory ? 'text-white' : 'text-[#8B5E34]'}`} />
                    )}
                    <span>
                      {isTranscribingStory
                        ? language === 'hi'
                          ? 'टेक्स्ट में बदला जा रहा है...'
                          : 'Transcribing...'
                        : isRecordingVoiceStory
                        ? language === 'hi'
                          ? 'सुन रहे हैं... रोकने के लिए दबाएं'
                          : 'Listening... Tap to Stop'
                        : language === 'hi'
                        ? 'आवाज़ से बोलकर लिखें'
                        : 'Dictate with Voice'}
                    </span>
                  </button>

                  {/* Play Voice Story Button */}
                  <button
                    type="button"
                    onClick={handleTogglePlayVoiceStory}
                    className={`px-4 py-2 text-xs font-bold text-white rounded-xl flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer ${
                      isPlayingVoiceStory
                        ? 'bg-[#3E2723] ring-2 ring-[#8B5E34]'
                        : 'bg-[#8B5E34] hover:bg-[#734B26]'
                    }`}
                  >
                    {isPlayingVoiceStory ? (
                      <>
                        <Square className="w-3.5 h-3.5" />
                        <span>{language === 'hi' ? 'कहानी रोकें' : 'Stop Voice Story'}</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5" />
                        <span>{language === 'hi' ? 'वॉयस स्टोरी सुनें' : 'Listen to Voice Story'}</span>
                      </>
                    )}
                  </button>
                </div>

                {isPlayingVoiceStory && (
                  <div className="flex items-center gap-1">
                    <span className="w-1 h-3 bg-[#8B5E34] animate-pulse rounded-full" />
                    <span className="w-1 h-5 bg-[#8B5E34] animate-pulse delay-75 rounded-full" />
                    <span className="w-1 h-2 bg-[#8B5E34] animate-pulse delay-150 rounded-full" />
                    <span className="w-1 h-4 bg-[#8B5E34] animate-pulse delay-100 rounded-full" />
                    <span className="text-[11px] font-bold text-[#8B5E34] ml-1">
                      {language === 'hi' ? 'कहानी चल रही है' : 'Playing narration'}
                    </span>
                  </div>
                )}
              </div>

              {/* Non-Destructive Oral Story Translation Controls & Preview */}
              <div className="pt-3 border-t border-[#E6D5C3] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[11px] font-bold text-[#3E2723]">
                      {language === 'hi' ? 'कहानी का अनुवाद करें:' : 'Translate Story to:'}
                    </span>
                    <select
                      value={storyTranslateTarget}
                      onChange={(e) => {
                        const nextLang = e.target.value;
                        stopStoryAudioPlayback();
                        setStoryTranslateTarget(nextLang);
                        setStoryTranslateError(null);
                        setStoryAudioNotice(null);
                        if (formData.translatedStoryLanguage && formData.translatedStoryLanguage !== nextLang) {
                          setFormData((prev) => ({
                            ...prev,
                            translatedStory: '',
                            translatedStoryLanguage: undefined,
                          }));
                        }
                      }}
                      className="px-2.5 py-1 bg-white border border-[#E6D5C3] rounded-lg text-[11px] font-semibold text-[#3E2723]"
                    >
                      {STORY_TRANSLATE_TARGETS.map((tgt) => (
                        <option key={tgt.code} value={tgt.code}>
                          {tgt.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={handleTranslateOralStory}
                      disabled={isTranslatingStory || !(formData.story || '').trim()}
                      className="px-3 py-1.5 bg-white hover:bg-[#F5F1EE] border border-[#8B5E34]/50 text-[#8B5E34] rounded-xl text-[11px] font-bold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    >
                      {isTranslatingStory ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {isTranslatingStory
                          ? language === 'hi'
                            ? 'अनुवाद हो रहा है...'
                            : 'Translating...'
                          : language === 'hi'
                          ? 'कहानी का अनुवाद करें (मूल सुरक्षित रखें)'
                          : 'Translate Story (Keep Original)'}
                      </span>
                    </button>
                  </div>
                </div>

                {storyTranslateError && (
                  <p className="text-[11px] text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2 flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{storyTranslateError}</span>
                  </p>
                )}

                {storyAudioNotice && (
                  <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 flex items-center gap-1.5">
                    <Volume2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{storyAudioNotice}</span>
                  </p>
                )}

                {formData.translatedStory && (
                  <div className="p-3.5 bg-white border border-[#E6D5C3] rounded-xl space-y-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-[11px] font-bold text-[#8B5E34]">
                        {language === 'hi' ? 'अनुवादित कहानी पूर्वावलोकन (' : 'Translated Story Preview ('}
                        {STORY_TRANSLATE_TARGETS.find(
                          (x) => x.code === (formData.translatedStoryLanguage || storyTranslateTarget)
                        )?.label || formData.translatedStoryLanguage}
                        )
                      </span>
                      <button
                        type="button"
                        onClick={handleTogglePlayTranslatedStory}
                        className="px-3 py-1 bg-[#8B5E34] hover:bg-[#734B26] text-white rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                      >
                        {isPlayingTranslatedStory ? (
                          <>
                            <Square className="w-3 h-3" /> {language === 'hi' ? 'ऑडियो रोकें' : 'Stop Audio'}
                          </>
                        ) : (
                          <>
                            <Play className="w-3 h-3" />{' '}
                            {language === 'hi' ? 'अनुवादित कहानी सुनें' : 'Play Translated Story'}
                          </>
                        )}
                      </button>
                    </div>
                    <textarea
                      rows={2}
                      value={formData.translatedStory}
                      onChange={(e) =>
                        setFormData((prev) => ({ ...prev, translatedStory: e.target.value }))
                      }
                      className="w-full p-2.5 bg-[#FAF9F7] border border-[#E6D5C3] rounded-lg text-xs text-[#3E2723]"
                    />
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-[#E6D5C3] flex items-center justify-between">
            <button
              type="button"
              onClick={() => setIsQrModalOpen(true)}
              className="px-4 py-2 text-xs font-semibold text-[#8B5E34] bg-[#FAF9F7] hover:bg-[#F5F1EE] border border-[#E6D5C3] rounded-xl flex items-center gap-1.5 cursor-pointer"
            >
              <QrCode className="w-4 h-4" />
              <span>{language === 'hi' ? 'स्टोर UPI QR कोड देखें' : 'Inspect Store UPI QR Code'}</span>
            </button>

            <button
              type="button"
              onClick={handleSave}
              className="px-6 py-2.5 text-xs font-bold text-white bg-[#8B5E34] hover:bg-[#734B26] rounded-xl shadow-xs cursor-pointer"
            >
              {language === 'hi' ? 'कारीगर प्रोफ़ाइल सहेजें' : 'Save Artisan Profile'}
            </button>
          </div>
        </div>
      )}

      {/* DEDICATED ARTISAN STORE UPI QR CODE SECTION MODAL */}
      {isQrModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#3E2723]/60 backdrop-blur-xs">
          <div className="w-full max-w-md overflow-hidden bg-white border border-[#E6D5C3] rounded-3xl shadow-2xl animate-in fade-in zoom-in-95 duration-200 flex flex-col max-h-[92vh]">
            {/* Header with Exit */}
            <div className="px-6 py-4 bg-[#F5F1EE] border-b border-[#E6D5C3] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="flex items-center justify-center w-9 h-9 rounded-xl bg-[#8B5E34] text-white shadow-xs">
                  <QrCode className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold font-serif text-[#3E2723]">
                    {language === 'hi' ? 'कारीगर स्टोर डायरेक्ट UPI QR कोड' : 'Artisan Store Direct UPI QR Code'}
                  </h3>
                  <p className="text-xs text-[#8C7355]">
                    {language === 'hi' ? `जुड़ा खाता: ${formData.name}` : `Linked to: ${formData.name}`}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsQrModalOpen(false)}
                aria-label="Exit QR section"
                className="text-[#8C7355] hover:text-[#3E2723] p-1.5 rounded-lg hover:bg-black/5 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* QR Content */}
            <div className="p-6 space-y-4 overflow-y-auto">
              <div className="p-3 bg-[#FAF9F7] border border-[#E6D5C3] rounded-2xl text-center">
                <span className="text-xs text-[#8C7355] block">
                  {language === 'hi' ? 'सीधा लाभार्थी खाता' : 'Direct Beneficiary Account'}
                </span>
                <span className="text-sm font-bold font-mono text-[#8B5E34]">
                  {formData.upiId || (language === 'hi' ? 'कोई UPI ID सेट नहीं' : 'No UPI ID Set')}
                </span>
              </div>

              {/* QR Error Banner */}
              {qrStatus === 'error' && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-900 space-y-2">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>
                      {qrError ||
                        (language === 'hi'
                          ? 'QR कोड रीफ्रेश बाधित हुआ।'
                          : 'QR code refresh was interrupted.')}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleGenerateOrRefreshQr}
                    className="px-3 py-1 bg-[#8B5E34] text-white font-bold rounded-lg hover:bg-[#734B26] transition-colors cursor-pointer"
                  >
                    {language === 'hi' ? '🔄 पुनः QR बनाएं' : '🔄 Retry QR Generation'}
                  </button>
                </div>
              )}

              {/* QR Code Container */}
              <div className="flex flex-col items-center justify-center p-5 bg-white border-2 border-dashed border-[#A68B6D]/50 rounded-2xl shadow-xs">
                {qrStatus === 'generating' ? (
                  <div className="w-44 h-44 flex flex-col items-center justify-center space-y-3 bg-[#FAF9F7] rounded-xl border border-[#E6D5C3]">
                    <RefreshCw className="w-8 h-8 text-[#8B5E34] animate-spin" />
                    <span className="text-xs font-semibold text-[#8C7355]">
                      {language === 'hi' ? 'QR बन रहा है...' : 'Generating QR...'}
                    </span>
                  </div>
                ) : (
                  <div key={qrKey} className="relative p-3 bg-white border border-[#E6D5C3] rounded-xl shadow-xs">
                    <svg viewBox="0 0 160 160" className="w-44 h-44" fill="none">
                      <rect width="160" height="160" fill="white" />
                      <rect x="10" y="10" width="38" height="38" fill="#3E2723" rx="6" />
                      <rect x="16" y="16" width="26" height="26" fill="white" rx="3" />
                      <rect x="22" y="22" width="14" height="14" fill="#8B5E34" rx="2" />

                      <rect x="112" y="10" width="38" height="38" fill="#3E2723" rx="6" />
                      <rect x="118" y="16" width="26" height="26" fill="white" rx="3" />
                      <rect x="124" y="22" width="14" height="14" fill="#8B5E34" rx="2" />

                      <rect x="10" y="112" width="38" height="38" fill="#3E2723" rx="6" />
                      <rect x="16" y="118" width="26" height="26" fill="white" rx="3" />
                      <rect x="22" y="124" width="14" height="14" fill="#8B5E34" rx="2" />

                      <path
                        d="M56 12h6v6h-6zM68 12h12v6H68zM86 12h6v6h-6zM98 12h6v6h-6zM56 24h12v6H56zM74 24h6v6h-6zM86 24h18v6H86zM56 36h6v12h-6zM68 36h12v6H68zM86 42h6v6h-6zM98 36h6v12h-6zM12 56h18v6H12zM36 56h6v6h-6zM48 56h6v6h-6zM60 56h12v6H60zM78 56h6v12h-6zM90 56h18v6H90zM114 56h6v6h-6zM126 56h18v6h-18zM12 68h6v6h-6zM24 68h18v6H24zM48 68h6v12h-6zM60 68h6v6h-6zM72 68h18v6H72zM96 68h6v6h-6zM108 68h12v6h-12zM126 68h6v18h-6zM138 68h12v6h-12zM12 80h12v6H12zM30 80h6v6h-6zM60 80h12v6H60zM84 80h18v6H84zM108 80h6v6h-6zM120 80h6v6h-6zM138 80h12v6h-12zM12 92h6v6h-6zM24 92h18v6H24zM48 92h6v6h-6zM60 92h6v12h-6zM72 92h18v6H72zM96 92h12v6H96zM114 92h6v6h-6zM126 92h18v6h-18zM56 104h12v6H56zM74 104h6v6h-6zM86 104h12v6H86zM104 104h6v6h-6zM114 104h18v6h-18zM138 104h12v6h-12zM56 116h6v6h-6zM68 116h18v6H68zM92 116h6v18h-6zM104 116h12v6h-12zM122 116h6v6h-6zM134 116h12v6h-12zM56 128h18v6H56zM80 128h6v6h-6zM104 128h6v6h-6zM116 128h18v6h-18zM56 140h6v6h-6zM68 140h12v6H68zM86 140h6v6h-6zM98 140h12v6H98zM116 140h6v6h-6zM128 140h18v6h-18z"
                        fill="#3E2723"
                      />
                      <circle cx="80" cy="80" r="16" fill="white" stroke="#8B5E34" strokeWidth="2" />
                      <text x="80" y="84" textAnchor="middle" fontSize="7" fontWeight="bold" fill="#3E2723">
                        UPI
                      </text>
                    </svg>
                  </div>
                )}

                <div className="flex items-center gap-2 mt-3">
                  <span className="text-xs font-mono font-bold text-[#3E2723] bg-[#FAF9F7] px-2.5 py-1 rounded-lg border border-[#E6D5C3]">
                    {formData.upiId}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyUpi}
                    className="p-1.5 text-[#8C7355] hover:text-[#8B5E34] bg-[#FAF9F7] hover:bg-[#F5F1EE] border border-[#E6D5C3] rounded-lg transition-colors cursor-pointer"
                    title={language === 'hi' ? 'UPI ID कॉपी करें' : 'Copy UPI ID'}
                  >
                    {qrCopied ? <Check className="w-4 h-4 text-green-600" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>

                <div className="flex items-center justify-between w-full mt-2 pt-2 border-t border-[#E6D5C3]/60 text-[11px] text-[#8C7355]">
                  <span>{language === 'hi' ? 'प्रत्यक्ष कारीगर निपटान' : 'Direct Artisan Settlement'}</span>
                  <button
                    type="button"
                    disabled={qrStatus === 'generating'}
                    onClick={handleGenerateOrRefreshQr}
                    className="font-bold text-[#8B5E34] hover:underline flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3 h-3 ${qrStatus === 'generating' ? 'animate-spin' : ''}`} />
                    <span>{language === 'hi' ? 'पुनः QR बनाएं' : 'Regenerate QR'}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Bottom Controls: Previous, Exit, Next */}
            <div className="px-6 py-4 bg-[#FAF9F7] border-t border-[#E6D5C3] flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2">
                {/* QR section -> Previous */}
                <button
                  type="button"
                  onClick={() => setIsQrModalOpen(false)}
                  className="px-3.5 py-2 text-xs font-semibold text-[#6D5843] hover:text-[#3E2723] hover:bg-white rounded-xl border border-transparent hover:border-[#E6D5C3] transition-all flex items-center gap-1 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>{language === 'hi' ? 'पिछला' : 'Previous'}</span>
                </button>

                {/* QR section -> Exit */}
                <button
                  type="button"
                  onClick={() => setIsQrModalOpen(false)}
                  className="px-3.5 py-2 text-xs font-semibold text-[#8C7355] hover:text-[#3E2723] transition-colors cursor-pointer"
                >
                  {language === 'hi' ? 'बाहर निकलें' : 'Exit'}
                </button>
              </div>

              {/* QR section -> Next / Continue */}
              <button
                type="button"
                onClick={() => {
                  setIsQrModalOpen(false);
                  handleSave();
                }}
                className="px-5 py-2 text-xs font-bold text-white bg-[#8B5E34] hover:bg-[#734B26] rounded-xl shadow-xs flex items-center gap-1.5 cursor-pointer"
              >
                <span>{language === 'hi' ? 'सहेजें व आगे बढ़ें' : 'Save & Continue'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Voice Recorder Modal */}
      <VoiceRecorderModal
        isOpen={isVoiceOpen}
        onClose={() => setIsVoiceOpen(false)}
        initialText={formData.bio}
        onTranscriptComplete={(text) => {
          setFormData({ ...formData, bio: text });
          setIsVoiceOpen(false);
        }}
      />
    </div>
  );
};
