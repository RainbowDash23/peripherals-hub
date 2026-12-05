import React from 'react';
import type { DiscoveredPeripheral, DeviceEndpointInfo } from '../../core/hid/device-manager.js';
import { Terminal, ShieldAlert, Cpu } from 'lucide-react';

interface UnsupportedDeviceViewProps {
  readonly device: DiscoveredPeripheral;
  readonly onOpenInLab: (endpoint: DeviceEndpointInfo) => void;
}

export const UnsupportedDeviceView: React.FC<UnsupportedDeviceViewProps> = ({
  device,
  onOpenInLab,
}) => {
  const displayName = [device.manufacturer, device.product].filter(Boolean).join(' ') || 'Dispositivo HID';

  return (
    <div className="flex flex-col h-full overflow-y-auto">
      <div className="w-full max-w-[1380px] mx-auto px-6 py-6 space-y-5">
        {/* Cabecera */}
        <header className="pb-4 border-b border-border-subtle space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[22px] font-semibold text-text-primary tracking-tight leading-none">
              {displayName}
            </h1>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-surface-elevated text-text-secondary border border-border-default">
              <ShieldAlert aria-hidden="true" className="w-3.5 h-3.5 text-text-muted" />
              Sin driver registrado
            </span>
          </div>
          <p className="text-xs text-text-secondary flex flex-wrap items-center gap-x-2">
            <span className="font-mono tabular-nums text-text-muted">
              {device.vendorIdHex}:{device.productIdHex}
            </span>
            <span aria-hidden="true" className="text-border-strong">·</span>
            <span>
              Detectado en el bus HID sin driver en <code className="font-mono text-text-primary">drivers/</code>.
            </span>
          </p>
        </header>

        {/* Tarjeta de Descriptores Base */}
        <section
          aria-label="Descriptores de hardware"
          className="rounded-[var(--radius-card)] bg-surface-card border border-border-subtle shadow-[var(--shadow-card)] overflow-hidden"
        >
          <div className="px-5 py-3.5 border-b border-border-subtle flex items-center gap-2">
            <Cpu aria-hidden="true" className="w-4 h-4 text-accent-bright" />
            <h2 className="text-sm font-semibold text-text-primary">Descriptores de hardware</h2>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-border-subtle">
            <div className="px-5 py-3.5 space-y-1">
              <span className="text-[11px] font-medium uppercase tracking-wider text-text-muted block">
                Vendor ID
              </span>
              <span className="text-xs font-mono tabular-nums text-text-primary block">
                {device.vendorIdHex} <span className="text-text-muted">({device.vendorId})</span>
              </span>
            </div>
            <div className="px-5 py-3.5 space-y-1">
              <span className="text-[11px] font-medium uppercase tracking-wider text-text-muted block">
                Product ID
              </span>
              <span className="text-xs font-mono tabular-nums text-text-primary block">
                {device.productIdHex} <span className="text-text-muted">({device.productId})</span>
              </span>
            </div>
            <div className="px-5 py-3.5 space-y-1">
              <span className="text-[11px] font-medium uppercase tracking-wider text-text-muted block">
                Firmware Release
              </span>
              <span className="text-xs font-mono tabular-nums text-text-primary block">{device.release}</span>
            </div>
            <div className="px-5 py-3.5 space-y-1">
              <span className="text-[11px] font-medium uppercase tracking-wider text-text-muted block">
                Serial Number
              </span>
              <span className="text-xs font-mono text-text-primary block">{device.serialNumber || 'N/A'}</span>
            </div>
          </div>
        </section>

        {/* Tabla de Endpoints e Interfaces */}
        <section
          aria-label="Endpoints e interfaces HID"
          className="rounded-[var(--radius-card)] bg-surface-card border border-border-subtle shadow-[var(--shadow-card)] overflow-hidden"
        >
          <div className="px-5 py-3.5 border-b border-border-subtle flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-text-primary">
              Endpoints e interfaces HID ({device.endpoints.length})
            </h2>
            <span className="text-xs text-text-muted">
              Selecciona una interfaz para inspeccionar en Modo Laboratorio
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface-recessed border-b border-border-subtle text-text-muted">
                <tr>
                  <th scope="col" className="px-5 py-2.5 font-medium">Interfaz</th>
                  <th scope="col" className="px-5 py-2.5 font-medium">Usage Page</th>
                  <th scope="col" className="px-5 py-2.5 font-medium">Usage</th>
                  <th scope="col" className="px-5 py-2.5 font-medium">Ruta del dispositivo</th>
                  <th scope="col" className="px-5 py-2.5 font-medium text-right">Accion</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle text-text-secondary">
                {device.endpoints.map((ep, idx) => (
                  <tr key={`${ep.path}-${idx}`} className="hover:bg-surface-hover/50 transition-colors">
                    <td className="px-5 py-3 font-mono tabular-nums text-text-primary">
                      {ep.interface === -1 ? 'N/A' : ep.interface}
                    </td>
                    <td className="px-5 py-3 font-mono tabular-nums">
                      {ep.usagePageHex ?? 'N/A'}{' '}
                      <span className="text-text-muted">({ep.usagePage ?? 'N/A'})</span>
                    </td>
                    <td className="px-5 py-3 font-mono tabular-nums">
                      {ep.usageHex ?? 'N/A'}{' '}
                      <span className="text-text-muted">({ep.usage ?? 'N/A'})</span>
                    </td>
                    <td className="px-5 py-3 font-mono truncate max-w-xs text-text-muted" title={ep.path}>
                      {ep.path}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => onOpenInLab(ep)}
                        className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[var(--radius-control)] bg-surface-elevated border border-border-default hover:bg-surface-hover hover:border-accent-border hover:text-accent-bright text-text-primary text-xs font-medium transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface-card"
                      >
                        <Terminal aria-hidden="true" className="w-3.5 h-3.5" />
                        Inspeccionar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
};
