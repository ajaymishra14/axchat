import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent } from 'react';
import { BarChart3, Code2, MapPin, Mic, Paperclip, Plus, Send, Square, Trash2, X } from 'lucide-react';
import { Button } from '../ui/Button';
import { loadLocalDraft, saveLocalDraft } from '../../lib/messaging';
import type { MessageRecord } from '../../types/database';

interface MessageComposerProps {
  userId: string;
  conversationId: string;
  replyTo: MessageRecord | null;
  editingMessage: MessageRecord | null;
  onCancelContext: () => void;
  onSendText: (body: string) => Promise<void>;
  onSaveEdit: (messageId: string, newBody: string) => Promise<void>;
  onCreatePoll: (question: string, options: string[], allowMultiple: boolean) => Promise<void>;
  onSendAttachment: (file: File, messageType: 'image' | 'video' | 'audio' | 'voice' | 'document', durationSeconds?: number) => Promise<void>;
  onSendLocation: () => Promise<void>;
  onTyping: () => void;
}

export function MessageComposer({
  userId,
  conversationId,
  replyTo,
  editingMessage,
  onCancelContext,
  onSendText,
  onSaveEdit,
  onCreatePoll,
  onSendAttachment,
  onSendLocation,
  onTyping,
}: MessageComposerProps) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [showPoll, setShowPoll] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState(['', '']);
  const [allowMultiple, setAllowMultiple] = useState(false);

  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const recordSecondsRef = useRef<number>(0);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (editingMessage) {
      setText(editingMessage.body ?? '');
      textareaRef.current?.focus();
    } else {
      setText(loadLocalDraft(userId, conversationId));
    }
  }, [conversationId, editingMessage, userId]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
    };
  }, []);

  const handleChange = (val: string) => {
    setText(val);
    if (!editingMessage) {
      saveLocalDraft(userId, conversationId, val);
    }
    onTyping();
  };

  const insertCodeFence = () => {
    const snippet = text ? `${text}\n\`\`\`\n\n\`\`\`` : '```\n\n```';
    handleChange(snippet);
    textareaRef.current?.focus();
  };

  const submitMessage = async () => {
    const clean = text.trim();
    if (!clean || sending) return;
    setSending(true);
    try {
      if (editingMessage) {
        await onSaveEdit(editingMessage.id, clean);
      } else {
        await onSendText(clean);
        saveLocalDraft(userId, conversationId, '');
      }
      setText('');
    } finally {
      setSending(false);
      textareaRef.current?.focus();
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void submitMessage();
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 50 * 1024 * 1024) {
      window.alert('Files must be 50 MB or smaller.');
      return;
    }
    let kind: 'image' | 'video' | 'audio' | 'document' = 'document';
    if (file.type.startsWith('image/')) kind = 'image';
    else if (file.type.startsWith('video/')) kind = 'video';
    else if (file.type.startsWith('audio/')) kind = 'audio';

    setSending(true);
    try {
      await onSendAttachment(file, kind);
    } finally {
      setSending(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/mp4';
      const rec = new MediaRecorder(stream, { mimeType: mime });
      chunksRef.current = [];
      recordSecondsRef.current = 0;
      setRecordSeconds(0);

      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
      };

      rec.start();
      recorderRef.current = rec;
      setRecording(true);
      timerRef.current = window.setInterval(() => {
        recordSecondsRef.current += 1;
        setRecordSeconds(recordSecondsRef.current);
      }, 1000);
    } catch {
      window.alert('Microphone permission is required to record voice messages.');
    }
  };

  const stopAndSendRecording = async (send: boolean) => {
    const rec = recorderRef.current;
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setRecording(false);
    if (!rec) return;

    await new Promise<void>((resolve) => {
      const prevOnStop = rec.onstop;
      rec.onstop = (ev) => {
        if (typeof prevOnStop === 'function') prevOnStop.call(rec, ev);
        resolve();
      };
      if (rec.state !== 'inactive') rec.stop();
      else resolve();
    });

    recorderRef.current = null;
    if (!send || chunksRef.current.length === 0) {
      chunksRef.current = [];
      return;
    }

    const mime = rec.mimeType || 'audio/webm';
    const ext = mime.includes('mp4') ? 'm4a' : 'webm';
    const blob = new Blob(chunksRef.current, { type: mime });
    chunksRef.current = [];
    const file = new File([blob], `voice-${Date.now()}.${ext}`, { type: mime });

    setSending(true);
    try {
      await onSendAttachment(file, 'voice', Math.max(1, recordSecondsRef.current));
    } finally {
      setSending(false);
      setRecordSeconds(0);
    }
  };

  const handlePollSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const q = pollQuestion.trim();
    const opts = pollOptions.map((o) => o.trim()).filter(Boolean);
    if (!q || opts.length < 2) return;
    setSending(true);
    try {
      await onCreatePoll(q, opts, allowMultiple);
      setPollQuestion('');
      setPollOptions(['', '']);
      setAllowMultiple(false);
      setShowPoll(false);
    } finally {
      setSending(false);
    }
  };

  const mm = String(Math.floor(recordSeconds / 60)).padStart(2, '0');
  const ss = String(recordSeconds % 60).padStart(2, '0');

  return (
    <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2.5 sm:px-4">
      {(replyTo || editingMessage) && (
        <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border-l-2 border-[var(--brand)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs">
          <div className="min-w-0">
            <p className="font-semibold text-[var(--brand)]">
              {editingMessage ? 'Editing message' : 'Replying to message'}
            </p>
            <p className="truncate text-[var(--text-secondary)]">
              {(editingMessage ?? replyTo)?.body || 'Message'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              onCancelContext();
              if (editingMessage) setText(loadLocalDraft(userId, conversationId));
            }}
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {showPoll && (
        <form
          onSubmit={handlePollSubmit}
          className="mb-3 space-y-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5"
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-[var(--text-primary)]">Create a poll</p>
            <button type="button" onClick={() => setShowPoll(false)} className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer">
              <X className="h-4 w-4" />
            </button>
          </div>
          <input
            type="text"
            placeholder="Ask a question..."
            value={pollQuestion}
            onChange={(e) => setPollQuestion(e.target.value)}
            className="h-9 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand)]"
          />
          <div className="space-y-1.5">
            {pollOptions.map((opt, idx) => (
              <input
                key={idx}
                type="text"
                placeholder={`Option ${idx + 1}`}
                value={opt}
                onChange={(e) => setPollOptions((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))}
                className="h-8 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs focus:outline-none focus:ring-2 focus:ring-[var(--brand)]"
              />
            ))}
          </div>
          <div className="flex items-center justify-between pt-1">
            <div className="flex items-center gap-3">
              {pollOptions.length < 6 && (
                <button type="button" onClick={() => setPollOptions((p) => [...p, ''])} className="inline-flex items-center gap-1 text-xs font-medium text-[var(--brand)] cursor-pointer">
                  <Plus className="h-3.5 w-3.5" /> Add option
                </button>
              )}
              <label className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] cursor-pointer">
                <input type="checkbox" checked={allowMultiple} onChange={(e) => setAllowMultiple(e.target.checked)} className="accent-[var(--brand)]" />
                Multiple choice
              </label>
            </div>
            <Button type="submit" size="sm" loading={sending} disabled={!pollQuestion.trim() || pollOptions.filter((o) => o.trim()).length < 2}>
              Post Poll
            </Button>
          </div>
        </form>
      )}

      <input ref={fileInputRef} type="file" className="hidden" onChange={handleFileChange} />

      {recording ? (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-4 py-2">
          <div className="flex items-center gap-2 text-sm font-medium text-[var(--danger)]">
            <span className="h-2.5 w-2.5 rounded-full bg-[var(--danger)] animate-pulse" />
            Recording voice message · <span className="font-mono tabular-nums">{mm}:{ss}</span>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => void stopAndSendRecording(false)} icon={<Trash2 className="h-4 w-4 text-[var(--danger)]" />}>
              Cancel
            </Button>
            <Button size="sm" onClick={() => void stopAndSendRecording(true)} icon={<Square className="h-3.5 w-3.5 fill-current" />}>
              Send
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex items-end gap-1.5 sm:gap-2">
          <div className="flex items-center gap-0.5 pb-1">
            <button
              type="button"
              title="Attach image, video, audio, or document"
              disabled={sending}
              onClick={() => fileInputRef.current?.click()}
              className="flex h-9 w-9 items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <Paperclip className="h-[18px] w-[18px]" />
            </button>
            <button
              type="button"
              title="Share current location"
              disabled={sending}
              onClick={() => void onSendLocation()}
              className="hidden sm:flex h-9 w-9 items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <MapPin className="h-[18px] w-[18px]" />
            </button>
            <button
              type="button"
              title="Create poll"
              onClick={() => setShowPoll((p) => !p)}
              className="flex h-9 w-9 items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <BarChart3 className="h-[18px] w-[18px]" />
            </button>
            <button
              type="button"
              title="Insert code block"
              onClick={insertCodeFence}
              className="hidden sm:flex h-9 w-9 items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <Code2 className="h-[18px] w-[18px]" />
            </button>
          </div>

          <textarea
            ref={textareaRef}
            rows={1}
            value={text}
            onChange={(e) => handleChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Message..."
            className="max-h-32 min-h-[40px] flex-1 resize-none rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--brand)]"
          />

          {text.trim() ? (
            <Button
              size="md"
              loading={sending}
              onClick={() => void submitMessage()}
              aria-label="Send message"
              className="h-10 w-10 rounded-full p-0 shrink-0"
              icon={<Send className="h-4 w-4" />}
            />
          ) : (
            <Button
              size="md"
              variant="secondary"
              disabled={sending}
              onClick={() => void startRecording()}
              aria-label="Record voice message"
              title="Record voice message"
              className="h-10 w-10 rounded-full p-0 shrink-0"
              icon={<Mic className="h-4 w-4" />}
            />
          )}
        </div>
      )}
    </div>
  );
}
