'use client';

import React, { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, MessageCircle, Share2 } from 'lucide-react';
import { Button, Modal } from '@/components/ui/primitives';

interface WhatsAppSummaryModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  initialText: string;
}

export function WhatsAppSummaryModal({
  open,
  onClose,
  title,
  initialText,
}: WhatsAppSummaryModalProps) {
  const [text, setText] = useState(initialText);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (open) {
      setText(initialText);
      setCopied(false);
    }
  }, [open, initialText]);

  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(text)}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({ title, text });
      } catch {
        // User cancelled share sheet
      }
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={title} maxWidth="max-w-lg">
      <div className="space-y-4">
        <p className="text-xs text-slate-500">
          Preview or edit the message below, then copy or open directly in WhatsApp.
        </p>

        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={11}
          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 p-3 text-xs font-mono leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={handleCopy}>
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" /> Copied!
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" /> Copy Text
                </>
              )}
            </Button>
            {typeof navigator !== 'undefined' && 'share' in navigator && (
              <Button type="button" variant="outline" size="sm" onClick={handleNativeShare}>
                <Share2 className="w-3.5 h-3.5" /> Share
              </Button>
            )}
          </div>

          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            Send on WhatsApp
            <ExternalLink className="w-3 h-3 opacity-80" />
          </a>
        </div>
      </div>
    </Modal>
  );
}
