'use client';

import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, ExternalLink, QrCode, Smartphone } from 'lucide-react';
import { toMajorUnits } from '@/lib/currency';
import { formatCurrency } from '@/lib/utils';
import type { CurrencyCode } from '@/types';

interface UpiPayBoxProps {
  recipientName: string;
  recipientUpiId?: string;
  amountMinor: number;
  currency: CurrencyCode;
  note?: string;
}

export function UpiPayBox({
  recipientName,
  recipientUpiId,
  amountMinor,
  currency,
  note = 'SplitPro Settlement',
}: UpiPayBoxProps) {
  const [showQr, setShowQr] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const majorAmount = useMemo(() => toMajorUnits(amountMinor, currency), [amountMinor, currency]);

  const upiUri = useMemo(() => {
    if (!recipientUpiId || amountMinor <= 0) return '';
    const params = new URLSearchParams({
      pa: recipientUpiId,
      pn: recipientName,
      am: majorAmount.toFixed(2),
      cu: 'INR',
      tn: note.slice(0, 50),
    });
    return `upi://pay?${params.toString()}`;
  }, [recipientUpiId, recipientName, majorAmount, amountMinor, note]);

  useEffect(() => {
    if (!showQr || !upiUri) {
      setQrDataUrl('');
      return;
    }
    let active = true;
    QRCode.toDataURL(upiUri, { width: 200, margin: 1 })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [showQr, upiUri]);

  if (amountMinor <= 0) return null;

  if (!recipientUpiId) {
    return (
      <div className="p-3 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 text-xs text-slate-500">
        {recipientName} hasn&apos;t added a UPI ID in Settings yet. You can still pay externally and
        record the settlement below.
      </div>
    );
  }

  return (
    <div className="p-3.5 rounded-xl border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/60 dark:bg-indigo-500/10 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
            <Smartphone className="w-3.5 h-3.5 shrink-0" />
            Instant UPI Payment
          </p>
          <p className="text-xs text-slate-600 dark:text-slate-300 truncate mt-0.5">
            UPI ID: <span className="font-mono font-medium">{recipientUpiId}</span>
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            navigator.clipboard?.writeText(recipientUpiId);
            setCopied(true);
            setTimeout(() => setCopied(false), 1800);
          }}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0 cursor-pointer"
        >
          {copied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <a
          href={upiUri}
          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white transition"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          Pay {formatCurrency(amountMinor, currency)} via UPI App
        </a>
        <button
          type="button"
          onClick={() => setShowQr((s) => !s)}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
        >
          <QrCode className="w-3.5 h-3.5" />
          {showQr ? 'Hide QR' : 'Show QR'}
        </button>
      </div>

      {showQr && qrDataUrl && (
        <div className="flex flex-col items-center pt-1">
          <div className="p-2 bg-white rounded-xl shadow-sm border border-slate-200">
            <img src={qrDataUrl} alt={`UPI QR for ${recipientName}`} className="w-40 h-40" />
          </div>
          <p className="text-[11px] text-slate-500 mt-1.5">
            Scan with GPay, PhonePe, Paytm, or any UPI app, then click Record Payment below.
          </p>
        </div>
      )}
    </div>
  );
}
