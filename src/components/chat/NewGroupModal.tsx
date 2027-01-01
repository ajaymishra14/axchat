import { useEffect, useState, type FormEvent } from 'react';
import { Check, X } from 'lucide-react';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { supabase } from '../../lib/supabase';
import { fetchProfilesByIds } from '../../lib/profiles';
import type { ContactRecord } from '../../types/database';

interface NewGroupModalProps {
  userId: string;
  onClose: () => void;
  onCreated: (conversationId: string) => void;
}

export function NewGroupModal({ userId, onClose, onCreated }: NewGroupModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [contacts, setContacts] = useState<ContactRecord[]>([]);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase) return;
    void (async () => {
      const { data } = await supabase!.from("contacts").select("*").eq("owner_id", userId);
      const rows = (data as ContactRecord[] | null) ?? [];
      const pMap = await fetchProfilesByIds(rows.map((r) => r.contact_id));
      setContacts(rows.map((r) => ({ ...r, profile: pMap.get(r.contact_id) as ContactRecord["profile"] })));
    })();
  }, [userId]);

  const toggleMember = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    const cleanName = name.trim();
    if (!cleanName) {
      setError('Enter a group name.');
      return;
    }

    setSubmitting(true);
    setError(null);
    const { data, error: rpcErr } = await supabase.rpc('create_group_conversation', {
      p_name: cleanName,
      p_description: description.trim(),
      p_member_ids: Array.from(selected),
    });
    setSubmitting(false);

    if (rpcErr || !data) {
      setError(rpcErr?.message ?? 'Could not create group.');
      return;
    }
    onCreated(data as string);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-xl">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold tracking-tight">New Group Chat</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            label="Group Name"
            placeholder="e.g. Project Alpha"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={80}
          />
          <Input
            label="Description (optional)"
            placeholder="What is this group about?"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={500}
          />

          <div className="space-y-2">
            <p className="text-xs font-medium text-[var(--text-secondary)]">
              Add Members from Contacts ({selected.size} selected)
            </p>
            <div className="max-h-48 overflow-y-auto rounded-2xl border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
              {contacts.length === 0 ? (
                <p className="p-4 text-center text-xs text-[var(--text-muted)]">
                  No contacts yet. You can still create the group and add members later.
                </p>
              ) : (
                contacts.map((c) => {
                  const isSel = selected.has(c.contact_id);
                  const label = c.nickname ?? c.profile?.display_name ?? c.profile?.username ?? 'Contact';
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => toggleMember(c.contact_id)}
                      className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-[var(--bg-surface-muted)] cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar name={label} src={c.profile?.avatar_url} size="sm" />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">{label}</p>
                          <p className="truncate text-xs text-[var(--text-muted)]">
                            @{c.profile?.username ?? 'user'}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`flex h-5 w-5 items-center justify-center rounded-full border ${
                          isSel
                            ? 'border-[var(--brand-fill)] bg-[var(--brand-fill)] text-white'
                            : 'border-[var(--border-strong)]'
                        }`}
                      >
                        {isSel && <Check className="h-3 w-3" />}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {error && (
            <p className="text-xs text-[var(--danger)]">{error}</p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={submitting}>
              Create Group
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
