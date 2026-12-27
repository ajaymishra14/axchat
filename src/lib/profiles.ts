import { supabase } from './supabase';
import type { Profile } from '../types/database';

export type PublicProfileSnippet = Pick<
  Profile,
  'id' | 'username' | 'display_name' | 'avatar_url' | 'is_online' | 'last_seen_at' | 'bio'
>;

/**
 * Fetches public profile snippets for a list of user IDs using a direct query
 * (avoiding broken PostgREST FK embedding since tables reference public.users).
 * Strictly respects Row Level Security.
 */
export async function fetchProfilesByIds(
  ids: string[],
): Promise<Map<string, PublicProfileSnippet>> {
  const map = new Map<string, PublicProfileSnippet>();
  const unique = Array.from(new Set(ids.filter(Boolean)));
  if (!supabase || unique.length === 0) return map;

  const { data } = await supabase
    .from('profiles')
    .select('id, username, display_name, avatar_url, is_online, last_seen_at, bio')
    .in('id', unique);

  for (const row of (data as PublicProfileSnippet[] | null) ?? []) {
    map.set(row.id, row);
  }
  return map;
}

/**
 * Saves or updates a custom display name (nickname) for a contact owned by currentUserId.
 */
export async function saveContactName(
  ownerId: string,
  contactId: string,
  nickname: string,
): Promise<{ error: string | null }> {
  if (!supabase) return { error: 'Backend not configured.' };
  const clean = nickname.trim() || null;
  const { error } = await supabase.from('contacts').upsert(
    { owner_id: ownerId, contact_id: contactId, nickname: clean },
    { onConflict: 'owner_id,contact_id' },
  );
  return { error: error ? error.message : null };
}
