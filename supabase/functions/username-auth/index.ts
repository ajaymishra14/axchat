import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

type Action = 'signup' | 'signin' | 'hints' | 'availability';

interface RequestBody {
  action?: unknown;
  username?: unknown;
  password?: unknown;
  hints?: unknown;
  displayName?: unknown;
}

const USERNAME_PATTERN = /^[a-z0-9_]{3,24}$/;
const SYNTHETIC_DOMAIN = 'users.axchat.app';
const MAX_BODY_BYTES = 8192;

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  headers: HeadersInit,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...Object.fromEntries(new Headers(headers).entries()), 'Content-Type': 'application/json' },
  });
}

function responseHeaders(request: Request): { headers: Headers; allowed: boolean } {
  const origin = request.headers.get('origin');
  const configured = Deno.env.get('AXCHAT_ALLOWED_ORIGINS') ?? 'http://localhost:5173';
  const allowedOrigins = new Set(configured.split(',').map((item) => item.trim()).filter(Boolean));
  const allowed = !origin || allowedOrigins.has(origin);
  const headers = new Headers({
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Max-Age': '86400',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  });
  if (origin && allowed) headers.set('Access-Control-Allow-Origin', origin);
  else if (!origin) headers.set('Access-Control-Allow-Origin', '*');
  return { headers, allowed };
}

function createClients(): { admin: SupabaseClient; publicClient: SupabaseClient } | null {
  const url = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !anonKey || !serviceRoleKey) return null;

  return {
    admin: createClient(url, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    }),
    publicClient: createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    }),
  };
}

async function hmac(value: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(value));
  return [...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function clientAddress(request: Request): string | null {
  return request.headers.get('cf-connecting-ip')?.trim() || null;
}

async function isRateLimited(
  admin: SupabaseClient,
  request: Request,
  action: Action,
  username: string,
): Promise<boolean | null> {
  const secret = Deno.env.get('AXCHAT_RATE_LIMIT_HMAC_KEY');
  const address = clientAddress(request);
  if (!secret || secret.length < 32 || !address) return null;

  const [usernameHash, clientHash] = await Promise.all([
    hmac(`username:${username}`, secret),
    hmac(`client:${address}`, secret),
  ]);
  const { data, error } = await admin.rpc('consume_auth_surface_rate_limit', {
    p_action_key: action,
    p_username_hash: usernameHash,
    p_client_hash: clientHash,
  });
  if (error || typeof data !== 'boolean') return null;
  return !data;
}

function isPasswordValid(password: string): boolean {
  return password.length >= 8 && password.length <= 128 && /[A-Za-z]/.test(password) && /\d/.test(password);
}

function cleanHints(value: unknown, password: string): [string, string, string] | null {
  if (!Array.isArray(value) || value.length !== 3 || value.some((item) => typeof item !== 'string')) {
    return null;
  }
  const hints = value.map((item) => (item as string).trim()) as [string, string, string];
  if (
    hints.some(
      (hint) =>
        hint.length > 160 ||
        (hint && password && hint.toLowerCase().includes(password.toLowerCase())),
    )
  ) {
    return null;
  }
  return hints;
}

async function readRequestBody(
  request: Request,
): Promise<{ body?: RequestBody; tooLarge: boolean }> {
  if (!request.body) return { tooLarge: false };
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel();
      return { tooLarge: true };
    }
    chunks.push(value);
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return { body: JSON.parse(new TextDecoder().decode(bytes)) as RequestBody, tooLarge: false };
}

async function signIn(
  publicClient: SupabaseClient,
  email: string,
  password: string,
): Promise<{ access_token: string; refresh_token: string } | null> {
  const { data, error } = await publicClient.auth.signInWithPassword({ email, password });
  if (error || !data.session) return null;
  return {
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
  };
}

Deno.serve(async (request) => {
  const { headers, allowed } = responseHeaders(request);
  if (!allowed) return jsonResponse({ error: 'Origin is not allowed.' }, 403, headers);
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (request.method !== 'POST') return jsonResponse({ error: 'Method not allowed.' }, 405, headers);

  const contentLength = Number(request.headers.get('content-length') ?? 0);
  if (contentLength > MAX_BODY_BYTES) return jsonResponse({ error: 'Request is too large.' }, 413, headers);

  let body: RequestBody;
  try {
    const result = await readRequestBody(request);
    if (result.tooLarge) return jsonResponse({ error: 'Request is too large.' }, 413, headers);
    if (!result.body || typeof result.body !== 'object' || Array.isArray(result.body)) {
      return jsonResponse({ error: 'Invalid request.' }, 400, headers);
    }
    body = result.body;
  } catch {
    return jsonResponse({ error: 'Invalid request.' }, 400, headers);
  }

  const clients = createClients();
  if (!clients) return jsonResponse({ error: 'Authentication service is not configured.' }, 503, headers);

  const action = body.action;
  const username = typeof body.username === 'string' ? body.username.trim().replace(/^@/, '').toLowerCase() : '';
  if (
    (action !== 'signup' && action !== 'signin' && action !== 'hints' && action !== 'availability') ||
    !USERNAME_PATTERN.test(username)
  ) {
    return jsonResponse({ error: 'Enter a valid username.' }, 400, headers);
  }

  const limited = await isRateLimited(clients.admin, request, action, username);
  if (limited === null) {
    return jsonResponse({ error: 'Authentication protection is unavailable. Try again later.' }, 503, headers);
  }
  if (limited) return jsonResponse({ error: 'Too many attempts. Try again later.' }, 429, headers);

  if (action === 'hints') {
    const { data: account, error: accountError } = await clients.admin
      .from('users')
      .select('id')
      .eq('username', username)
      .maybeSingle();
    if (accountError) return jsonResponse({ error: 'Password hints are unavailable right now.' }, 503, headers);
    if (!account) return jsonResponse({ hints: [] }, 200, headers);

    const { data, error } = await clients.admin
      .from('user_password_hints')
      .select('hint_1, hint_2, hint_3')
      .eq('user_id', account.id)
      .maybeSingle();
    if (error) return jsonResponse({ error: 'Password hints are unavailable right now.' }, 503, headers);
    const hints = data ? [data.hint_1, data.hint_2, data.hint_3].filter((hint): hint is string => Boolean(hint?.trim())) : [];
    return jsonResponse({ hints }, 200, headers);
  }

  if (action === 'availability') {
    const { data: account, error } = await clients.admin
      .from('users')
      .select('id')
      .eq('username', username)
      .maybeSingle();
    if (error) return jsonResponse({ error: 'Username availability is unavailable right now.' }, 503, headers);
    return jsonResponse({ available: !account }, 200, headers);
  }

  if (action === 'signin') {
    const password = typeof body.password === 'string' ? body.password : '';
    if (!password || password.length > 128) {
      return jsonResponse({ error: 'Invalid username or password.' }, 401, headers);
    }

    const { data: account, error: accountError } = await clients.admin
      .from('users')
      .select('id, account_status')
      .eq('username', username)
      .maybeSingle();
    if (accountError) return jsonResponse({ error: 'Sign-in is unavailable right now.' }, 503, headers);
    if (!account || account.account_status !== 'active') {
      return jsonResponse({ error: 'Invalid username or password.' }, 401, headers);
    }

    const { data: authResult, error: authError } = await clients.admin.auth.admin.getUserById(account.id);
    const internalEmail = authResult.user?.email;
    if (authError || !internalEmail) return jsonResponse({ error: 'Invalid username or password.' }, 401, headers);

    const session = await signIn(clients.publicClient, internalEmail, password);
    if (!session) return jsonResponse({ error: 'Invalid username or password.' }, 401, headers);
    return jsonResponse(session, 200, headers);
  }

  const password = typeof body.password === 'string' ? body.password : '';
  const hints = cleanHints(body.hints, password);
  const displayName = typeof body.displayName === 'string' ? body.displayName.trim() : username;
  if (
    !isPasswordValid(password) ||
    !hints ||
    displayName.length > 60
  ) {
    return jsonResponse({ error: 'Check your username, password, confirmation, and optional hints.' }, 400, headers);
  }

  const { data: existingUser, error: lookupError } = await clients.admin
    .from('users')
    .select('id')
    .eq('username', username)
    .maybeSingle();
  if (lookupError) return jsonResponse({ error: 'Account creation is unavailable right now.' }, 503, headers);
  if (existingUser) return jsonResponse({ error: 'That username is unavailable.' }, 409, headers);

  const syntheticEmail = `${username}@${SYNTHETIC_DOMAIN}`;
  const { data: created, error: createError } = await clients.admin.auth.admin.createUser({
    email: syntheticEmail,
    password,
    email_confirm: true,
    user_metadata: {
      username,
      display_name: displayName || username,
    },
  });
  if (createError || !created.user) {
    return jsonResponse({ error: 'Account creation failed. Check username availability and try again.' }, 409, headers);
  }

  const hasHints = hints.some(Boolean);
  let hintsSaved = true;
  if (hasHints) {
    const { error } = await clients.admin.from('user_password_hints').upsert(
      {
        user_id: created.user.id,
        hint_1: hints[0] || null,
        hint_2: hints[1] || null,
        hint_3: hints[2] || null,
      },
      { onConflict: 'user_id' },
    );
    hintsSaved = !error;
  }

  const session = await signIn(clients.publicClient, syntheticEmail, password);
  if (!session) {
    return jsonResponse(
      { error: 'Account created, but automatic sign-in did not complete. Sign in with your username and password.' },
      503,
      headers,
    );
  }
  return jsonResponse({ ...session, hints_saved: hintsSaved }, 200, headers);
});
