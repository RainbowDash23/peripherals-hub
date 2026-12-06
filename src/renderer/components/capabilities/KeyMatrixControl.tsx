import React, { useEffect, useMemo, useState } from 'react';
import type { KeyMatrixControlSchema } from '../../../core/drivers/types.js';
import {
  applyBatchToMatrix,
  DEFAULT_KEY_VALUES,
  getActiveMatrixIndices,
  isKeyCustomized,
  isUnusedMatrixKey,
  resolveKeyLabelAt,
  resolveSelectionBatchState,
  toKeyMatrixDict,
  type BatchFieldState,
  type BatchSelectionState,
} from './key-matrix-helpers.js';

interface PrecisionRangeFieldProps {
  readonly label: string;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly fieldState: BatchFieldState;
  readonly disabled: boolean;
  readonly onChange: (value: number) => void;
}

const PrecisionRangeField: React.FC<PrecisionRangeFieldProps> = ({
  label,
  min,
  max,
  step,
  fieldState,
  disabled,
  onChange,
}) => {
  const numericValue = fieldState.kind === 'value' ? fieldState.value : null;
  const [draftText, setDraftText] = useState<string>(numericValue !== null ? String(numericValue) : '');

  useEffect(() => {
    setDraftText(numericValue !== null ? String(numericValue) : '');
  }, [numericValue, fieldState.kind]);

  const clampValue = (next: number): number => Math.min(max, Math.max(min, Math.round(next)));

  const commitDraft = () => {
    const trimmed = draftText.trim();
    if (trimmed.length === 0) {
      setDraftText(numericValue !== null ? String(numericValue) : '');
      return;
    }
    const parsed = Number.parseInt(trimmed, 10);
    if (Number.isNaN(parsed)) {
      setDraftText(numericValue !== null ? String(numericValue) : '');
      return;
    }
    const clamped = clampValue(parsed);
    onChange(clamped);
    setDraftText(String(clamped));
  };

  const badgeText =
    fieldState.kind === 'empty'
      ? '-'
      : fieldState.kind === 'mixed'
      ? 'Varios'
      : `${(fieldState.value / 100).toFixed(2)} mm`;

  const fillPercent =
    numericValue !== null && max > min ? Math.min(100, Math.max(0, ((numericValue - min) / (max - min)) * 100)) : 0;

  return (
    <div
      className={`p-3.5 rounded-[var(--radius-control)] bg-surface-card border border-border-subtle flex flex-col justify-between gap-3 transition-opacity ${
        disabled ? 'opacity-55' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-text-secondary">{label}</span>
        <span
          className={`text-xs font-mono tabular-nums ${
            fieldState.kind === 'mixed'
              ? 'px-2 py-0.5 rounded-full bg-warning-soft border border-warning-border text-warning-bright font-semibold text-[11px]'
              : fieldState.kind === 'empty'
              ? 'text-text-muted'
              : 'text-text-primary font-semibold'
          }`}
        >
          {badgeText}
        </span>
      </div>

      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={numericValue ?? min}
        disabled={disabled}
        aria-label={label}
        aria-valuetext={
          fieldState.kind === 'mixed' ? 'Varios' : fieldState.kind === 'empty' ? 'Sin seleccion' : badgeText
        }
        onChange={(e) => onChange(clampValue(Number(e.target.value)))}
        style={
          fieldState.kind === 'value'
            ? {
                background: `linear-gradient(to right, var(--color-accent) ${fillPercent}%, var(--color-surface-muted) ${fillPercent}%)`,
              }
            : undefined
        }
        className={`hub-range ${fieldState.kind !== 'value' ? 'hub-range--muted opacity-50' : ''}`}
      />

      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          disabled={disabled || numericValue === null || numericValue <= min}
          onClick={() => numericValue !== null && onChange(clampValue(numericValue - step))}
          title="Disminuir 0.01 mm"
          aria-label={`Disminuir ${label} en 0.01 mm`}
          className="h-7 w-7 inline-flex items-center justify-center rounded-[var(--radius-chip)] bg-surface-elevated border border-border-default hover:bg-surface-hover hover:border-border-strong text-text-secondary hover:text-text-primary font-mono text-xs transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          -
        </button>

        <div className="flex items-center gap-1.5">
          <input
            type="number"
            min={min}
            max={max}
            step={step}
            value={draftText}
            placeholder={fieldState.kind === 'mixed' ? 'Varios' : fieldState.kind === 'empty' ? '-' : ''}
            disabled={disabled}
            onChange={(e) => {
              const raw = e.target.value;
              setDraftText(raw);
              const parsed = Number.parseInt(raw, 10);
              if (!Number.isNaN(parsed) && parsed >= min && parsed <= max) {
                onChange(parsed);
              }
            }}
            onBlur={commitDraft}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                commitDraft();
              }
            }}
            aria-label={`${label} en centesimas de milimetro`}
            className="hub-number-input w-20 h-7 px-2 rounded-[var(--radius-chip)] bg-surface-recessed border border-border-default text-center text-xs font-mono text-text-primary placeholder:text-text-muted tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:border-accent disabled:cursor-not-allowed"
          />
          <span className="text-[11px] font-mono text-text-muted">cs mm</span>
        </div>

        <button
          type="button"
          disabled={disabled || numericValue === null || numericValue >= max}
          onClick={() => numericValue !== null && onChange(clampValue(numericValue + step))}
          title="Aumentar 0.01 mm"
          aria-label={`Aumentar ${label} en 0.01 mm`}
          className="h-7 w-7 inline-flex items-center justify-center rounded-[var(--radius-chip)] bg-surface-elevated border border-border-default hover:bg-surface-hover hover:border-border-strong text-text-secondary hover:text-text-primary font-mono text-xs transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          +
        </button>
      </div>
    </div>
  );
};

export interface KeyMatrixValue {
  readonly [keyIndex: number]: {
    actuationRaw?: number;
    rtEnabled?: number;
    rtPressRaw?: number;
    rtReleaseRaw?: number;
    [fieldId: string]: unknown;
  };
}

interface KeyMatrixControlProps {
  readonly title?: string;
  readonly description?: string;
  readonly config: KeyMatrixControlSchema;
  readonly value: unknown;
  readonly savedValue?: unknown;
  readonly lastSentValue?: unknown;
  readonly keyLabels?: readonly string[] | null;
  readonly onChange?: (value: unknown) => void;
  readonly disabled?: boolean;
}

export const KeyMatrixControl: React.FC<KeyMatrixControlProps> = ({
  title,
  description,
  config,
  value,
  savedValue,
  lastSentValue: _lastSentValue,
  keyLabels,
  onChange,
  disabled = false,
}) => {
  const { rows, cols, totalKeys, rowLabels = [], fields = [] } = config ?? {};
  const [viewMode, setViewMode] = useState<'actuation' | 'rapidTrigger'>('actuation');
  // Nunca preseleccionar teclas al iniciar ni restaurar seleccion previa
  const [selectedIndices, setSelectedIndices] = useState<Set<number>>(() => new Set());

  const matrixState = useMemo(() => toKeyMatrixDict(value), [value]);
  const savedMatrixState = useMemo(() => toKeyMatrixDict(savedValue), [savedValue]);
  const fieldIds = useMemo(() => fields.map((f) => f.id), [fields]);

  const [batchState, setBatchState] = useState<BatchSelectionState>(() =>
    resolveSelectionBatchState(new Set(), {}, fieldIds)
  );

  // Sincronizar panel con los valores reales de las teclas seleccionadas al cambiar seleccion o perfil leido
  useEffect(() => {
    setBatchState(resolveSelectionBatchState(selectedIndices, matrixState, fieldIds));
  }, [selectedIndices, matrixState, fieldIds]);

  const toggleSelectKey = (idx: number, e: React.MouseEvent) => {
    if (disabled) return;
    if (e.shiftKey || e.ctrlKey) {
      const next = new Set(selectedIndices);
      if (next.has(idx)) {
        next.delete(idx);
      } else {
        next.add(idx);
      }
      setSelectedIndices(next);
    } else {
      setSelectedIndices(new Set([idx]));
    }
  };

  const activeIndices = useMemo(
    () => getActiveMatrixIndices(totalKeys, cols, rowLabels, keyLabels),
    [totalKeys, cols, rowLabels, keyLabels]
  );

  const selectAll = () => {
    if (disabled) return;
    setSelectedIndices(new Set(activeIndices));
  };

  const clearSelection = () => {
    if (disabled) return;
    setSelectedIndices(new Set());
  };

  const handleBatchFieldChange = (fieldId: string, nextValue: number) => {
    setBatchState((prev) => ({
      ...prev,
      [fieldId]: { kind: 'value', value: nextValue },
    }));
  };

  const hasConcreteBatchField = Object.values(batchState).some((s) => s.kind === 'value');

  const handleApplyToSelected = () => {
    if (disabled || selectedIndices.size === 0 || !hasConcreteBatchField) return;
    const nextMatrix = applyBatchToMatrix(
      selectedIndices,
      matrixState,
      batchState,
      totalKeys,
      Array.isArray(value)
    );
    onChange?.(nextMatrix);
  };

  const noSelection = selectedIndices.size === 0;
  const panelDisabled = disabled || noSelection;

  return (
    <div className="flex flex-col gap-4 p-5 rounded-[var(--radius-card)] bg-surface-card border border-border-subtle shadow-[var(--shadow-card)]">
      {/* Cabecera de la matriz y controles de vista/seleccion */}
      <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-border-subtle">
        <div className="space-y-1 min-w-0">
          {title && <h2 className="text-sm font-semibold text-text-primary">{title}</h2>}
          <p className="text-xs text-text-secondary leading-relaxed">
            {description ??
              'Recorrido de actuacion (mm), estado de Rapid Trigger y sensibilidades al pulsar (↓) y soltar (↑).'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {/* Control segmentado: Destacar Recorrido vs Rapid Trigger */}
          <div
            role="group"
            aria-label="Modo de enfasis visual"
            className="inline-flex items-center p-0.5 rounded-[var(--radius-panel)] bg-surface-recessed border border-border-subtle text-xs"
          >
            <button
              type="button"
              aria-pressed={viewMode === 'actuation'}
              onClick={() => setViewMode('actuation')}
              className={`px-3 py-1 rounded-[var(--radius-control)] whitespace-nowrap transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                viewMode === 'actuation'
                  ? 'bg-accent-soft text-accent-bright border border-accent-border font-medium'
                  : 'text-text-secondary hover:text-text-primary border border-transparent'
              }`}
            >
              Recorrido
            </button>
            <button
              type="button"
              aria-pressed={viewMode === 'rapidTrigger'}
              onClick={() => setViewMode('rapidTrigger')}
              className={`px-3 py-1 rounded-[var(--radius-control)] whitespace-nowrap transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                viewMode === 'rapidTrigger'
                  ? 'bg-accent-soft text-accent-bright border border-accent-border font-medium'
                  : 'text-text-secondary hover:text-text-primary border border-transparent'
              }`}
            >
              Rapid Trigger
            </button>
          </div>

          <span aria-hidden="true" className="h-5 w-px bg-border-subtle hidden sm:inline-block" />

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={disabled}
              onClick={selectAll}
              className="h-8 px-3 rounded-[var(--radius-control)] bg-surface-elevated border border-border-default hover:bg-surface-hover hover:border-border-strong text-xs font-medium text-text-primary whitespace-nowrap transition-colors duration-150 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              Seleccionar todas
            </button>
            <button
              type="button"
              disabled={disabled || noSelection}
              onClick={clearSelection}
              className="h-8 px-3 rounded-[var(--radius-control)] bg-surface-recessed border border-border-subtle hover:bg-surface-hover hover:border-border-default text-xs font-medium text-text-secondary hover:text-text-primary whitespace-nowrap transition-colors duration-150 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              Limpiar
            </button>
          </div>
        </div>
      </div>

      {/* Barra de lectura rapida y leyenda */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2 text-text-secondary">
          <span>
            Seleccionadas:{' '}
            <strong className="font-mono tabular-nums text-accent-bright font-semibold">
              {selectedIndices.size}
            </strong>{' '}
            <span className="text-text-muted">de {activeIndices.length} activas</span>
          </span>
          <span aria-hidden="true" className="text-border-strong">·</span>
          <span className="text-text-muted">Shift o Ctrl para seleccion multiple</span>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] text-text-muted">
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="w-2 h-2 rounded-full bg-accent" />
            Modificada / seleccionada
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="w-2 h-2 rounded-full bg-warning" />
            Pendiente de guardar
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="w-2 h-2 rounded-full bg-info" />
            Especial
          </span>
        </div>
      </div>

      {/* Bandeja de Matriz 5 x 14 */}
      <div className="rounded-[var(--radius-panel)] bg-surface-recessed border border-border-subtle p-3 overflow-x-auto">
        <div
          className="grid gap-1.5 min-w-[940px]"
          style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
        >
          {Array.from({ length: totalKeys }, (_, idx) => {
            const r = Math.floor(idx / cols);
            const c = idx % cols;
            const rawLabel = resolveKeyLabelAt(idx, cols, rowLabels, keyLabels);
            const isUnused = isUnusedMatrixKey(rawLabel);
            const isUnidentified = /^Tecla\s+\d+$/i.test(rawLabel) || rawLabel.toLowerCase() === 'sin identificar';
            const keyLabel = isUnidentified ? `Tecla ${idx}` : rawLabel;
            const isSpecialKey =
              !isUnused && ((r === rows - 1 && c === cols - 1) || keyLabel === 'Fn' || keyLabel.startsWith('Esp_'));
            const isSelected = selectedIndices.has(idx);

            const keyData = matrixState[idx] ?? DEFAULT_KEY_VALUES;
            const actuationRaw = keyData['actuationRaw'] ?? DEFAULT_KEY_VALUES.actuationRaw;
            const rtEnabled = keyData['rtEnabled'] ?? DEFAULT_KEY_VALUES.rtEnabled;
            const rtPressRaw = keyData['rtPressRaw'] ?? DEFAULT_KEY_VALUES.rtPressRaw;
            const rtReleaseRaw = keyData['rtReleaseRaw'] ?? DEFAULT_KEY_VALUES.rtReleaseRaw;
            const isRtOn = rtEnabled === 1;

            const savedKeyData = savedMatrixState[idx];
            const isPending =
              !isUnused &&
              savedKeyData !== undefined &&
              (actuationRaw !== savedKeyData['actuationRaw'] ||
                rtEnabled !== savedKeyData['rtEnabled'] ||
                rtPressRaw !== savedKeyData['rtPressRaw'] ||
                rtReleaseRaw !== savedKeyData['rtReleaseRaw']);

            const isCustom = !isUnused && isKeyCustomized(keyData);

            return (
              <button
                key={idx}
                type="button"
                disabled={disabled}
                aria-pressed={isSelected}
                onClick={(e) => toggleSelectKey(idx, e)}
                title={
                  isUnused
                    ? `Posicion sin switch en layout ANSI (idx ${idx})`
                    : `${isSpecialKey ? 'Tecla especial' : 'Tecla'} ${keyLabel} (idx ${idx}): Act ${(actuationRaw / 100).toFixed(2)} mm, RT ${isRtOn ? 'ON' : 'OFF'}, Pulsar ${(rtPressRaw / 100).toFixed(2)} mm, Soltar ${(rtReleaseRaw / 100).toFixed(2)} mm${isPending ? ' - Pendiente de aplicar' : ''}`
                }
                className={`flex flex-col items-stretch justify-between p-1.5 h-[82px] rounded-[var(--radius-control)] border text-left transition-colors duration-150 cursor-pointer relative focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 focus-visible:ring-offset-surface-recessed disabled:cursor-not-allowed ${
                  isSelected
                    ? 'border-accent bg-accent-soft text-text-primary ring-1 ring-accent/70'
                    : isUnused
                    ? 'border-dashed border-border-subtle bg-transparent text-text-muted/50 hover:border-border-default'
                    : isPending
                    ? 'border-warning-border bg-warning-soft text-text-primary ring-1 ring-warning/40'
                    : isSpecialKey
                    ? 'border-info-border bg-info-soft/40 hover:bg-info-soft/70 text-text-primary'
                    : isCustom
                    ? 'border-accent-border bg-surface-elevated hover:bg-surface-hover hover:border-accent text-text-primary'
                    : 'border-border-subtle bg-surface-elevated hover:bg-surface-hover hover:border-border-strong text-text-secondary'
                }`}
              >
                {/* Fila superior: Etiqueta + Metadatos */}
                <div className="w-full flex items-center justify-between gap-1">
                  <span
                    className={`font-sans whitespace-nowrap leading-none ${
                      isUnused
                        ? 'text-[9px] font-normal text-text-muted/60'
                        : keyLabel.length > 6
                        ? 'text-[9.5px] font-semibold text-text-primary'
                        : keyLabel.length > 4
                        ? 'text-[10.5px] font-semibold text-text-primary'
                        : 'text-[11.5px] font-semibold text-text-primary'
                    }`}
                  >
                    {keyLabel}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    {isPending && (
                      <span
                        aria-hidden="true"
                        className="w-1.5 h-1.5 rounded-full bg-warning shrink-0"
                        title="Cambio pendiente de aplicar"
                      />
                    )}
                    {isSpecialKey && (
                      <span className="text-[8px] font-mono px-1 rounded bg-info-soft text-info border border-info-border leading-tight">
                        ESP
                      </span>
                    )}
                    {!isUnidentified && (
                      <span className="text-[9px] font-mono tabular-nums text-text-muted leading-none shrink-0">
                        {idx}
                      </span>
                    )}
                  </div>
                </div>

                {/* Cuerpo compacto con los 3 valores + estado RT */}
                {isUnused ? (
                  <div className="w-full text-[10px] font-mono text-center text-text-muted/40 my-auto">-</div>
                ) : (
                  <div className="w-full flex flex-col items-center gap-0.5 font-mono tabular-nums leading-tight">
                    <span
                      className={
                        viewMode === 'actuation'
                          ? 'text-[10.5px] font-semibold text-accent-bright'
                          : 'text-[9.5px] font-normal text-text-muted'
                      }
                    >
                      {(actuationRaw / 100).toFixed(2)} mm
                    </span>

                    <span
                      className={`px-1 rounded-full text-[8px] whitespace-nowrap border leading-tight ${
                        isRtOn
                          ? viewMode === 'rapidTrigger'
                            ? 'bg-accent-soft text-accent-bright border-accent font-semibold'
                            : 'bg-accent-soft text-accent-bright border-accent-border font-medium'
                          : viewMode === 'rapidTrigger'
                          ? 'bg-surface-muted text-text-secondary border-border-default'
                          : 'bg-surface-recessed text-text-muted border-border-subtle'
                      }`}
                    >
                      {isRtOn ? 'RT ON' : 'RT OFF'}
                    </span>

                    <span
                      className={`text-[8.5px] whitespace-nowrap ${
                        isRtOn
                          ? viewMode === 'rapidTrigger'
                            ? 'text-accent-bright font-semibold'
                            : 'text-text-secondary font-medium'
                          : viewMode === 'rapidTrigger'
                          ? 'text-text-secondary/80'
                          : 'text-text-muted/75'
                      }`}
                    >
                      ↓{(rtPressRaw / 100).toFixed(2)} ↑{(rtReleaseRaw / 100).toFixed(2)}
                    </span>
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Panel de Edicion por Lote para Teclas Seleccionadas */}
      <div
        aria-disabled={panelDisabled}
        className={`@container rounded-[var(--radius-panel)] border border-border-subtle bg-surface-recessed p-4 space-y-3.5 transition-opacity ${
          noSelection ? 'opacity-85' : ''
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-xs font-semibold text-text-primary">
              Configurar teclas seleccionadas
            </h3>
            <span
              className={`px-2 py-0.5 rounded-full text-[11px] font-mono tabular-nums border ${
                noSelection
                  ? 'bg-surface-card border-border-subtle text-text-muted'
                  : 'bg-accent-soft border-accent-border text-accent-bright font-medium'
              }`}
            >
              {selectedIndices.size} {selectedIndices.size === 1 ? 'tecla' : 'teclas'}
            </span>
          </div>

          <button
            type="button"
            disabled={panelDisabled || !hasConcreteBatchField}
            onClick={handleApplyToSelected}
            className="h-8 px-3.5 rounded-[var(--radius-control)] bg-accent text-accent-contrast hover:bg-accent-bright text-xs font-semibold transition-colors duration-150 cursor-pointer disabled:bg-surface-elevated disabled:text-text-muted disabled:border disabled:border-border-subtle disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface-recessed"
          >
            Asignar a seleccionadas
          </button>
        </div>

        {noSelection && (
          <p className="text-xs text-text-muted">
            Ninguna tecla seleccionada. Haz clic en una o varias teclas de la matriz para inspeccionar o editar sus valores reales.
          </p>
        )}

        <div className="grid grid-cols-1 @lg:grid-cols-2 @4xl:grid-cols-4 gap-3">
          {fields.map((f) => {
            const fieldState: BatchFieldState = batchState[f.id] ?? { kind: 'empty' };

            if (f.primitive === 'slider') {
              const minVal = f.min ?? (f.id === 'actuationRaw' ? 10 : 2);
              const maxVal = f.max ?? 400;
              const stepVal = f.step ?? 1;

              return (
                <PrecisionRangeField
                  key={f.id}
                  label={f.label}
                  min={minVal}
                  max={maxVal}
                  step={stepVal}
                  fieldState={fieldState}
                  disabled={panelDisabled}
                  onChange={(nextVal) => handleBatchFieldChange(f.id, nextVal)}
                />
              );
            }

            if (f.primitive === 'toggle') {
              const isOn = fieldState.kind === 'value' && fieldState.value === 1;
              const isMixed = fieldState.kind === 'mixed';
              const toggleLabel =
                fieldState.kind === 'empty'
                  ? 'Sin seleccion'
                  : isMixed
                  ? 'Varios'
                  : isOn
                  ? 'Habilitado'
                  : 'Deshabilitado';

              return (
                <div
                  key={f.id}
                  className={`p-3.5 rounded-[var(--radius-control)] bg-surface-card border border-border-subtle flex flex-col justify-between gap-3 transition-opacity ${
                    panelDisabled ? 'opacity-55' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-text-secondary">{f.label}</span>
                    <span
                      className={`text-[11px] font-medium ${
                        isMixed
                          ? 'px-2 py-0.5 rounded-full bg-warning-soft border border-warning-border text-warning-bright font-mono'
                          : isOn
                          ? 'text-accent-bright'
                          : 'text-text-muted'
                      }`}
                    >
                      {toggleLabel}
                    </span>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={isMixed ? 'mixed' : isOn}
                    aria-label={f.label}
                    disabled={panelDisabled}
                    onClick={() => {
                      const nextToggle = isOn ? 0 : 1;
                      handleBatchFieldChange(f.id, nextToggle);
                    }}
                    className={`w-full h-9 px-3 rounded-[var(--radius-control)] border flex items-center justify-between text-xs font-medium transition-colors duration-150 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                      isMixed
                        ? 'bg-warning-soft border-warning-border text-warning-bright hover:bg-warning/20'
                        : isOn
                        ? 'bg-accent-soft border-accent-border text-accent-bright hover:bg-accent/20'
                        : 'bg-surface-recessed border-border-default text-text-secondary hover:bg-surface-hover hover:text-text-primary'
                    }`}
                  >
                    <span>{isOn ? 'Desactivar RT' : 'Activar RT'}</span>
                    <span
                      aria-hidden="true"
                      className={`w-9 h-5 flex items-center rounded-full p-0.5 transition-colors duration-150 ${
                        isOn
                          ? 'bg-accent'
                          : isMixed
                          ? 'bg-warning/70'
                          : 'bg-surface-muted border border-border-default'
                      }`}
                    >
                      <span
                        className={`w-3.5 h-3.5 rounded-full shadow-xs transform transition-transform duration-150 ${
                          isOn
                            ? 'translate-x-4 bg-accent-contrast'
                            : isMixed
                            ? 'translate-x-2 bg-zinc-950'
                            : 'translate-x-0 bg-text-secondary'
                        }`}
                      />
                    </span>
                  </button>
                </div>
              );
            }

            return null;
          })}
        </div>
      </div>
    </div>
  );
};
