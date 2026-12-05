import React, { useState, useEffect, useRef } from 'react';
import type { DiscoveredPeripheral } from '../../core/hid/device-manager.js';
import type { HidReportEvent } from '../../core/hid/lab-monitor.js';
import { Terminal, Play, Square, Trash2, Info, AlertTriangle, Copy, Check } from 'lucide-react';

interface LabModeViewProps {
  readonly devices: readonly DiscoveredPeripheral[];
  readonly initialSelectedPath?: string;
}

interface EndpointSelectionItem {
  readonly path: string;
  readonly label: string;
  readonly deviceId: string;
}

export const LabModeView: React.FC<LabModeViewProps> = ({ devices, initialSelectedPath }) => {
  const [selectedPath, setSelectedPath] = useState<string>(initialSelectedPath || '');
  const [isMonitoring, setIsMonitoring] = useState(false);
  const [reports, setReports] = useState<readonly HidReportEvent[]>([]);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [autoScroll, setAutoScroll] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const logContainerRef = useRef<HTMLDivElement>(null);

  // Generar lista plana de endpoints para el selector
  const endpointList: EndpointSelectionItem[] = [];
  for (const dev of devices) {
    const devName =
      [dev.manufacturer, dev.product].filter(Boolean).join(' ') || `${dev.vendorIdHex}:${dev.productIdHex}`;
    for (const ep of dev.endpoints) {
      const up = ep.usagePageHex ?? `UP:${ep.usagePage}`;
      const u = ep.usageHex ?? `U:${ep.usage}`;
      endpointList.push({
        path: ep.path,
        label: `${devName} | Int ${ep.interface} | ${up} | ${u}`,
        deviceId: dev.id,
      });
    }
  }

  // Establecer endpoint por defecto si no hay ninguno seleccionado
  useEffect(() => {
    if (!selectedPath && endpointList.length > 0) {
      setSelectedPath(endpointList[0]!.path);
    }
  }, [endpointList, selectedPath]);

  // Manejar eventos del monitor via preload bridge
  useEffect(() => {
    if (!window.peripheralsHub) return;

    const unsubReport = window.peripheralsHub.onLabReport((report) => {
      setReports((prev) => [...prev.slice(-499), report]);
    });

    const unsubError = window.peripheralsHub.onLabError((errorMsg) => {
      setErrorBanner(errorMsg);
      setIsMonitoring(false);
    });

    return () => {
      unsubReport();
      unsubError();
      if (isMonitoring && window.peripheralsHub) {
        window.peripheralsHub.stopLabMonitoring().catch(() => {});
      }
    };
  }, [isMonitoring]);

  // Auto-scroll hacia el final
  useEffect(() => {
    if (autoScroll && logContainerRef.current) {
      logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
    }
  }, [reports, autoScroll]);

  const handleStartMonitoring = async () => {
    if (!selectedPath || !window.peripheralsHub) return;
    setErrorBanner(null);

    const result = await window.peripheralsHub.startLabMonitoring(selectedPath);
    if (result.success) {
      setIsMonitoring(true);
    } else {
      setErrorBanner(result.error ?? 'No se pudo iniciar el monitor pasivo.');
      setIsMonitoring(false);
    }
  };

  const handleStopMonitoring = async () => {
    if (!window.peripheralsHub) return;
    await window.peripheralsHub.stopLabMonitoring();
    setIsMonitoring(false);
  };

  const handleClearReports = () => {
    setReports([]);
  };

  const handleCopyHex = (report: HidReportEvent) => {
    navigator.clipboard.writeText(report.hexString);
    setCopiedId(report.id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="w-full max-w-[1380px] mx-auto px-6 py-6 flex flex-col flex-1 min-h-0 space-y-4">
        {/* Cabecera */}
        <header className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-border-subtle shrink-0">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <h1 className="text-[22px] font-semibold text-text-primary tracking-tight leading-none">
                Modo Laboratorio
              </h1>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border ${
                  isMonitoring
                    ? 'bg-accent-soft text-accent-bright border-accent-border'
                    : 'bg-surface-elevated text-text-secondary border-border-subtle'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`w-1.5 h-1.5 rounded-full ${isMonitoring ? 'bg-accent' : 'bg-text-muted'}`}
                />
                {isMonitoring ? 'Escuchando' : 'Solo lectura pasiva'}
              </span>
            </div>
            <p className="text-xs text-text-secondary">
              Monitoreo en vivo de reportes entrantes para diagnostico e ingenieria inversa de drivers HID.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isMonitoring ? (
              <button
                type="button"
                onClick={handleStopMonitoring}
                className="inline-flex items-center gap-2 h-8 px-3.5 rounded-[var(--radius-control)] bg-danger-soft border border-danger-border text-danger-bright text-xs font-medium hover:bg-danger/20 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger"
              >
                <Square aria-hidden="true" className="w-3.5 h-3.5 fill-current" />
                Detener escucha
              </button>
            ) : (
              <button
                type="button"
                disabled={!selectedPath}
                onClick={handleStartMonitoring}
                className="inline-flex items-center gap-2 h-8 px-3.5 rounded-[var(--radius-control)] bg-accent text-accent-contrast text-xs font-semibold hover:bg-accent-bright transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface-base"
              >
                <Play aria-hidden="true" className="w-3.5 h-3.5 fill-current" />
                Iniciar escucha pasiva
              </button>
            )}

            <button
              type="button"
              onClick={handleClearReports}
              title="Limpiar registro"
              aria-label="Limpiar registro de reportes"
              className="h-8 w-8 inline-flex items-center justify-center rounded-[var(--radius-control)] bg-surface-elevated border border-border-default hover:bg-surface-hover hover:border-border-strong text-text-secondary hover:text-text-primary transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <Trash2 aria-hidden="true" className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Aviso de limitacion tecnica obligatorio */}
        <div className="rounded-[var(--radius-panel)] border border-border-subtle bg-surface-card p-3.5 flex items-start gap-3 text-xs leading-relaxed shrink-0">
          <Info aria-hidden="true" className="w-4 h-4 text-accent-bright shrink-0 mt-0.5" />
          <div className="text-text-secondary">
            <strong className="text-text-primary font-semibold">Limitacion tecnica:</strong> esta herramienta realiza lectura pasiva directa de los reportes HID entrantes emitidos por el hardware.{' '}
            <span className="text-text-primary">
              No intercepta ni captura el trafico USB saliente enviado por el software oficial del fabricante.
            </span>{' '}
            Para documentar comandos salientes, utiliza Wireshark con USBPcap segun{' '}
            <code className="text-text-primary font-mono">docs/protocol/README.md</code>.
          </div>
        </div>

        {/* Selector de Endpoint y Barra de Control */}
        <div className="flex flex-wrap items-center gap-4 bg-surface-card border border-border-subtle rounded-[var(--radius-card)] px-4 py-3 shrink-0">
          <div className="flex-1 min-w-[260px] flex items-center gap-3">
            <label htmlFor="lab-endpoint-select" className="text-xs font-medium text-text-secondary shrink-0">
              Endpoint HID
            </label>
            <select
              id="lab-endpoint-select"
              value={selectedPath}
              disabled={isMonitoring}
              onChange={(e) => setSelectedPath(e.target.value)}
              className="w-full h-8 text-xs font-mono bg-surface-recessed border border-border-default rounded-[var(--radius-control)] px-2.5 text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
            >
              {endpointList.map((ep) => (
                <option key={ep.path} value={ep.path}>
                  {ep.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-4 shrink-0 text-xs">
            <label className="flex items-center gap-2 cursor-pointer text-text-secondary hover:text-text-primary">
              <input
                type="checkbox"
                checked={autoScroll}
                onChange={(e) => setAutoScroll(e.target.checked)}
                className="accent-accent rounded cursor-pointer"
              />
              Auto-scroll
            </label>
            <span aria-hidden="true" className="h-4 w-px bg-border-subtle" />
            <span className="text-text-secondary">
              Reportes:{' '}
              <strong className="font-mono tabular-nums text-text-primary font-semibold">{reports.length}</strong>
            </span>
          </div>
        </div>

        {/* Error Banner si ocurrio fallo al abrir */}
        {errorBanner && (
          <div
            role="alert"
            className="rounded-[var(--radius-panel)] border border-danger-border bg-danger-soft px-4 py-3 flex items-center gap-2.5 text-xs text-danger-bright shrink-0"
          >
            <AlertTriangle aria-hidden="true" className="w-4 h-4 shrink-0" />
            <span>{errorBanner}</span>
          </div>
        )}

        {/* Visor de Reportes en Tiempo Real */}
        <div
          ref={logContainerRef}
          aria-label="Registro de reportes HID entrantes"
          className="flex-1 min-h-0 bg-surface-card border border-border-subtle rounded-[var(--radius-card)] p-4 font-mono text-xs overflow-y-auto space-y-1"
        >
          {reports.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-text-muted gap-2.5 font-sans">
              <div className="w-10 h-10 rounded-xl bg-surface-elevated border border-border-subtle flex items-center justify-center">
                <Terminal aria-hidden="true" className="w-4 h-4 text-text-muted" />
              </div>
              <p className="text-xs text-text-secondary">
                {isMonitoring
                  ? 'Esperando paquetes de entrada del dispositivo...'
                  : 'Monitor en espera. Pulsa "Iniciar escucha pasiva" para comenzar.'}
              </p>
            </div>
          ) : (
            reports.map((r) => {
              const dateStr = new Date(r.timestamp).toISOString().slice(11, 23);
              return (
                <div
                  key={r.id}
                  className="group flex items-start gap-3 py-1.5 px-2.5 rounded-[var(--radius-chip)] hover:bg-surface-hover/70 transition-colors border-b border-border-subtle/40"
                >
                  <span className="text-text-muted tabular-nums shrink-0">{dateStr}</span>
                  <span className="text-text-muted shrink-0 w-12">
                    ID: <span className="text-accent-bright">{r.reportId.toString(16).padStart(2, '0').toUpperCase()}</span>
                  </span>
                  <span className="text-text-muted shrink-0 w-12 tabular-nums">{r.length}B</span>
                  <span className="text-text-primary flex-1 break-all tracking-wider select-text">
                    {r.hexString}
                  </span>
                  <span className="text-text-muted shrink-0 max-w-xs truncate hidden md:inline-block">
                    {r.asciiString}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopyHex(r)}
                    aria-label="Copiar hexadecimal del reporte"
                    className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 p-1 rounded hover:text-accent-bright transition-opacity text-text-muted shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    title="Copiar Hex"
                  >
                    {copiedId === r.id ? (
                      <Check aria-hidden="true" className="w-3.5 h-3.5 text-accent-bright" />
                    ) : (
                      <Copy aria-hidden="true" className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
