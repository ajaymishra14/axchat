import type { PasswordHints } from '../../lib/auth-helpers';
import { Input } from '../ui/Input';

interface PasswordHintFieldsProps {
  value: PasswordHints;
  onChange: (next: PasswordHints) => void;
  idPrefix: string;
  disabled?: boolean;
}

const hintLabels = ['Password Hint 1', 'Password Hint 2', 'Password Hint 3'] as const;
const hintPlaceholders = [
  'A memorable word or personal reminder.',
  'Something that reminds you of your password.',
  'Another clue only you understand.',
] as const;

export function PasswordHintFields({
  value,
  onChange,
  idPrefix,
  disabled = false,
}: PasswordHintFieldsProps) {
  const updateHint = (index: number, nextValue: string) => {
    const next: PasswordHints = [...value];
    next[index] = nextValue;
    onChange(next);
  };

  return (
    <section className="space-y-4 border-t border-[var(--border-subtle)] pt-5">
      <div className="space-y-1">
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">Optional Password Hints</h2>
        <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
          Add up to three personal hints to help you remember your password in the future.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {hintLabels.map((label, index) => (
          <Input
            key={label}
            id={`${idPrefix}-${index + 1}`}
            label={label}
            value={value[index]}
            onChange={(event) => updateHint(index, event.target.value)}
            placeholder={hintPlaceholders[index]}
            maxLength={160}
            autoComplete="off"
            disabled={disabled}
            hint={`${value[index].length}/160`}
          />
        ))}
      </div>
      <div className="space-y-1 rounded-[var(--radius-control)] border border-[var(--warning)]/25 bg-[var(--warning-soft)] px-3.5 py-3 text-xs leading-relaxed text-[var(--text-secondary)]">
        <p className="font-medium text-[var(--text-primary)]">
          Password hints are optional memory reminders. They cannot recover or reset your password.
        </p>
        <p>
          Hints may be visible to anyone who knows your username. Do not include your password,
          secrets, personal identifying information, or easy-to-guess answers.
        </p>
      </div>
    </section>
  );
}
