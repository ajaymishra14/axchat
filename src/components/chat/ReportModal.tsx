import { useState, type FormEvent } from 'react';
import { Flag, X } from 'lucide-react';
import { Button } from '../ui/Button';
import { supabase } from '../../lib/supabase';

interface ReportModalProps {
  reporterId: string;
  reportedUserId?: string | null;
  reportedMessageId?: string | null;
  targetLabel: string;
  onClose: () => void;
  onSubmitted: () => void;
}

export function ReportModal({
  reporterId,
  reportedUserId,
  reportedMessageId,
  targetLabel,
  onClose,
  onSubmitted,
}: ReportModalProps) {
  const [reason, setReason] = useState<'spam' | 'harassment' | 'impersonation' | 'illegal_content' | 'other'>('spam');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    const { error: dbErr } = await supabase.from('reports').insert({
      reporter_id: reporterId,
      reported_user_id: reportedUserId ?? null,
      reported_message_id: reportedMessageId ?? null,
      reason,
      details: details.trim() || null,
    });
    setBusy(false);
    if (dbErr) {
      setError(dbErr.message);
      return;
    }
    onSubmitted();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-xl">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-bold flex items-center gap-2">
            <Flag className="h-4 w-4 text-[var(--danger)]" /> Report {targetLabel}
          </h2>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--text-secondary)]">Reason</label>
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value as typeof reason)}
              className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-sm"
            >
              <option value="spam">Spam or scam</option>
              <option value="harassment">Harassment or abuse</option>
              <option value="impersonation">Impersonation</option>
              <option value="illegal_content">Illegal content</option>
              <option value="other">Other</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--text-secondary)]">Details (optional)</label>
            <textarea
              rows={3}
              maxLength={1000}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Provide any helpful context..."
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand)]"
            />
          </div>

          {error && <p className="text-xs text-[var(--danger)]">{error}</p>}

          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="submit" variant="danger" loading={busy}>Submit Report</Button>
          </div>
        </form>
      </div>
    </div>
  );
}
