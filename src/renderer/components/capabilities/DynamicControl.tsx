import React from 'react';
import type { CapabilityDescriptor } from '../../../core/drivers/types.js';
import { KeyMatrixControl } from './KeyMatrixControl.js';
import { isMouseReadonlyPreset, MouseReadonlyControl } from './MouseReadonlyControl.js';

interface DynamicControlProps {
  readonly capability: CapabilityDescriptor;
  readonly value: unknown;
  readonly savedValue?: unknown;
  readonly lastSentValue?: unknown;
  readonly keyLabels?: readonly string[] | null;
  readonly onChange?: (value: unknown) => void;
  readonly disabled?: boolean;
}

export const DynamicControl: React.FC<DynamicControlProps> = ({
  capability,
  value,
  savedValue,
  lastSentValue,
  keyLabels,
  onChange,
  disabled = false,
}) => {
  const { primitive, label, description, config } = capability;

  // La matriz analogica ya renderiza su propia tarjeta principal sin doble anidamiento
  if (primitive === 'key-matrix' && config) {
    return (
      <KeyMatrixControl
        title={label}
        description={description}
        config={config as import('../../../core/drivers/types.js').KeyMatrixControlSchema}
        value={value}
        savedValue={savedValue}
        lastSentValue={lastSentValue}
        keyLabels={keyLabels}
        disabled={disabled}
        onChange={onChange}
      />
    );
  }

  // Tarjetas dedicadas de solo lectura para mouse (Ajazz AJ159 Pro Fase M1)
  if (primitive === 'readonly' && isMouseReadonlyPreset(capability.preset)) {
    return (
      <MouseReadonlyControl
        preset={capability.preset}
        label={label}
        description={description}
        value={value}
      />
    );
  }

  const sliderMin = (config as { min?: number })?.min ?? 0;
  const sliderMax = (config as { max?: number })?.max ?? 100;
  const sliderStep = (config as { step?: number })?.step ?? 1;
  const sliderVal = typeof value === 'number' ? value : sliderMin;
  const sliderPct =
    sliderMax > sliderMin ? Math.min(100, Math.max(0, ((sliderVal - sliderMin) / (sliderMax - sliderMin)) * 100)) : 0;

  return (
    <div className="flex flex-col gap-3 p-4 rounded-[var(--radius-card)] bg-surface-card border border-border-subtle shadow-[var(--shadow-card)]">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-0.5">
          <label className="text-[13px] font-semibold text-text-primary block">{label}</label>
          {description && <p className="text-xs text-text-secondary leading-relaxed">{description}</p>}
        </div>
        {capability.preset && (
          <span className="text-[11px] font-mono uppercase px-2 py-0.5 rounded-full bg-surface-elevated border border-border-subtle text-text-muted shrink-0">
            {capability.preset}
          </span>
        )}
      </div>

      <div>
        {primitive === 'slider' && (
          <div className="flex items-center gap-3">
            <button
              type="button"
              disabled={disabled || sliderVal <= sliderMin}
              aria-label={`Disminuir ${label}`}
              onClick={() => onChange?.(Math.max(sliderMin, sliderVal - sliderStep))}
              className="h-7 w-7 inline-flex items-center justify-center rounded-[var(--radius-chip)] bg-surface-elevated border border-border-default hover:bg-surface-hover hover:border-border-strong text-text-secondary hover:text-text-primary transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              -
            </button>
            <input
              type="range"
              min={sliderMin}
              max={sliderMax}
              step={sliderStep}
              value={sliderVal}
              disabled={disabled}
              aria-label={label}
              onChange={(e) => onChange?.(Number(e.target.value))}
              style={{
                background: `linear-gradient(to right, var(--color-accent) ${sliderPct}%, var(--color-surface-muted) ${sliderPct}%)`,
              }}
              className="flex-1 hub-range"
            />
            <button
              type="button"
              disabled={disabled || sliderVal >= sliderMax}
              aria-label={`Aumentar ${label}`}
              onClick={() => onChange?.(Math.min(sliderMax, sliderVal + sliderStep))}
              className="h-7 w-7 inline-flex items-center justify-center rounded-[var(--radius-chip)] bg-surface-elevated border border-border-default hover:bg-surface-hover hover:border-border-strong text-text-secondary hover:text-text-primary transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              +
            </button>
            <span className="text-xs font-mono tabular-nums text-text-primary min-w-[4rem] text-right font-medium">
              {String(value ?? sliderMin)} {(config as { unit?: string })?.unit ?? ''}
            </span>
          </div>
        )}

        {primitive === 'select' && (
          <select
            value={String(value ?? '')}
            disabled={disabled}
            aria-label={label}
            onChange={(e) => onChange?.(e.target.value)}
            className="w-full h-9 text-xs bg-surface-recessed border border-border-default rounded-[var(--radius-control)] px-3 text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-45"
          >
            {((config as { options?: Array<{ label: string; value: string | number }> })?.options ?? []).map((opt) => (
              <option key={String(opt.value)} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        )}

        {primitive === 'toggle' && (
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-text-secondary">
              {value
                ? (config as { onLabel?: string })?.onLabel ?? 'Activo'
                : (config as { offLabel?: string })?.offLabel ?? 'Inactivo'}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(value)}
              aria-label={label}
              disabled={disabled}
              onClick={() => onChange?.(!value)}
              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface-card disabled:opacity-45 disabled:cursor-not-allowed ${
                value ? 'bg-accent' : 'bg-surface-muted border border-border-default'
              }`}
            >
              <span
                aria-hidden="true"
                className={`pointer-events-none inline-block h-3.5 w-3.5 transform rounded-full shadow-xs transition-transform duration-150 ${
                  value ? 'translate-x-4 bg-accent-contrast' : 'translate-x-0 bg-text-secondary'
                }`}
              />
            </button>
          </div>
        )}

        {primitive === 'color' && (
          <div className="flex items-center gap-3">
            <input
              type="color"
              aria-label={label}
              value={typeof value === 'string' && value.startsWith('#') ? value : '#10b981'}
              disabled={disabled}
              onChange={(e) => onChange?.(e.target.value)}
              className="w-8 h-8 rounded-[var(--radius-chip)] border border-border-default bg-surface-recessed cursor-pointer disabled:opacity-45"
            />
            <span className="text-xs font-mono text-text-secondary uppercase">
              {String(value ?? '#10b981')}
            </span>
          </div>
        )}

        {primitive === 'readonly' && (
          <div className="text-xs font-mono tabular-nums text-text-primary bg-surface-recessed px-3 py-1.5 rounded-[var(--radius-control)] border border-border-subtle inline-block">
            {String(value ?? 'N/A')} {(config as { unit?: string })?.unit ?? ''}
          </div>
        )}
      </div>
    </div>
  );
};
