import { useEffect, useState } from 'react';
import { EyeOff, FileText, Send, X } from 'lucide-react';
import { Button } from '../ui/Button';

interface MediaPreviewModalProps {
  file: File;
  initialViewOnce: boolean;
  onCancel: () => void;
  onSend: (caption: string, viewOnce: boolean) => Promise<void>;
}

export function MediaPreviewModal({ file, initialViewOnce, onCancel, onSend }: MediaPreviewModalProps) {
  const [caption, setCaption] = useState('');
  const [viewOnce, setViewOnce] = useState(initialViewOnce);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const isImage = file.type.startsWith('image/');
  const isVideo = file.type.startsWith('video/');

  useEffect(() => {
    if (!isImage && !isVideo) return;
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file, isImage, isVideo]);

  const handleConfirm = async () => {
    setSending(true);
    try {
      await onSend(caption.trim(), viewOnce && (isImage || isVideo));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-2xl space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold truncate pr-4">Preview & Send</h2>
          <button type="button" onClick={onCancel} className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] cursor-pointer">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex min-h-48 max-h-80 items-center justify-center overflow-hidden rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3">
          {isImage && previewUrl ? (
            <img src={previewUrl} alt={file.name} className="max-h-72 rounded-xl object-contain" />
          ) : isVideo && previewUrl ? (
            <video src={previewUrl} controls className="max-h-72 rounded-xl" />
          ) : (
            <div className="flex flex-col items-center gap-2 text-center p-4">
              <FileText className="h-10 w-10 text-[var(--brand)]" />
              <p className="text-sm font-semibold break-all">{file.name}</p>
              <p className="text-xs text-[var(--text-muted)]">{Math.max(1, Math.round(file.size / 1024))} KB</p>
            </div>
          )}
        </div>

        <input
          type="text"
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          placeholder="Add a caption (optional)..."
          className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand)]"
        />

        <div className="flex items-center justify-between gap-2">
          {isImage || isVideo ? (
            <button
              type="button"
              onClick={() => setViewOnce((p) => !p)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium cursor-pointer ${viewOnce ? 'border-[var(--brand)] bg-[var(--brand-soft)] text-[var(--brand-soft-text)]' : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'}`}
            >
              <EyeOff className="h-3.5 w-3.5" /> View-Once
            </button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button variant="secondary" onClick={onCancel}>Cancel</Button>
            <Button loading={sending} onClick={() => void handleConfirm()} icon={<Send className="h-4 w-4" />}>Send</Button>
          </div>
        </div>
      </div>
    </div>
  );
}
