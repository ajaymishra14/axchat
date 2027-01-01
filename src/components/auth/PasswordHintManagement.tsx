import { useEffect, useState } from 'react';
import { Button } from '../ui/Button';
import { useAuth } from '../../contexts/AuthContext';
import type { PasswordHints } from '../../lib/auth-helpers';
import { PasswordHintFields } from './PasswordHintFields';

export function PasswordHintManagement() {
  const { getMyPasswordHints, savePasswordHints } = useAuth();
  const [hints, setHints] = useState<PasswordHints>(['', '', '']);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    void getMyPasswordHints().then((result) => {
      if (!active) return;
      setHints(result.hints);
      setLoadError(Boolean(result.error));
      if (result.error) setMessage({ kind: 'error', text: result.error });
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [getMyPasswordHints, reload]);

  const save = async (nextHints: PasswordHints) => {
    setBusy(true);
    setMessage(null);
    const { error } = await savePasswordHints(nextHints);
    setBusy(false);
    setMessage(
      error
        ? { kind: 'error', text: error }
        : { kind: 'ok', text: nextHints.some((hint) => hint.trim()) ? 'Password hints saved.' : 'All password hints removed.' },
    );
  };

  return (
    <section className="space-y-4 border-t border-[var(--border-subtle)] pt-5">
      <div>
        <h3 className="text-sm font-semibold">Password Hint Management</h3>
        <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
          Add, edit, or remove hints while signed in. Hints never verify your identity or reset your password.
        </p>
      </div>
      {message && (
        <p
          role={message.kind === 'error' ? 'alert' : 'status'}
          className={`text-xs ${message.kind === 'error' ? 'text-[var(--danger)]' : 'text-[var(--success)]'}`}
        >
          {message.text}
        </p>
      )}
      <PasswordHintFields
        value={hints}
        onChange={setHints}
        idPrefix="settings-password-hint"
        disabled={loading || loadError || busy}
      />
      <div className="flex flex-wrap gap-2">
        {loadError && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            loading={loading}
            onClick={() => {
              setLoading(true);
              setMessage(null);
              setReload((value) => value + 1);
            }}
          >
            Retry Loading Hints
          </Button>
        )}
        <Button
          type="button"
          variant="secondary"
          size="sm"
          loading={busy}
          disabled={loading || loadError}
          onClick={() => void save(hints)}
        >
          Save Hints
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={loading || loadError || busy || !hints.some(Boolean)}
          onClick={() => {
            const emptyHints: PasswordHints = ['', '', ''];
            setHints(emptyHints);
            void save(emptyHints);
          }}
        >
          Remove All Hints
        </Button>
      </div>
    </section>
  );
}
