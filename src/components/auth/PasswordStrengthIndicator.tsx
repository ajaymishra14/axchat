import { evaluatePasswordStrength } from '../../lib/auth-helpers';

interface PasswordStrengthIndicatorProps {
  password: string;
}

export function PasswordStrengthIndicator({ password }: PasswordStrengthIndicatorProps) {
  const strength = evaluatePasswordStrength(password);
  const tone =
    strength.score >= 4
      ? 'bg-[var(--success)]'
      : strength.score >= 3
        ? 'bg-[var(--brand)]'
        : strength.score >= 2
          ? 'bg-[var(--warning)]'
          : 'bg-[var(--danger)]';

  return (
    <div className="space-y-1.5" aria-live="polite">
      <div
        className="flex gap-1"
        role="meter"
        aria-label="Password strength"
        aria-valuemin={0}
        aria-valuemax={4}
        aria-valuenow={strength.score}
        aria-valuetext={strength.label}
      >
        {[1, 2, 3, 4].map((level) => (
          <span
            key={level}
            aria-hidden="true"
            className={`h-1 flex-1 rounded-full transition-colors duration-[var(--motion-fast)] ${
              strength.score >= level ? tone : 'bg-[var(--bg-surface-muted)]'
            }`}
          />
        ))}
      </div>
      <p className="text-[11px] text-[var(--text-muted)]">
        Password strength: <span className="font-medium text-[var(--text-secondary)]">{strength.label}</span>
        {strength.issues.length > 0 ? ` · ${strength.issues.slice(0, 2).join(' · ')}` : ''}
      </p>
    </div>
  );
}
