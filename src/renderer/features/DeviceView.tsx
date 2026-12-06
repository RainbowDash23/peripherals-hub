import React, { useState, useEffect } from 'react';
import type { DiscoveredPeripheral, DeviceEndpointInfo } from '../../core/hid/device-manager.js';
import type { DriverChangeDifference } from '../../preload/index.js';
import { DynamicControl } from '../components/capabilities/DynamicControl.js';
import {
  Terminal,
  AlertTriangle,
  Save,
  AlertCircle,
  X,
  FolderOpen,
  FileUp,
  RefreshCw,
  Shield,
  Send,
  CheckCircle2,
} from 'lucide-react';

interface DeviceViewProps {
  readonly device: DiscoveredPeripheral;
  readonly onOpenInLab: (endpoint?: DeviceEndpointInfo) => void;
}

export const DeviceView: React.FC<DeviceViewProps> = ({ device, onOpenInLab }) => {
  const manifest = device.driverManifest;
  const capabilities = manifest?.capabilities ?? [];

  const [driverValues, setDriverValues] = useState<Record<string, unknown>>({});
  const [initialValues, setInitialValues] = useState<Record<string, unknown>>({});
  const [lastSentValues, setLastSentValues] = useState<Record<string, unknown>>({});
  const [lastSentAt, setLastSentAt] = useState<number | null>(null);
  const [allowHardwareWrite, setAllowHardwareWrite] = useState<boolean>(false);
  const [hasHardwareRead, setHasHardwareRead] = useState<boolean>(false);
  const [isReadingHardware, setIsReadingHardware] = useState<boolean>(false);
  const [isConfirmOpen, setIsConfirmOpen] = useState<boolean>(false);
  const [pendingChanges, setPendingChanges] = useState<readonly DriverChangeDifference[]>([]);
  const [isApplying, setIsApplying] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Cerrar modal con Escape para accesibilidad por teclado
  useEffect(() => {
    if (!isConfirmOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isApplying) {
        setIsConfirmOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isConfirmOpen, isApplying]);

  const formatTime = (ts: number): string => {
    const d = new Date(ts);
    const hh = d.getHours().toString().padStart(2, '0');
    const mm = d.getMinutes().toString().padStart(2, '0');
    return `${hh}:${mm}`;
  };

  const formatDateTime = (ts: number): string => {
    const d = new Date(ts);
    const dd = d.getDate().toString().padStart(2, '0');
    const mo = (d.getMonth() + 1).toString().padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${dd}/${mo}/${yyyy} ${formatTime(ts)}`;
  };

  const applyHardwareStateToView = (values: Record<string, unknown>, announce: boolean) => {
    setDriverValues(values);
    setInitialValues(JSON.parse(JSON.stringify(values)));
    setHasHardwareRead(true);

    if (typeof values['lastSentToHardwareAt'] === 'number') {
      setLastSentAt(values['lastSentToHardwareAt']);
      setLastSentValues(JSON.parse(JSON.stringify(values)));
    } else {
      setLastSentAt(null);
      setLastSentValues({});
    }

    if (announce) {
      const readTs = typeof values['readAt'] === 'number' ? values['readAt'] : Date.now();
      if (manifest?.id === 'ajazz-aj159-pro') {
        const fw = typeof values['firmwareVersion'] === 'string' ? ` (FW v${values['firmwareVersion']})` : '';
        setStatusMessage({
          type: 'success',
          text: `Configuracion leida del mouse a las ${formatTime(readTs)}${fw}.`,
        });
      } else {
        const ver = typeof values['protocolVersion'] === 'string' ? `v${values['protocolVersion']}` : '';
        const db = values['deadBand'] as { topRaw?: number; bottomRaw?: number } | null | undefined;
        const dbDesc =
          db && typeof db.topRaw === 'number' && typeof db.bottomRaw === 'number'
            ? `, zona muerta ${(db.topRaw / 100).toFixed(2)}/${(db.bottomRaw / 100).toFixed(2)} mm`
            : '';
        setStatusMessage({
          type: 'success',
          text: `Configuracion leida del teclado a las ${formatTime(readTs)}${ver ? ` (${ver}${dbDesc})` : ''}.`,
        });
      }
    }
  };

  // Cargar estado inicial del driver y ejecutar lectura automatica al abrir el dispositivo
  useEffect(() => {
    if (!manifest?.id || !window.peripheralsHub) {
      return;
    }

    let isMounted = true;
    window.peripheralsHub
      .getDriverState(manifest.id)
      .then(async (state) => {
        if (!isMounted) return;
        let alreadyRead = false;
        if (state && state.values) {
          setDriverValues(state.values);
          setInitialValues(JSON.parse(JSON.stringify(state.values)));
          alreadyRead = state.values['hasHardwareRead'] === true;
          setHasHardwareRead(alreadyRead);
          // allowHardwareWrite siempre desactivada por defecto al iniciar la app
          setAllowHardwareWrite(false);
          if (typeof state.values['lastSentToHardwareAt'] === 'number') {
            setLastSentAt(state.values['lastSentToHardwareAt']);
            setLastSentValues(JSON.parse(JSON.stringify(state.values)));
          } else {
            setLastSentAt(null);
            setLastSentValues({});
          }
        }

        const supportsAutoHardwareRead = manifest.id === 'mad60he' || manifest.id === 'ajazz-aj159-pro';
        if (supportsAutoHardwareRead && device.controlPath && !alreadyRead) {
          setIsReadingHardware(true);
          try {
            const hwState = await window.peripheralsHub!.readHardwareProfile(manifest.id);
            if (!isMounted) return;
            if (hwState && hwState.values) {
              applyHardwareStateToView(hwState.values, true);
            }
          } catch (readErr: unknown) {
            if (!isMounted) return;
            const msg = readErr instanceof Error ? readErr.message : String(readErr);
            setHasHardwareRead(false);
            setAllowHardwareWrite(false);
            setStatusMessage({
              type: 'error',
              text:
                manifest.id === 'ajazz-aj159-pro'
                  ? `No se pudo leer automaticamente del mouse: ${msg}. Pulsa "Leer del mouse" para reintentar.`
                  : `No se pudo leer automaticamente del teclado: ${msg}. Cierra la web oficial si esta abierta y pulsa "Leer del teclado".`,
            });
          } finally {
            if (isMounted) {
              setIsReadingHardware(false);
            }
          }
        }
      })
      .catch((err) => {
        console.warn('[DeviceView] No se pudo leer estado inicial del driver:', err);
      });

    return () => {
      isMounted = false;
    };
  }, [manifest?.id, device.id, device.controlPath]);

  // Lectura manual del estado real del teclado (sin requerir interruptor de escritura)
  const handleReadFromKeyboard = async () => {
    if (!manifest?.id || !window.peripheralsHub) return;
    setIsReadingHardware(true);
    setStatusMessage(null);
    try {
      const hwState = await window.peripheralsHub.readHardwareProfile(manifest.id);
      if (hwState && hwState.values) {
        applyHardwareStateToView(hwState.values, true);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatusMessage({
        type: 'error',
        text:
          manifest.id === 'ajazz-aj159-pro'
            ? `Error al leer del mouse: ${msg}. Verifica que el mouse este conectado por cable y vuelve a intentar.`
            : `Error al leer del teclado: ${msg}. Si la web del fabricante esta abierta, cierrala y vuelve a intentar.`,
      });
    } finally {
      setIsReadingHardware(false);
    }
  };

  const handleValueChange = (capabilityId: string, val: unknown) => {
    setDriverValues((prev) => ({
      ...prev,
      [capabilityId]: val,
      ...(capabilityId === 'analogMatrix' ? { keys: val } : {}),
      ...(capabilityId === 'keys' ? { analogMatrix: val } : {}),
    }));
    setStatusMessage(null);
  };

  // Importar perfil desde captura JSON
  const handleImportCapture = async () => {
    if (!manifest?.id || !window.peripheralsHub) return;
    try {
      const imported = await window.peripheralsHub.importDriverCapture(manifest.id);
      if (imported && imported.keys) {
        const now = imported.importedAt ?? Date.now();
        setDriverValues((prev) => ({
          ...prev,
          keys: imported.keys,
          analogMatrix: imported.keys,
          source: 'capture',
          importedAt: now,
          importedFileName: null,
        }));
        const summaryDesc = imported.summary?.description ?? `${imported.keys.length} teclas`;
        setStatusMessage({
          type: 'success',
          text: `Captura importada con exito (${summaryDesc}). Recuerda guardar o aplicar al teclado para confirmar los cambios.`,
        });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatusMessage({ type: 'error', text: `Error al importar captura: ${msg}` });
    }
  };

  // Importar exportacion oficial .mad-keyboard-config (solo carga local en borrador, nunca escribe al hardware)
  const handleImportKeyboardConfig = async () => {
    if (!manifest?.id || !window.peripheralsHub) return;
    try {
      const imported = await window.peripheralsHub.importKeyboardConfig(manifest.id);
      if (imported && imported.keys) {
        setDriverValues((prev) => ({
          ...prev,
          keys: imported.keys,
          analogMatrix: imported.keys,
          keyLabels: imported.keyLabels,
          source: imported.source,
          importedAt: imported.importedAt,
          importedFileName: imported.importedFileName,
          protocolVersion: imported.protocolVersion,
          deadBand: imported.deadBand,
          profileName: imported.name,
        }));
        setStatusMessage({
          type: 'success',
          text: `Archivo importado (${imported.importedFileName}): ${imported.summary.description}. Perfil cargado en borrador sin enviar al teclado.`,
        });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatusMessage({ type: 'error', text: `Error al importar configuracion: ${msg}` });
    }
  };

  // Solicitar preparacion de aplicacion y calculo de diferencias
  const handleOpenConfirm = async () => {
    if (!manifest?.id || !window.peripheralsHub) {
      return;
    }

    try {
      const payload = {
        keys: driverValues['analogMatrix'] ?? driverValues['keys'],
        keyLabels: driverValues['keyLabels'],
        allowHardwareWrite,
      };

      const plan = await window.peripheralsHub.prepareDriverApply(manifest.id, payload);
      setPendingChanges(plan.changes);
      setIsConfirmOpen(true);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatusMessage({ type: 'error', text: `Error de validacion: ${msg}` });
    }
  };

  // Confirmar y aplicar en el driver
  const handleConfirmApply = async () => {
    if (!manifest?.id || !window.peripheralsHub) {
      return;
    }

    setIsApplying(true);
    try {
      const payload = {
        keys: driverValues['analogMatrix'] ?? driverValues['keys'],
        keyLabels: driverValues['keyLabels'],
        source: driverValues['source'],
        importedAt: driverValues['importedAt'],
        readAt: driverValues['readAt'],
        importedFileName: driverValues['importedFileName'],
        protocolVersion: driverValues['protocolVersion'],
        deadBand: driverValues['deadBand'],
        profileName: driverValues['profileName'],
        allowHardwareWrite: hasHardwareRead && allowHardwareWrite,
        writeToHardware: hasHardwareRead && allowHardwareWrite,
      };

      const res = await window.peripheralsHub.applyDriverSettings(manifest.id, payload);
      setInitialValues(JSON.parse(JSON.stringify(driverValues)));
      setIsConfirmOpen(false);

      if (res.hardwareWritten) {
        setLastSentAt(res.appliedAt);
        setLastSentValues(JSON.parse(JSON.stringify(driverValues)));
        const t13Info = res.transmission ? `${res.transmission.table13ChunksSent}/${res.transmission.table13TotalChunks} trozos de Tabla 13` : '';
        const t14Info = res.transmission ? `${res.transmission.table14ChunksSent}/${res.transmission.table14TotalChunks} trozos de Tabla 14` : '';
        setStatusMessage({
          type: 'success',
          text: `Cambios aplicados y confirmados por eco: ${t13Info} y ${t14Info} enviados al teclado a las ${formatTime(res.appliedAt)}.`,
        });
      } else {
        setStatusMessage({
          type: 'success',
          text: 'Perfil guardado con exito en el hub (solo local, sin transmision al teclado).',
        });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatusMessage({ type: 'error', text: `Fallo al aplicar: ${msg}` });
    } finally {
      setIsApplying(false);
    }
  };

  const hasWritableCapabilities = capabilities.some((cap) => cap.primitive !== 'readonly');
  const isReadOnlyDevice = capabilities.length > 0 && !hasWritableCapabilities;
  const hasUnsavedChanges = hasWritableCapabilities && JSON.stringify(driverValues) !== JSON.stringify(initialValues);
  const writeArmed = hasWritableCapabilities && allowHardwareWrite && hasHardwareRead;

  const secondaryBtnClass =
    'inline-flex items-center gap-1.5 h-8 px-3 rounded-[var(--radius-control)] bg-surface-elevated border border-border-default hover:bg-surface-hover hover:border-border-strong text-text-primary text-xs font-medium whitespace-nowrap transition-colors duration-150 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface-base';

  return (
    <div className="flex flex-col h-full overflow-y-auto">
      <div className="w-full max-w-[1380px] mx-auto px-5 xl:px-6 py-5 xl:py-6 space-y-5">
        {/* Cabecera del dispositivo */}
        <header className="flex flex-col xl:flex-row xl:items-center justify-between gap-3.5 pb-4 border-b border-border-subtle">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-[22px] font-semibold text-text-primary tracking-tight leading-none">
                {manifest?.name ?? device.product ?? 'Periferico'}
              </h1>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-accent-soft text-accent-bright border border-accent-border">
                <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-accent" />
                Conectado
              </span>
              {manifest?.category && (
                <span className="text-xs text-text-muted capitalize">
                  {manifest.category === 'keyboard' ? 'Teclado' : manifest.category === 'mouse' ? 'Mouse' : manifest.category}
                </span>
              )}
            </div>
            <p className="text-xs text-text-secondary flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="font-mono tabular-nums text-text-muted">
                {device.vendorIdHex}:{device.productIdHex}
              </span>
              <span aria-hidden="true" className="text-border-strong">·</span>
              <span>
                Driver <span className="font-mono text-text-primary">{manifest?.id}</span> v{manifest?.version}
              </span>
              <span aria-hidden="true" className="text-border-strong">·</span>
              <span>
                Canal de control: {device.controlPath ? 'enlazado' : 'no detectado'}{' '}
                <span className="font-mono text-text-muted">
                  ({manifest?.controlInterface.usagePage}/{manifest?.controlInterface.usage})
                </span>
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {manifest?.id === 'mad60he' && (
              <>
                <button
                  type="button"
                  disabled={!device.controlPath || isReadingHardware || isApplying}
                  onClick={handleReadFromKeyboard}
                  title="Leer configuracion actual directamente del teclado (sin escribir)"
                  className={secondaryBtnClass}
                >
                  <RefreshCw
                    aria-hidden="true"
                    className={`w-3.5 h-3.5 ${isReadingHardware ? 'animate-spin text-accent-bright' : 'text-text-secondary'}`}
                  />
                  {isReadingHardware ? 'Leyendo...' : 'Leer del teclado'}
                </button>

                <button
                  type="button"
                  disabled={isReadingHardware || isApplying}
                  onClick={handleImportKeyboardConfig}
                  title="Cargar archivo .mad-keyboard-config exportado del driver web oficial"
                  aria-label="Importar configuracion del teclado desde archivo .mad-keyboard-config"
                  className={secondaryBtnClass}
                >
                  <FileUp aria-hidden="true" className="w-3.5 h-3.5 text-text-secondary" />
                  Importar config web
                </button>
              </>
            )}

            {manifest?.id === 'ajazz-aj159-pro' && (
              <button
                type="button"
                disabled={!device.controlPath || isReadingHardware}
                onClick={handleReadFromKeyboard}
                title="Leer configuracion actual directamente del mouse (solo lectura, sin escribir)"
                className={secondaryBtnClass}
              >
                <RefreshCw
                  aria-hidden="true"
                  className={`w-3.5 h-3.5 ${isReadingHardware ? 'animate-spin text-accent-bright' : 'text-text-secondary'}`}
                />
                {isReadingHardware ? 'Leyendo...' : 'Leer del mouse'}
              </button>
            )}

            {manifest?.id === 'mad60he' && (
              <button
                type="button"
                onClick={handleImportCapture}
                title="Cargar valores de teclas desde una captura JSON"
                className={secondaryBtnClass}
              >
                <FolderOpen aria-hidden="true" className="w-3.5 h-3.5 text-text-secondary" />
                Importar captura
              </button>
            )}

            <button
              type="button"
              onClick={() => onOpenInLab()}
              className={secondaryBtnClass}
            >
              <Terminal aria-hidden="true" className="w-3.5 h-3.5 text-text-secondary" />
              Laboratorio
            </button>

            {hasUnsavedChanges && (
              <button
                type="button"
                onClick={handleOpenConfirm}
                className={`inline-flex items-center gap-1.5 h-8 px-3.5 rounded-[var(--radius-control)] text-xs font-semibold transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-surface-base ${
                  writeArmed
                    ? 'bg-warning text-zinc-950 hover:bg-warning-bright focus-visible:ring-warning'
                    : 'bg-accent text-accent-contrast hover:bg-accent-bright focus-visible:ring-accent'
                }`}
              >
                {writeArmed ? (
                  <Send aria-hidden="true" className="w-3.5 h-3.5" />
                ) : (
                  <Save aria-hidden="true" className="w-3.5 h-3.5" />
                )}
                {writeArmed ? 'Guardar y escribir al dispositivo' : 'Guardar en hub'}
              </button>
            )}
          </div>
        </header>

        {/* Banner de estado */}
        {statusMessage && (
          <div
            role="status"
            aria-live="polite"
            className={`px-4 py-3 rounded-[var(--radius-panel)] border text-xs flex items-center justify-between gap-3 ${
              statusMessage.type === 'success'
                ? 'bg-accent-soft border-accent-border text-accent-bright'
                : 'bg-danger-soft border-danger-border text-danger-bright'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              {statusMessage.type === 'success' ? (
                <CheckCircle2 aria-hidden="true" className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle aria-hidden="true" className="w-4 h-4 shrink-0" />
              )}
              <span className="leading-relaxed">{statusMessage.text}</span>
            </div>
            <button
              type="button"
              aria-label="Cerrar aviso"
              onClick={() => setStatusMessage(null)}
              className="p-1 rounded-md text-text-secondary hover:text-text-primary hover:bg-white/5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <X aria-hidden="true" className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Tarjeta de estado del perfil y seguridad de escritura */}
        <section
          aria-label="Estado del perfil y control de escritura"
          className="rounded-[var(--radius-card)] bg-surface-card border border-border-subtle shadow-[var(--shadow-card)] p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4"
        >
          <div className="space-y-2 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-text-primary mr-1">
                Estado del perfil
              </span>

              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border ${
                  lastSentAt
                    ? 'bg-accent-soft text-accent-bright border-accent-border'
                    : 'bg-surface-elevated text-text-secondary border-border-subtle'
                }`}
              >
                <Shield aria-hidden="true" className="w-3 h-3" />
                {isReadOnlyDevice
                  ? 'Modo solo lectura'
                  : lastSentAt
                  ? `Enviado al dispositivo (${formatTime(lastSentAt)})`
                  : 'Solo local en el hub'}
              </span>

              {driverValues['source'] === 'keyboard' && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-accent-soft text-accent-bright border border-accent-border">
                  <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-accent" />
                  Leido del teclado
                  {typeof driverValues['readAt'] === 'number' && (
                    <span className="font-mono tabular-nums text-[11px] opacity-85">
                      {formatDateTime(driverValues['readAt'] as number)}
                    </span>
                  )}
                </span>
              )}

              {driverValues['source'] === 'mouse' && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-accent-soft text-accent-bright border border-accent-border">
                  <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-accent" />
                  Leido del mouse
                  {typeof driverValues['readAt'] === 'number' && (
                    <span className="font-mono tabular-nums text-[11px] opacity-85">
                      {formatDateTime(driverValues['readAt'] as number)}
                    </span>
                  )}
                </span>
              )}

              {driverValues['source'] === 'imported-file' && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-info-soft text-info border border-info-border">
                  <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-info" />
                  Importado de archivo
                  {typeof driverValues['importedAt'] === 'number' && (
                    <span className="font-mono tabular-nums text-[11px] opacity-85">
                      {formatDateTime(driverValues['importedAt'] as number)}
                    </span>
                  )}
                </span>
              )}

              {driverValues['source'] === 'capture' && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-surface-elevated text-text-secondary border border-border-default">
                  Captura JSON
                  {typeof driverValues['importedAt'] === 'number' && (
                    <span className="font-mono tabular-nums text-[11px] text-text-muted">
                      {formatDateTime(driverValues['importedAt'] as number)}
                    </span>
                  )}
                </span>
              )}

              {(!driverValues['source'] || driverValues['source'] === 'default') && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs text-text-muted bg-surface-recessed border border-border-subtle">
                  Perfil local por defecto
                </span>
              )}

              {!isReadOnlyDevice &&
                (hasUnsavedChanges ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-warning-soft text-warning-bright border border-warning-border">
                    <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-warning" />
                    Cambios pendientes
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs text-text-muted bg-surface-recessed border border-border-subtle">
                    Sin cambios pendientes
                  </span>
                ))}
            </div>

            <p className="text-xs text-text-secondary leading-relaxed max-w-3xl">
              {isReadOnlyDevice
                ? 'Este driver opera en modo solo lectura: consulta el estado actual del mouse sin enviar comandos de escritura.'
                : lastSentAt
                ? `Perfil transmitido y verificado por eco en el dispositivo a las ${formatTime(lastSentAt)}. Las ediciones posteriores se mantienen en borrador hasta guardar o aplicar.`
                : 'El perfil actual permanece exclusivamente en el hub. Ningun parametro se envia al dispositivo sin confirmacion explicita.'}
              {driverValues['source'] === 'imported-file' && typeof driverValues['importedFileName'] === 'string'
                ? ` Archivo cargado: ${driverValues['importedFileName']}${
                    typeof driverValues['protocolVersion'] === 'string'
                      ? ` (protocolo v${driverValues['protocolVersion']})`
                      : ''
                  }.`
                : ''}
            </p>
          </div>

          {/* Interruptor de proteccion de escritura (oculto si el driver no declara capacidades escribibles) */}
          {hasWritableCapabilities && (
            <div className="flex flex-col items-start xl:items-end gap-1.5 shrink-0">
              <button
                type="button"
                role="switch"
                aria-checked={writeArmed}
                disabled={!hasHardwareRead || isReadingHardware}
                onClick={() => {
                  if (!hasHardwareRead) return;
                  setAllowHardwareWrite((prev) => !prev);
                }}
                title={
                  hasHardwareRead
                    ? 'Habilitar o deshabilitar el envio real al dispositivo'
                    : 'Lee primero el estado actual del dispositivo antes de habilitar escrituras'
                }
                className={`inline-flex items-center gap-3 px-3.5 py-2 rounded-[var(--radius-panel)] border text-xs whitespace-nowrap transition-colors duration-150 select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface-card ${
                  !hasHardwareRead || isReadingHardware
                    ? 'bg-surface-recessed border-border-subtle text-text-muted opacity-60 cursor-not-allowed'
                    : writeArmed
                    ? 'bg-warning-soft border-warning-border text-warning-bright hover:bg-warning/20 cursor-pointer'
                    : 'bg-surface-recessed border-border-default text-text-secondary hover:bg-surface-hover hover:text-text-primary cursor-pointer'
                }`}
              >
                <span className="font-medium">
                  Escritura al dispositivo:{' '}
                  <strong className={writeArmed ? 'text-warning-bright font-semibold' : 'text-text-primary font-medium'}>
                    {writeArmed ? 'Activada' : 'Desactivada'}
                  </strong>
                </span>
                <span
                  aria-hidden="true"
                  className={`w-9 h-5 flex items-center rounded-full p-0.5 transition-colors duration-150 ${
                    writeArmed ? 'bg-warning' : 'bg-surface-muted border border-border-default'
                  }`}
                >
                  <span
                    className={`w-3.5 h-3.5 rounded-full shadow-xs transform transition-transform duration-150 ${
                      writeArmed ? 'translate-x-4 bg-zinc-950' : 'translate-x-0 bg-text-secondary'
                    }`}
                  />
                </span>
              </button>

              {manifest?.id === 'mad60he' && !hasHardwareRead && (
                <span className="text-[11px] text-warning-bright/90 max-w-xs xl:text-right leading-snug">
                  Envio bloqueado: pulsa &quot;Leer del teclado&quot; para sincronizar el estado real antes de escribir.
                </span>
              )}
            </div>
          )}
        </section>

        {/* Capacidades declaradas */}
        <section aria-label="Capacidades del dispositivo" className="space-y-3">
          {capabilities.length === 0 ? (
            <div className="rounded-[var(--radius-card)] border border-border-subtle bg-surface-card p-8 text-center space-y-2.5">
              <div className="inline-flex w-10 h-10 items-center justify-center rounded-xl bg-surface-elevated border border-border-subtle text-text-muted">
                <AlertTriangle aria-hidden="true" className="w-5 h-5" />
              </div>
              <h2 className="text-sm font-semibold text-text-primary">Sin capacidades verificadas todavia</h2>
              <p className="text-xs text-text-secondary max-w-md mx-auto leading-relaxed">
                El manifest de este driver esta enlazado y listo, pero no tiene capacidades activas. Por seguridad de hardware, ninguna funcion se habilita hasta documentar sus paquetes USB en{' '}
                <code className="font-mono text-text-primary">docs/protocol/</code>.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {capabilities.map((cap) => {
                const val = driverValues[cap.id] ?? (cap.id === 'analogMatrix' ? driverValues['keys'] : undefined);
                const savedVal = initialValues[cap.id] ?? (cap.id === 'analogMatrix' ? initialValues['keys'] : undefined);
                const lastSentVal = lastSentValues[cap.id] ?? (cap.id === 'analogMatrix' ? lastSentValues['keys'] : undefined);
                const isFullWidthCap =
                  cap.primitive === 'key-matrix' ||
                  (cap.primitive === 'readonly' && Boolean(cap.preset?.startsWith('mouse')));
                return (
                  <div key={cap.id} className={isFullWidthCap ? 'w-full' : 'max-w-2xl'}>
                    <DynamicControl
                      capability={cap}
                      value={val}
                      savedValue={savedVal}
                      lastSentValue={lastSentVal}
                      keyLabels={Array.isArray(driverValues['keyLabels']) ? (driverValues['keyLabels'] as string[]) : null}
                      disabled={isApplying || isReadingHardware}
                      onChange={(newVal) => handleValueChange(cap.id, newVal)}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Resumen de Endpoints del Dispositivo */}
        <section
          aria-label="Endpoints USB detectados"
          className="rounded-[var(--radius-card)] bg-surface-card border border-border-subtle shadow-[var(--shadow-card)] overflow-hidden"
        >
          <div className="px-5 py-3.5 border-b border-border-subtle flex items-center justify-between">
            <h2 className="text-sm font-semibold text-text-primary">Endpoints USB detectados</h2>
            <span className="text-xs font-mono tabular-nums text-text-muted">
              {device.endpoints.length} {device.endpoints.length === 1 ? 'interfaz' : 'interfaces'}
            </span>
          </div>
          <div className="divide-y divide-border-subtle">
            {device.endpoints.map((ep, idx) => {
              const isControl = ep.path === device.controlPath;
              return (
                <div
                  key={`${ep.path}-${idx}`}
                  className={`px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs ${
                    isControl ? 'bg-accent-subtle' : ''
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="font-medium text-text-primary">
                      Interfaz <span className="font-mono tabular-nums">{ep.interface}</span>
                    </span>
                    {isControl && (
                      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium bg-accent-soft text-accent-bright border border-accent-border">
                        <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-accent" />
                        Canal de control
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-4 font-mono tabular-nums text-text-secondary">
                    <span>
                      <span className="text-text-muted">UsagePage:</span> {ep.usagePageHex ?? 'N/A'}
                    </span>
                    <span>
                      <span className="text-text-muted">Usage:</span> {ep.usageHex ?? 'N/A'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Modal de Confirmacion y Diferencias */}
      {isConfirmOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-apply-title"
        >
          <div className="w-full max-w-2xl rounded-2xl bg-surface-card border border-border-default shadow-[var(--shadow-modal)] flex flex-col max-h-[85vh] overflow-hidden">
            {/* Cabecera del Modal */}
            <div className="flex items-center justify-between border-b border-border-subtle px-5 py-4">
              <h3 id="confirm-apply-title" className="text-sm font-semibold text-text-primary">
                Confirmacion de aplicacion de perfil
              </h3>
              <button
                type="button"
                aria-label="Cerrar ventana de confirmacion"
                onClick={() => setIsConfirmOpen(false)}
                className="p-1 rounded-lg text-text-muted hover:text-text-primary hover:bg-surface-hover transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <X aria-hidden="true" className="w-4 h-4" />
              </button>
            </div>

            {/* Cuerpo del Modal */}
            <div className="p-5 space-y-4 overflow-y-auto">
              {/* Aviso critico obligatorio */}
              <div className="p-3.5 rounded-[var(--radius-panel)] bg-warning-soft border border-warning-border text-warning-bright text-xs flex items-start gap-3">
                <AlertCircle aria-hidden="true" className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <strong className="font-semibold block">Aviso importante previo a aplicar</strong>
                  <p className="text-text-secondary leading-relaxed">
                    Cierra por completo la pestana del driver web oficial antes de continuar. Tener ambas aplicaciones activas en paralelo causa interferencias en la recepcion de paquetes de eco del teclado.
                  </p>
                </div>
              </div>

              {/* Modo de seguridad de hardware */}
              <div
                className={`p-3.5 rounded-[var(--radius-panel)] border text-xs leading-relaxed flex items-start gap-2.5 ${
                  writeArmed
                    ? 'bg-warning-soft border-warning-border text-warning-bright'
                    : 'bg-surface-recessed border-border-subtle text-text-secondary'
                }`}
              >
                {writeArmed ? (
                  <Send aria-hidden="true" className="w-4 h-4 shrink-0 mt-0.5" />
                ) : (
                  <Shield aria-hidden="true" className="w-4 h-4 shrink-0 text-accent-bright mt-0.5" />
                )}
                <div>
                  {writeArmed ? (
                    <span>
                      Modo envio real activo: los paquetes seran transmitidos secuencialmente al teclado fisico (33 bytes con report ID 0 via write()) y validados contra el eco devuelto de 32 bytes. Si un eco falla o vence el tiempo limite, abortara inmediatamente sin reintentos.
                    </span>
                  ) : (
                    <span>
                      Modo seguro activo: los cambios seran validados y guardados en el perfil local sin emitir paquetes fisicos al teclado.
                    </span>
                  )}
                </div>
              </div>

              {/* Lista de cambios detectados */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-medium uppercase tracking-wider text-text-muted">
                    Diferencias detectadas
                  </h4>
                  <span className="text-xs font-mono tabular-nums text-text-secondary">
                    {pendingChanges.length}
                  </span>
                </div>

                {pendingChanges.length === 0 ? (
                  <p className="text-xs text-text-muted p-3.5 bg-surface-recessed rounded-[var(--radius-panel)] border border-border-subtle">
                    No se detectaron diferencias con respecto al perfil guardado actual.
                  </p>
                ) : (
                  <div className="max-h-60 overflow-y-auto rounded-[var(--radius-panel)] border border-border-subtle bg-surface-recessed divide-y divide-border-subtle">
                    {pendingChanges.map((change, idx) => (
                      <div key={idx} className="flex items-center justify-between px-3.5 py-2.5 text-xs gap-3">
                        <span className="text-text-primary">
                          <strong className="text-accent-bright font-semibold">{change.label}</strong>{' '}
                          <span className="font-mono text-text-muted text-[11px]">(idx {change.index})</span>
                          <span className="text-text-secondary"> · {change.field}</span>
                        </span>
                        <div className="flex items-center gap-2 font-mono tabular-nums shrink-0">
                          <span className="text-danger-bright line-through">
                            {change.field.includes('Actuacion') || change.field.includes('Pulsar') || change.field.includes('Rearme')
                              ? `${(change.previous / 100).toFixed(2)} mm`
                              : change.previous}
                          </span>
                          <span className="text-text-muted">-&gt;</span>
                          <span className="text-accent-bright font-semibold">
                            {change.field.includes('Actuacion') || change.field.includes('Pulsar') || change.field.includes('Rearme')
                              ? `${(change.next / 100).toFixed(2)} mm`
                              : change.next}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Pie del Modal */}
            <div className="flex items-center justify-end gap-2.5 border-t border-border-subtle px-5 py-3.5 bg-surface-recessed">
              <button
                type="button"
                onClick={() => setIsConfirmOpen(false)}
                className={secondaryBtnClass}
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isApplying || pendingChanges.length === 0}
                onClick={handleConfirmApply}
                className={`h-8 px-4 rounded-[var(--radius-control)] text-xs font-semibold transition-colors duration-150 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-surface-recessed ${
                  writeArmed
                    ? 'bg-warning text-zinc-950 hover:bg-warning-bright focus-visible:ring-warning'
                    : 'bg-accent text-accent-contrast hover:bg-accent-bright focus-visible:ring-accent'
                }`}
              >
                {isApplying
                  ? 'Procesando...'
                  : writeArmed
                  ? 'Confirmar y escribir al dispositivo'
                  : 'Confirmar y guardar en hub'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
