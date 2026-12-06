import React from 'react';

interface MouseDeviceInfoValue {
  readonly firmwareVersion: string;
  readonly identifierHex: string;
  readonly interfaceIndex: number;
  readonly mode: string;
}

interface MouseDpiStageValue {
  readonly index: number;
  readonly stageNumber: number;
  readonly dpiX: number;
  readonly dpiY: number;
  readonly active: boolean;
  readonly enabled: boolean;
  readonly color: {
    readonly r: number;
    readonly g: number;
    readonly b: number;
    readonly hex: string;
  };
}

interface MouseDpiConfigValue {
  readonly activeStage: number;
  readonly stageCount: number;
  readonly stages: readonly MouseDpiStageValue[];
}

interface MouseSettingsValue {
  readonly pollingCode: number;
  readonly pollingHz: number | null;
  readonly pollingLabel: string;
  readonly pollingKnown: boolean;
  readonly uninterpretedByte40: {
    readonly offset: number;
    readonly value: number;
    readonly hex: string;
    readonly status: string;
  };
}

interface MouseButtonEntryValue {
  readonly index: number;
  readonly slotName: string;
  readonly actionCode: number | null;
  readonly actionCodeHex: string;
  readonly actionLabel: string;
  readonly verified: boolean;
  readonly rawHex: string;
}

interface MouseRawSlotValue {
  readonly index: number;
  readonly rawHex: string;
}

interface MouseButtonsValue {
  readonly buttons: readonly MouseButtonEntryValue[];
  readonly extraRawSlots: readonly MouseRawSlotValue[];
}

export type MouseReadonlyPreset =
  | 'mouseDeviceInfo'
  | 'mouseDpiStages'
  | 'mousePollingRate'
  | 'mouseButtons';

export function isMouseReadonlyPreset(preset: string | undefined): preset is MouseReadonlyPreset {
  return (
    preset === 'mouseDeviceInfo' ||
    preset === 'mouseDpiStages' ||
    preset === 'mousePollingRate' ||
    preset === 'mouseButtons'
  );
}

interface MouseReadonlyControlProps {
  readonly preset: MouseReadonlyPreset;
  readonly label: string;
  readonly description?: string;
  readonly value: unknown;
}

export const MouseReadonlyControl: React.FC<MouseReadonlyControlProps> = ({
  preset,
  label,
  description,
  value,
}) => {
  if (!value || typeof value !== 'object') {
    return (
      <div className="rounded-[var(--radius-card)] bg-surface-card border border-border-subtle shadow-[var(--shadow-card)] p-5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-text-primary">{label}</h2>
          <span className="px-2 py-0.5 rounded-full text-[11px] bg-surface-recessed border border-border-subtle text-text-muted">
            Sin lectura
          </span>
        </div>
        {description && <p className="text-xs text-text-secondary">{description}</p>}
        <p className="text-xs text-text-muted pt-1">
          Pulsa &quot;Leer del mouse&quot; para consultar el estado real desde el dispositivo.
        </p>
      </div>
    );
  }

  if (preset === 'mouseDeviceInfo') {
    const info = value as MouseDeviceInfoValue;
    return (
      <div className="rounded-[var(--radius-card)] bg-surface-card border border-border-subtle shadow-[var(--shadow-card)] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-border-subtle flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-text-primary">{label}</h2>
            {description && <p className="text-xs text-text-secondary mt-0.5">{description}</p>}
          </div>
          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-surface-elevated border border-border-subtle text-text-secondary shrink-0">
            Solo lectura
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-border-subtle">
          <div className="px-5 py-3.5 space-y-1">
            <span className="text-[11px] font-medium uppercase tracking-wider text-text-muted block">
              Firmware (0x80)
            </span>
            <span className="text-sm font-mono tabular-nums font-semibold text-accent-bright block">
              v{info.firmwareVersion}
            </span>
          </div>
          <div className="px-5 py-3.5 space-y-1">
            <span className="text-[11px] font-medium uppercase tracking-wider text-text-muted block">
              Identificador (0x8F)
            </span>
            <span className="text-xs font-mono tabular-nums text-text-primary block">
              {info.identifierHex}
            </span>
          </div>
          <div className="px-5 py-3.5 space-y-1">
            <span className="text-[11px] font-medium uppercase tracking-wider text-text-muted block">
              Transporte verificado
            </span>
            <span className="text-xs text-text-primary block">
              {info.mode} · <span className="font-mono text-text-secondary">Interfaz {info.interfaceIndex}</span>
            </span>
          </div>
        </div>
      </div>
    );
  }

  if (preset === 'mouseDpiStages') {
    const dpi = value as MouseDpiConfigValue;
    return (
      <div className="@container rounded-[var(--radius-card)] bg-surface-card border border-border-subtle shadow-[var(--shadow-card)] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 pb-3.5 border-b border-border-subtle">
          <div className="space-y-0.5">
            <h2 className="text-sm font-semibold text-text-primary">{label}</h2>
            {description && <p className="text-xs text-text-secondary">{description}</p>}
          </div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-accent-soft text-accent-bright border border-accent-border font-mono tabular-nums">
            Etapa activa: {dpi.activeStage + 1} / {dpi.stageCount}
          </span>
        </div>

        <div className="grid grid-cols-2 @lg:grid-cols-4 gap-3">
          {dpi.stages.map((stage) => {
            const isAsymmetric = stage.dpiX !== stage.dpiY;
            return (
              <div
                key={stage.index}
                className={`p-3.5 rounded-[var(--radius-panel)] border flex flex-col justify-between gap-3 transition-colors ${
                  stage.active
                    ? 'bg-accent-soft border-accent ring-1 ring-accent/50'
                    : stage.enabled
                    ? 'bg-surface-elevated border-border-default'
                    : 'bg-surface-recessed border-border-subtle opacity-70'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-xs font-medium text-text-secondary">
                    <span
                      aria-hidden="true"
                      className="w-2.5 h-2.5 rounded-full border border-white/20 shrink-0"
                      style={{ backgroundColor: stage.color.hex }}
                    />
                    Etapa {stage.stageNumber}
                  </span>
                  {stage.active && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-accent text-accent-contrast">
                      Activa
                    </span>
                  )}
                </div>

                <div className="space-y-1">
                  <div className="text-lg font-mono tabular-nums font-semibold leading-none text-text-primary">
                    {stage.enabled ? (
                      <>
                        {stage.dpiX}
                        <span className="text-xs font-normal text-text-secondary ml-1">DPI</span>
                      </>
                    ) : (
                      <span className="text-sm font-normal text-text-muted">0 DPI</span>
                    )}
                  </div>
                  {isAsymmetric && (
                    <div className="text-[11px] font-mono tabular-nums text-text-secondary">
                      X: {stage.dpiX} · Y: {stage.dpiY}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between text-[11px] font-mono text-text-muted pt-1 border-t border-border-subtle">
                  <span>Color</span>
                  <span>{stage.color.hex}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (preset === 'mousePollingRate') {
    const settings = value as MouseSettingsValue;
    return (
      <div className="rounded-[var(--radius-card)] bg-surface-card border border-border-subtle shadow-[var(--shadow-card)] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-border-subtle">
          <h2 className="text-sm font-semibold text-text-primary">{label}</h2>
          {description && <p className="text-xs text-text-secondary mt-0.5">{description}</p>}
        </div>

        <div className="divide-y divide-border-subtle">
          <div className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <span className="text-xs font-medium text-text-primary block">Frecuencia de sondeo (byte 9)</span>
              <span className="text-[11px] text-text-muted block">
                Valores verificados por captura: 0x01 = 1000 Hz, 0x02 = 500 Hz.
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold font-mono tabular-nums border ${
                  settings.pollingKnown
                    ? 'bg-accent-soft text-accent-bright border-accent-border'
                    : 'bg-warning-soft text-warning-bright border-warning-border'
                }`}
              >
                {settings.pollingLabel}
              </span>
              <span className="text-[11px] font-mono text-text-muted">
                (0x{settings.pollingCode.toString(16).toUpperCase().padStart(2, '0')})
              </span>
            </div>
          </div>

          <div className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 bg-surface-recessed/50">
            <div className="space-y-0.5">
              <span className="text-xs font-medium text-text-secondary block">
                Byte {settings.uninterpretedByte40.offset} de 0xD3
              </span>
              <span className="text-[11px] text-text-muted block">
                Campo observado en captura pero sin verificacion independiente; no se muestra como ajuste activo.
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono tabular-nums text-text-primary">
                {settings.uninterpretedByte40.hex}
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] bg-surface-elevated border border-border-subtle text-text-muted">
                {settings.uninterpretedByte40.status}
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // mouseButtons
  const btns = value as MouseButtonsValue;
  return (
    <div className="rounded-[var(--radius-card)] bg-surface-card border border-border-subtle shadow-[var(--shadow-card)] overflow-hidden">
      <div className="px-5 py-3.5 border-b border-border-subtle flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-text-primary">{label}</h2>
          {description && <p className="text-xs text-text-secondary mt-0.5">{description}</p>}
        </div>
        <span className="text-xs font-mono tabular-nums text-text-muted">
          {btns.buttons.length} verificados
        </span>
      </div>

      <div className="divide-y divide-border-subtle">
        {btns.buttons.map((btn) => (
          <div key={btn.index} className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-6 h-6 rounded-[var(--radius-chip)] bg-surface-elevated border border-border-subtle inline-flex items-center justify-center font-mono tabular-nums text-[11px] text-text-secondary shrink-0">
                {btn.index + 1}
              </span>
              <span className="font-medium text-text-primary">{btn.slotName}</span>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-medium border ${
                  btn.verified
                    ? 'bg-accent-soft text-accent-bright border-accent-border'
                    : 'bg-warning-soft text-warning-bright border-warning-border font-mono'
                }`}
              >
                {btn.actionLabel}
              </span>
              <span className="text-[11px] font-mono tabular-nums text-text-muted">
                {btn.rawHex}
              </span>
            </div>
          </div>
        ))}
      </div>

      {btns.extraRawSlots.length > 0 && (
        <div className="px-5 py-3.5 bg-surface-recessed border-t border-border-subtle space-y-2">
          <span className="text-[11px] font-medium uppercase tracking-wider text-text-muted block">
            Entradas adicionales de 0xD0 (crudo, sin interpretar)
          </span>
          <div className="flex flex-wrap gap-2">
            {btns.extraRawSlots.map((slot) => (
              <span
                key={slot.index}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[var(--radius-chip)] bg-surface-card border border-border-subtle text-[11px] font-mono tabular-nums text-text-secondary"
              >
                <span className="text-text-muted">Slot {slot.index}:</span>
                <span className="text-text-primary">{slot.rawHex}</span>
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
