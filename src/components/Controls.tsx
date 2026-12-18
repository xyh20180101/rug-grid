import { useEffect, useId, useState } from 'react';
import type { ReactNode } from 'react';
import { Minus, Plus } from 'lucide-react';

interface NumberFieldProps {
  label: string;
  value: number;
  onCommit: (value: number) => void;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  hint?: string;
  hideLabel?: boolean;
  disabled?: boolean;
  className?: string;
  ariaLabel?: string;
}

export function NumberField({
  label,
  value,
  onCommit,
  min,
  max,
  step = 1,
  unit,
  hint,
  hideLabel = false,
  disabled = false,
  className = '',
  ariaLabel,
}: NumberFieldProps) {
  const id = useId();
  const [draft, setDraft] = useState(String(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) setDraft(formatDraft(value));
  }, [value, focused]);

  const commit = () => {
    const parsed = Number(draft.replace(',', '.').trim());
    if (!Number.isFinite(parsed)) {
      setDraft(formatDraft(value));
      return;
    }
    const clamped = Math.min(max, Math.max(min, Math.round(parsed / step) * step));
    const clean = Math.round(clamped * 1000) / 1000;
    setDraft(formatDraft(clean));
    if (Math.abs(clean - value) > 1e-9) onCommit(clean);
  };

  return (
    <div className={`field ${className}`}>
      {!hideLabel ? (
        <label htmlFor={id} className="field__label">
          {label}
        </label>
      ) : null}
      <div className="field__box">
        <input
          id={id}
          className="field__input"
          type="number"
          inputMode="decimal"
          value={draft}
          min={min}
          max={max}
          step={step}
          disabled={disabled}
          aria-label={hideLabel ? ariaLabel ?? label : undefined}
          onFocus={(event) => {
            setFocused(true);
            event.currentTarget.select();
          }}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={() => {
            setFocused(false);
            commit();
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              event.currentTarget.blur();
            } else if (event.key === 'Escape') {
              setDraft(formatDraft(value));
              setFocused(false);
              event.currentTarget.blur();
            }
          }}
        />
        {unit ? <span className="field__unit">{unit}</span> : null}
      </div>
      {hint ? <p className="field__hint">{hint}</p> : null}
    </div>
  );
}

function formatDraft(n: number): string {
  if (!Number.isFinite(n)) return '';
  return String(Math.round(n * 1000) / 1000);
}

interface StepperProps {
  value: string | number;
  onDecrease: () => void;
  onIncrease: () => void;
  disableDecrease?: boolean;
  disableIncrease?: boolean;
  label?: string;
  size?: 'sm' | 'md';
}

export function Stepper({
  value,
  onDecrease,
  onIncrease,
  disableDecrease = false,
  disableIncrease = false,
  label,
  size = 'md',
}: StepperProps) {
  return (
    <div className={`stepper stepper--${size}`} role="group" aria-label={label}>
      <button
        type="button"
        className="stepper__button"
        onClick={onDecrease}
        disabled={disableDecrease}
        aria-label={label ? `${label}减少` : '减少'}
      >
        <Minus size={15} />
      </button>
      <span className="stepper__value">{value}</span>
      <button
        type="button"
        className="stepper__button"
        onClick={onIncrease}
        disabled={disableIncrease}
        aria-label={label ? `${label}增加` : '增加'}
      >
        <Plus size={15} />
      </button>
    </div>
  );
}

interface ToggleRowProps {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  icon?: ReactNode;
}

export function ToggleRow({ label, description, checked, onChange, icon }: ToggleRowProps) {
  return (
    <button
      type="button"
      className="toggle-row"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
    >
      {icon ? <span className="toggle-row__icon">{icon}</span> : null}
      <span className="toggle-row__copy">
        <span className="toggle-row__label">{label}</span>
        {description ? <span className="toggle-row__desc">{description}</span> : null}
      </span>
      <span className={`switch ${checked ? 'is-on' : ''}`} aria-hidden="true">
        <span className="switch__thumb" />
      </span>
    </button>
  );
}
