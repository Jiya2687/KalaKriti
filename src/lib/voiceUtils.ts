export interface SupportedVoiceLanguage {
  code: string; // Canonical BCP-47 tag (e.g. 'hi-IN')
  shortCode: 'hi' | 'en' | 'gu' | 'mr' | 'bn' | 'ta' | 'te';
  name: string; // Native + English display name
  short: string; // English short name
  hindiName: string; // Hindi short name
}

export const SUPPORTED_VOICE_LANGUAGES: SupportedVoiceLanguage[] = [
  { code: 'hi-IN', shortCode: 'hi', name: 'हिन्दी (Hindi)', short: 'Hindi', hindiName: 'हिन्दी' },
  { code: 'en-IN', shortCode: 'en', name: 'English (India)', short: 'English', hindiName: 'अंग्रेज़ी' },
  { code: 'gu-IN', shortCode: 'gu', name: 'ગુજરાતી (Gujarati)', short: 'Gujarati', hindiName: 'गुजराती' },
  { code: 'mr-IN', shortCode: 'mr', name: 'मराठी (Marathi)', short: 'Marathi', hindiName: 'मराठी' },
  { code: 'bn-IN', shortCode: 'bn', name: 'বাংলা (Bengali)', short: 'Bengali', hindiName: 'बंगाली' },
  { code: 'ta-IN', shortCode: 'ta', name: 'தமிழ் (Tamil)', short: 'Tamil', hindiName: 'तमिल' },
  { code: 'te-IN', shortCode: 'te', name: 'తెలుగు (Telugu)', short: 'Telugu', hindiName: 'तेलुगु' },
];

const SHORT_TO_ISO: Record<string, string> = {
  hi: 'hi-IN',
  'hi-in': 'hi-IN',
  en: 'en-IN',
  'en-in': 'en-IN',
  'en-us': 'en-IN',
  'en-gb': 'en-IN',
  gu: 'gu-IN',
  'gu-in': 'gu-IN',
  mr: 'mr-IN',
  'mr-in': 'mr-IN',
  bn: 'bn-IN',
  'bn-in': 'bn-IN',
  ta: 'ta-IN',
  'ta-in': 'ta-IN',
  te: 'te-IN',
  'te-in': 'te-IN',
};

const SCRIPT_REGEX_BY_ISO: Record<string, RegExp> = {
  'hi-IN': /[\u0900-\u097F]/,
  'mr-IN': /[\u0900-\u097F]/,
  'gu-IN': /[\u0A80-\u0AFF]/,
  'bn-IN': /[\u0980-\u09FF]/,
  'ta-IN': /[\u0B80-\u0BFF]/,
  'te-IN': /[\u0C00-\u0C7F]/,
  'en-IN': /[A-Za-z]/,
};

export function normalizeVoiceLangCode(code?: string): string | null {
  if (!code || typeof code !== 'string') return null;
  return SHORT_TO_ISO[code.trim().toLowerCase()] || null;
}

export function getVoiceLanguageMeta(code?: string): SupportedVoiceLanguage | undefined {
  const canonical = normalizeVoiceLangCode(code);
  if (!canonical) return undefined;
  return SUPPORTED_VOICE_LANGUAGES.find((l) => l.code === canonical);
}

export function matchesExpectedTargetScript(text: string, targetCode: string): boolean {
  const canonical = normalizeVoiceLangCode(targetCode);
  if (!canonical) return false;
  const regex = SCRIPT_REGEX_BY_ISO[canonical];
  return regex ? regex.test(text) : true;
}

export function getBrowserVoicesAsync(timeoutMs = 700): Promise<SpeechSynthesisVoice[]> {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return Promise.resolve([]);
  }
  const existing = window.speechSynthesis.getVoices();
  if (existing.length > 0) {
    return Promise.resolve(existing);
  }
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.speechSynthesis.removeEventListener?.('voiceschanged', finish);
      resolve(window.speechSynthesis.getVoices());
    };
    window.speechSynthesis.addEventListener?.('voiceschanged', finish);
    setTimeout(finish, timeoutMs);
  });
}

export interface AudioPlaybackController {
  pause: () => void;
  resume: () => void;
  stop: () => void;
}

export interface PlayVoiceAudioOptions {
  text: string;
  targetLang: string;
  uiLanguage: 'en' | 'hi';
  onStart?: () => void;
  onPause?: () => void;
  onResume?: () => void;
  onEnd?: () => void;
  onNotice?: (msg: string | null) => void;
  onError?: (msg: string) => void;
}

export async function playTargetLanguageAudio(
  opts: PlayVoiceAudioOptions
): Promise<AudioPlaybackController | null> {
  const cleanText = String(opts.text || '').trim();
  const canonicalLang = normalizeVoiceLangCode(opts.targetLang);
  const langMeta = getVoiceLanguageMeta(canonicalLang || opts.targetLang);
  const isHi = opts.uiLanguage === 'hi';

  if (!cleanText) {
    opts.onError?.(
      isHi ? 'सुनाने के लिए कोई पाठ उपलब्ध नहीं है।' : 'No text available to speak.'
    );
    return null;
  }

  if (!canonicalLang) {
    opts.onError?.(
      isHi
        ? `असमर्थित ऑडियो भाषा कोड: ${opts.targetLang}`
        : `Unsupported audio language code: ${opts.targetLang}`
    );
    return null;
  }

  // 1. Try server-side Gemini neural TTS first (supports all 7 Indian languages cleanly)
  try {
    const res = await fetch('/api/gemini/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: cleanText, targetLang: canonicalLang }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.audioBase64) {
      const mime = data.mimeType || 'audio/wav';
      const audio = new Audio(`data:${mime};base64,${data.audioBase64}`);
      let stopped = false;

      audio.onplay = () => {
        if (!stopped) opts.onStart?.();
      };
      audio.onpause = () => {
        if (!stopped && !audio.ended) opts.onPause?.();
      };
      audio.onended = () => {
        if (!stopped) opts.onEnd?.();
      };
      audio.onerror = () => {
        if (!stopped) {
          opts.onError?.(
            isHi
              ? 'जेनरेट किया गया ऑडियो चलाने में समस्या आई।'
              : 'Failed to play generated audio.'
          );
          opts.onEnd?.();
        }
      };

      opts.onNotice?.(null);
      await audio.play();

      return {
        pause: () => {
          if (!stopped) audio.pause();
        },
        resume: () => {
          if (!stopped) {
            void audio.play().then(() => opts.onResume?.()).catch(() => {});
          }
        },
        stop: () => {
          stopped = true;
          audio.pause();
          audio.currentTime = 0;
          opts.onEnd?.();
        },
      };
    }
  } catch {
    // Fall back cleanly to browser Web Speech Synthesis
  }

  // 2. Fallback to browser Web Speech Synthesis
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    opts.onError?.(
      isHi
        ? 'इस ब्राउज़र में ध्वनि प्लेबैक समर्थित नहीं है और सर्वर TTS उपलब्ध नहीं है।'
        : 'Speech playback is not supported in this browser and server TTS is unavailable.'
    );
    return null;
  }

  window.speechSynthesis.cancel();
  const voices = await getBrowserVoicesAsync();
  const langPrefix = canonicalLang.split('-')[0].toLowerCase();
  const matchedVoice =
    voices.find((v) => v.lang.toLowerCase() === canonicalLang.toLowerCase()) ||
    voices.find((v) => v.lang.toLowerCase().startsWith(langPrefix));

  const targetDisplay = langMeta
    ? isHi
      ? langMeta.hindiName
      : langMeta.short
    : canonicalLang;

  if (!matchedVoice) {
    opts.onNotice?.(
      isHi
        ? `इस डिवाइस पर मूल ${targetDisplay} आवाज़ उपलब्ध नहीं है; ब्राउज़र फ़ॉलबैक से चलाया जा रहा है। सर्वोत्तम क्षेत्रीय आवाज़ के लिए GEMINI_API_KEY सेट करें।`
        : `No native ${targetDisplay} system voice installed on this device; using browser fallback. Configure GEMINI_API_KEY for native regional voice synthesis.`
    );
  } else {
    opts.onNotice?.(null);
  }

  let stopped = false;
  const utterance = new SpeechSynthesisUtterance(cleanText);
  utterance.lang = canonicalLang;
  if (matchedVoice) utterance.voice = matchedVoice;
  utterance.rate = 0.95;

  utterance.onstart = () => {
    if (!stopped) opts.onStart?.();
  };
  utterance.onend = () => {
    if (!stopped) opts.onEnd?.();
  };
  utterance.onerror = () => {
    if (!stopped) {
      opts.onError?.(
        isHi
          ? `${targetDisplay} के लिए इस डिवाइस पर ऑडियो प्लेबैक बाधित या अनुपलब्ध है।`
          : `Audio playback interrupted or unavailable for ${targetDisplay} on this device.`
      );
      opts.onEnd?.();
    }
  };

  window.speechSynthesis.speak(utterance);

  return {
    pause: () => {
      if (!stopped && 'speechSynthesis' in window) {
        window.speechSynthesis.pause();
        opts.onPause?.();
      }
    },
    resume: () => {
      if (!stopped && 'speechSynthesis' in window) {
        window.speechSynthesis.resume();
        opts.onResume?.();
      }
    },
    stop: () => {
      stopped = true;
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      opts.onEnd?.();
    },
  };
}

export async function transcribeRecordedAudioBlob(
  blob: Blob,
  sourceLang: string,
  uiLanguage: 'en' | 'hi'
): Promise<{ ok: true; transcript: string } | { ok: false; emptySpeech?: boolean; error: string }> {
  const isHi = uiLanguage === 'hi';
  if (!blob || blob.size < 250) {
    return {
      ok: false,
      emptySpeech: true,
      error: isHi
        ? 'कोई आवाज़ रिकॉर्ड नहीं हुई। कृपया माइक के पास स्पष्ट रूप से बोलें।'
        : 'No speech was captured in the recording. Please speak clearly into the microphone.',
    };
  }

  const audioBase64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Failed to read recorded audio.'));
    };
    reader.onerror = () => reject(new Error('Failed to read recorded audio.'));
    reader.readAsDataURL(blob);
  });

  const canonicalSource = normalizeVoiceLangCode(sourceLang) || 'auto';
  const res = await fetch('/api/gemini/transcribe-voice', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      audioBase64,
      mimeType: blob.type || 'audio/webm',
      sourceLang: canonicalSource,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.transcript) {
    return {
      ok: false,
      emptySpeech: Boolean(data.emptySpeech),
      error:
        data.error ||
        (isHi
          ? 'रिकॉर्ड किए गए ऑडियो को टेक्स्ट में नहीं बदला जा सका।'
          : 'Could not transcribe recorded audio.'),
    };
  }
  return { ok: true, transcript: String(data.transcript).trim() };
}
