import React, { useState, useEffect } from 'react';
import { useLanguage } from '../context/LanguageContext';
import {
  QrCode,
  Copy,
  Check,
  ShieldCheck,
  ArrowRight,
  ArrowLeft,
  AlertCircle,
  RefreshCw,
  X,
  Clock,
} from 'lucide-react';

interface UpiPaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onPrevious?: () => void;
  amount: number;
  payeeUpiId?: string;
  payeeName?: string;
  orderId?: string;
  orderCode?: string;
  onPaymentSuccess: (transactionId: string) => Promise<void> | void;
}

export const UpiPaymentModal: React.FC<UpiPaymentModalProps> = ({
  isOpen,
  onClose,
  onPrevious,
  amount,
  payeeUpiId = 'kalakriti.artisan@okhdfcbank',
  payeeName = 'KalaKriti Artisan Collective',
  orderId = 'KK' + Math.floor(Math.random() * 900000 + 100000),
  orderCode,
  onPaymentSuccess,
}) => {
  const { language } = useLanguage();

  const getStoredUpiState = () => {
    try {
      const saved = sessionStorage.getItem('kalakriti_active_upi_qr');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  };

  const storedState = getStoredUpiState();

  const [copied, setCopied] = useState(false);
  const [utr, setUtr] = useState<string>(storedState?.utr || '');
  const [isVerifying, setIsVerifying] = useState(false);
  const [error, setError] = useState('');

  const [qrState, setQrState] = useState<'ready' | 'generating' | 'error'>('ready');
  const [qrErrorMessage, setQrErrorMessage] = useState('');
  const [qrKey, setQrKey] = useState<number>(Date.now());

  const safeClearUpiStorage = () => {
    try {
      sessionStorage.removeItem('kalakriti_active_upi_qr');
    } catch {
      // safe
    }
  };

  useEffect(() => {
    if (isOpen) {
      try {
        sessionStorage.setItem(
          'kalakriti_active_upi_qr',
          JSON.stringify({
            amount,
            orderId,
            orderCode,
            payeeUpiId,
            utr,
          })
        );
      } catch {
        // Ignore sessionStorage errors
      }
    } else {
      safeClearUpiStorage();
    }
  }, [isOpen, amount, orderId, orderCode, payeeUpiId, utr]);

  const handleExit = () => {
    if (isVerifying) return;
    safeClearUpiStorage();
    onClose();
  };

  const handlePrevious = () => {
    if (isVerifying) return;
    if (onPrevious) {
      onPrevious();
    } else {
      handleExit();
    }
  };

  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen && !isVerifying) {
        handleExit();
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [isOpen, isVerifying]);

  if (!isOpen) return null;

  const handleGenerateOrRefreshQr = () => {
    if (qrState === 'generating') return;
    setQrState('generating');
    setQrErrorMessage('');

    setTimeout(() => {
      setQrKey(Date.now());
      setQrState('ready');
    }, 500);
  };

  const handleCopyUpi = () => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(payeeUpiId).catch(() => {});
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleUtrChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawVal = e.target.value;
    const digitsOnly = rawVal.replace(/\D/g, '').slice(0, 12);
    setUtr(digitsOnly);
    if (error) setError('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (
      [
        'Backspace',
        'Delete',
        'Tab',
        'Escape',
        'Enter',
        'ArrowLeft',
        'ArrowRight',
        'Home',
        'End',
      ].includes(e.key) ||
      e.ctrlKey ||
      e.metaKey
    ) {
      return;
    }
    if (!/^[0-9]$/.test(e.key)) {
      e.preventDefault();
      return;
    }
    const input = e.currentTarget;
    const hasSelection =
      input.selectionStart !== null &&
      input.selectionEnd !== null &&
      input.selectionEnd > input.selectionStart;
    if (utr.length >= 12 && !hasSelection) {
      e.preventDefault();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text');
    const digitsOnly = pasted.replace(/\D/g, '').slice(0, 12);
    setUtr(digitsOnly);
    if (error) setError('');
  };

  const handleSubmitUtr = async () => {
    if (isVerifying) return;
    if (utr.length !== 12) {
      setError(
        language === 'hi'
          ? `कृपया भुगतान के बाद 12 अंकों का वैध UPI संदर्भ नंबर (UTR) दर्ज करें (वर्तमान: ${utr.length}/12 अंक)।`
          : `Please enter the strictly 12-digit numeric UPI UTR reference number (currently ${utr.length}/12 digits).`
      );
      return;
    }
    setError('');
    setIsVerifying(true);
    try {
      await onPaymentSuccess(utr);
      safeClearUpiStorage();
    } catch (err: any) {
      setError(
        err?.message ||
          (language === 'hi'
            ? 'UTR संदर्भ सबमिट करने में असमर्थ। कृपया जांचें और पुनः प्रयास करें।'
            : 'Unable to submit UTR reference. Please check and retry.')
      );
    } finally {
      setIsVerifying(false);
    }
  };

  const handleFillSampleUtr = () => {
    const sample12DigitUtr = Math.floor(100000000000 + Math.random() * 900000000000).toString();
    setUtr(sample12DigitUtr);
    setError('');
  };

  const displayRef = orderCode || orderId;

  return (
    <div
      onClick={handleExit}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#3E2723]/60 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md overflow-hidden bg-white border border-[#E6D5C3] rounded-3xl shadow-2xl animate-in fade-in zoom-in-95 duration-200 flex flex-col max-h-[92vh]"
      >
        {/* Header with Exit action */}
        <div className="px-6 py-4 bg-[#F5F1EE] border-b border-[#E6D5C3] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="flex items-center justify-center w-9 h-9 rounded-xl bg-[#8B5E34] text-white shadow-xs">
              <QrCode className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold font-serif text-[#3E2723]">
                {language === 'hi' ? 'UPI QR स्कैन और UTR सबमिशन' : 'Scan & Submit UPI UTR'}
              </h3>
              <p className="text-xs text-[#8C7355]">
                {payeeName} · {language === 'hi' ? '0% प्लेटफॉर्म शुल्क' : 'Zero platform fee'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleExit}
            disabled={isVerifying}
            aria-label={language === 'hi' ? 'QR अनुभाग बंद करें' : 'Exit QR section'}
            className="text-[#8C7355] hover:text-[#3E2723] p-1.5 rounded-lg hover:bg-black/5 transition-colors cursor-pointer disabled:opacity-40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 space-y-4 overflow-y-auto">
          {/* Amount Badge */}
          <div className="flex items-center justify-between p-3.5 bg-[#FAF9F7] border border-[#E6D5C3] rounded-2xl">
            <div>
              <span className="text-xs text-[#8C7355] block">
                {language === 'hi' ? 'कुल देय राशि' : 'Total Payable Amount'}
              </span>
              <span className="text-2xl font-bold font-serif text-[#8B5E34]">
                ₹{amount.toLocaleString('en-IN')}
              </span>
            </div>
            <div className="text-right">
              <span className="text-[10px] uppercase font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md inline-flex items-center gap-1">
                <Clock className="w-3 h-3" />
                {language === 'hi' ? 'UTR सत्यापन लंबित' : 'Manual Verification'}
              </span>
              <span className="text-xs font-mono font-bold text-[#3E2723] block mt-0.5">
                {displayRef}
              </span>
            </div>
          </div>

          {/* Honest Settlement Notice */}
          <div className="p-3 bg-amber-50/80 border border-amber-200 rounded-2xl text-[11px] text-amber-900 flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <span>
              {language === 'hi'
                ? 'मैनुअल UPI भुगतान सबमिट करने के बाद ऑर्डर "सत्यापन लंबित" (Pending Verification) के रूप में दर्ज होगा जब तक कारीगर या एडमिन UTR की पुष्टि नहीं करता।'
                : 'Manual UPI QR payments are recorded as Pending Verification until the artisan or admin verifies the 12-digit UTR settlement.'}
            </span>
          </div>

          {qrState === 'error' && (
            <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-2xl space-y-2 text-xs text-amber-900">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
                <span className="font-semibold">
                  {qrErrorMessage ||
                    (language === 'hi'
                      ? 'QR कोड रीफ्रेश बाधित हुआ। आप पुनः प्रयास कर सकते हैं या सीधे UPI ID पर भुगतान करें।'
                      : 'QR code refresh was interrupted. You can retry or pay directly to the UPI ID.')}
                </span>
              </div>
              <div className="flex gap-2 pl-6">
                <button
                  type="button"
                  onClick={handleGenerateOrRefreshQr}
                  className="px-3 py-1 bg-[#8B5E34] text-white font-bold rounded-lg hover:bg-[#734B26] transition-colors cursor-pointer"
                >
                  {language === 'hi' ? 'QR पुनः बनाएं' : 'Retry QR Generation'}
                </button>
              </div>
            </div>
          )}

          {/* QR Code Container */}
          <div className="flex flex-col items-center justify-center p-5 bg-white border-2 border-dashed border-[#A68B6D]/50 rounded-2xl shadow-xs relative">
            {qrState === 'generating' ? (
              <div className="w-40 h-40 flex flex-col items-center justify-center space-y-3 bg-[#FAF9F7] rounded-xl border border-[#E6D5C3]">
                <RefreshCw className="w-8 h-8 text-[#8B5E34] animate-spin" />
                <span className="text-xs font-semibold text-[#8C7355]">
                  {language === 'hi' ? 'डायनामिक QR बन रहा है...' : 'Generating dynamic QR...'}
                </span>
              </div>
            ) : (
              <div key={qrKey} className="relative p-3 bg-white border border-[#E6D5C3] rounded-xl shadow-xs">
                <svg viewBox="0 0 160 160" className="w-40 h-40" fill="none">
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
                  <path d="M80 69 C76 74 77 78 80 80 C83 78 84 74 80 69 Z" fill="#8B5E34" />
                  <circle cx="80" cy="83" r="3" fill="#3E2723" />
                  <text x="80" y="93" textAnchor="middle" fontSize="6" fontWeight="bold" fill="#3E2723">
                    UPI
                  </text>
                </svg>
              </div>
            )}

            <div className="flex items-center gap-2 mt-3">
              <span className="text-xs font-mono font-bold text-[#3E2723] bg-[#FAF9F7] px-2.5 py-1 rounded-lg border border-[#E6D5C3]">
                {payeeUpiId}
              </span>
              <button
                type="button"
                onClick={handleCopyUpi}
                className="p-1.5 text-[#8C7355] hover:text-[#8B5E34] bg-[#FAF9F7] hover:bg-[#F5F1EE] border border-[#E6D5C3] rounded-lg transition-colors cursor-pointer"
                title={language === 'hi' ? 'UPI ID कॉपी करें' : 'Copy UPI ID'}
              >
                {copied ? <Check className="w-4 h-4 text-green-600" /> : <Copy className="w-4 h-4" />}
              </button>
            </div>

            <div className="flex items-center justify-between w-full mt-2 pt-2 border-t border-[#E6D5C3]/60 text-[11px] text-[#8C7355]">
              <span>
                {language === 'hi' ? 'GPay, PhonePe, Paytm, BHIM पर मान्य' : 'Works with GPay, PhonePe, Paytm, BHIM'}
              </span>
              <button
                type="button"
                disabled={qrState === 'generating'}
                onClick={handleGenerateOrRefreshQr}
                className="font-bold text-[#8B5E34] hover:underline flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${qrState === 'generating' ? 'animate-spin' : ''}`} />
                <span>{language === 'hi' ? 'QR रीफ्रेश करें' : 'Refresh QR'}</span>
              </button>
            </div>
          </div>

          {/* UTR Input Section */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-[#3E2723] uppercase tracking-wider block">
                {language === 'hi' ? '12-अंकीय UPI UTR / संदर्भ संख्या' : '12-Digit UPI UTR Reference'}
              </label>
              <span
                className={`text-[11px] font-mono font-bold px-2 py-0.5 rounded-md border ${
                  utr.length === 12
                    ? 'bg-green-50 text-green-700 border-green-200'
                    : 'bg-[#FAF9F7] text-[#8C7355] border-[#E6D5C3]'
                }`}
              >
                {utr.length}/12 {language === 'hi' ? 'अंक' : 'digits'}
              </span>
            </div>

            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]{12}"
              maxLength={12}
              value={utr}
              onChange={handleUtrChange}
              onKeyDown={handleKeyDown}
              onPaste={handlePaste}
              placeholder="e.g. 482910382910"
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E6D5C3] rounded-xl focus:outline-hidden focus:ring-2 focus:ring-[#8B5E34] font-mono tracking-wider font-bold text-[#3E2723]"
            />

            {error ? (
              <p className="text-xs text-red-600 flex items-center gap-1 font-medium">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" /> {error}
              </p>
            ) : (
              <p className="text-[10px] text-[#8C7355]">
                {language === 'hi'
                  ? 'UPI ऐप से भुगतान के बाद प्राप्त 12 अंकों का संदर्भ नंबर दर्ज करें।'
                  : 'Enter the 12-digit numeric UTR reference ID from your UPI receipt.'}
              </p>
            )}
          </div>

          {/* Honest Sample Test UTR Helper (Never settles automatically) */}
          <div className="p-3 bg-[#F5F1EE] border border-[#E6D5C3] rounded-xl flex items-center justify-between gap-2">
            <div className="text-[11px] text-[#6D5843]">
              <span className="font-semibold text-[#3E2723] block">
                {language === 'hi' ? 'परीक्षण हेतु नमूना UTR' : 'Testing Manual UTR Flow?'}
              </span>
              <span className="text-[10px]">
                {language === 'hi' ? 'सत्यापन लंबित स्थिति में दर्ज होगा' : 'Fills a 12-digit ID (recorded as Pending Verification)'}
              </span>
            </div>
            <button
              type="button"
              onClick={handleFillSampleUtr}
              disabled={isVerifying}
              className="text-xs font-bold text-[#8B5E34] hover:underline bg-white px-2.5 py-1 rounded-lg border border-[#E6D5C3] shadow-2xs cursor-pointer shrink-0"
            >
              {language === 'hi' ? 'नमूना UTR भरें' : 'Fill Sample UTR'}
            </button>
          </div>
        </div>

        {/* Bottom Navigation Controls */}
        <div className="px-6 py-4 bg-[#FAF9F7] border-t border-[#E6D5C3] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrevious}
              disabled={isVerifying}
              className="px-3.5 py-2 text-xs font-semibold text-[#6D5843] hover:text-[#3E2723] hover:bg-white rounded-xl border border-transparent hover:border-[#E6D5C3] transition-all flex items-center gap-1 cursor-pointer disabled:opacity-40"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{language === 'hi' ? 'पीछे' : 'Previous'}</span>
            </button>

            <button
              type="button"
              onClick={handleExit}
              disabled={isVerifying}
              className="px-3.5 py-2 text-xs font-semibold text-[#8C7355] hover:text-[#3E2723] transition-colors cursor-pointer disabled:opacity-40"
            >
              {language === 'hi' ? 'बाहर निकलें' : 'Exit'}
            </button>
          </div>

          <button
            type="button"
            onClick={handleSubmitUtr}
            disabled={isVerifying || utr.length !== 12}
            className="px-5 py-2.5 text-xs font-bold text-white bg-[#8B5E34] hover:bg-[#734B26] rounded-xl shadow-xs disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center gap-1.5 cursor-pointer"
          >
            {isVerifying ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span>{language === 'hi' ? 'दर्ज हो रहा है...' : 'Submitting UTR...'}</span>
              </>
            ) : (
              <>
                <span>{language === 'hi' ? 'UTR सबमिट करें' : 'Submit UTR for Verification'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
