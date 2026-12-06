import React, { useState, useEffect } from 'react';
import type { DiscoveredPeripheral, DeviceEndpointInfo } from '../core/hid/device-manager.js';
import { DeviceView } from './features/DeviceView.js';
import { UnsupportedDeviceView } from './features/UnsupportedDeviceView.js';
import { LabModeView } from './features/LabModeView.js';
import { Mouse, Keyboard, Usb, Terminal, Cpu, Layers } from 'lucide-react';

export const App: React.FC = () => {
  const [devices, setDevices] = useState<readonly DiscoveredPeripheral[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isLabActive, setIsLabActive] = useState<boolean>(false);
  const [targetLabEndpoint, setTargetLabEndpoint] = useState<string | undefined>(undefined);
  const [appVersion, setAppVersion] = useState<string>('0.1.0');

  useEffect(() => {
    if (!window.peripheralsHub) {
      return;
    }

    window.peripheralsHub.getAppVersion().then(setAppVersion).catch(() => {});

    // Cargar dispositivos iniciales
    window.peripheralsHub
      .getPeripherals()
      .then((list) => {
        setDevices(list);
        if (list.length > 0 && !selectedId) {
          // Seleccionar por defecto el primer dispositivo soportado si existe, o el primero general
          const firstSupported = list.find((d) => d.status === 'supported');
          setSelectedId(firstSupported ? firstSupported.id : list[0]!.id);
        }
      })
      .catch(console.error);

    // Escuchar actualizaciones periodicas de polling
    const unsubscribe = window.peripheralsHub.onPeripheralsUpdated((updatedList) => {
      setDevices(updatedList);
      if (selectedId && !updatedList.some((d) => d.id === selectedId) && updatedList.length > 0) {
        setSelectedId(updatedList[0]!.id);
      }
    });

    return () => {
      unsubscribe();
    };
  }, [selectedId]);

  const selectedDevice = devices.find((d) => d.id === selectedId);

  const handleOpenInLab = (endpoint?: DeviceEndpointInfo) => {
    setIsLabActive(true);
    if (endpoint) {
      setTargetLabEndpoint(endpoint.path);
    } else if (selectedDevice?.controlPath) {
      setTargetLabEndpoint(selectedDevice.controlPath);
    } else if (selectedDevice && selectedDevice.endpoints.length > 0) {
      setTargetLabEndpoint(selectedDevice.endpoints[0]!.path);
    }
  };

  const supportedDevices = devices.filter((d) => d.status === 'supported');
  const unsupportedDevices = devices.filter((d) => d.status === 'unsupported');

  const getDeviceIcon = (dev: DiscoveredPeripheral, isSelected: boolean) => {
    const category = dev.driverManifest?.category;
    const iconColor = isSelected
      ? 'text-accent-bright'
      : dev.status === 'supported'
      ? 'text-text-secondary group-hover:text-text-primary'
      : 'text-text-muted group-hover:text-text-secondary';

    if (category === 'mouse') return <Mouse aria-hidden="true" className={`w-4 h-4 shrink-0 transition-colors ${iconColor}`} />;
    if (category === 'keyboard') return <Keyboard aria-hidden="true" className={`w-4 h-4 shrink-0 transition-colors ${iconColor}`} />;
    return <Usb aria-hidden="true" className={`w-4 h-4 shrink-0 transition-colors ${iconColor}`} />;
  };

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-surface-base text-text-primary text-sm font-sans select-none">
      {/* Barra Lateral (Rail de navegacion) */}
      <aside
        aria-label="Navegacion de perifericos"
        className="w-56 xl:w-64 shrink-0 bg-surface-rail border-r border-border-subtle flex flex-col justify-between"
      >
        <div className="flex flex-col flex-1 min-h-0 overflow-y-auto">
          {/* Marca del Hub */}
          <div className="px-4 py-4 flex items-center gap-3">
            <div className="w-8 h-8 rounded-[var(--radius-control)] bg-accent-soft border border-accent-border flex items-center justify-center shrink-0">
              <Cpu aria-hidden="true" className="w-4 h-4 text-accent-bright" />
            </div>
            <div className="min-w-0">
              <span className="font-semibold text-[15px] text-text-primary tracking-tight block leading-tight truncate">
                Peripherals Hub
              </span>
              <span className="text-[11px] text-text-muted block leading-tight mt-0.5">
                Control local HID
              </span>
            </div>
          </div>

          {/* Grupos de navegacion */}
          <nav className="px-3 pb-4 space-y-5 flex-1">
            {/* Dispositivos soportados */}
            <div>
              <div className="px-2.5 pb-1.5 flex items-center justify-between">
                <span className="text-[11px] font-medium uppercase tracking-wider text-text-muted">
                  Dispositivos
                </span>
                <span className="text-[11px] font-mono tabular-nums text-accent-bright">
                  {supportedDevices.length}
                </span>
              </div>
              <div className="space-y-1">
                {supportedDevices.length === 0 ? (
                  <div className="px-3 py-2.5 rounded-[var(--radius-panel)] bg-surface-card/60 border border-border-subtle text-xs text-text-muted">
                    Buscando perifericos con driver...
                  </div>
                ) : (
                  supportedDevices.map((dev) => {
                    const isSelected = !isLabActive && selectedId === dev.id;
                    const name = dev.driverManifest?.name ?? dev.product ?? 'Periferico';
                    return (
                      <button
                        key={dev.id}
                        type="button"
                        aria-current={isSelected ? 'page' : undefined}
                        onClick={() => {
                          setSelectedId(dev.id);
                          setIsLabActive(false);
                        }}
                        className={`group relative w-full text-left flex items-center gap-2.5 px-3 py-2.5 rounded-[var(--radius-panel)] transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 focus-visible:ring-offset-surface-rail ${
                          isSelected
                            ? 'bg-accent-soft text-text-primary'
                            : 'text-text-secondary hover:bg-surface-hover hover:text-text-primary'
                        }`}
                      >
                        {isSelected && (
                          <span
                            aria-hidden="true"
                            className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-accent"
                          />
                        )}
                        {getDeviceIcon(dev, isSelected)}
                        <div className="flex-1 min-w-0">
                          <span
                            className={`block truncate text-[13px] leading-snug ${
                              isSelected ? 'font-semibold text-text-primary' : 'font-medium text-text-secondary group-hover:text-text-primary'
                            }`}
                          >
                            {name}
                          </span>
                          <span className="block text-[11px] font-mono tabular-nums text-text-muted leading-tight mt-0.5">
                            {dev.vendorIdHex}:{dev.productIdHex}
                          </span>
                        </div>
                        <span
                          aria-hidden="true"
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                            dev.controlPath ? 'bg-accent' : 'bg-text-muted/50'
                          }`}
                        />
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Herramientas */}
            <div>
              <div className="px-2.5 pb-1.5">
                <span className="text-[11px] font-medium uppercase tracking-wider text-text-muted">
                  Herramientas
                </span>
              </div>
              <button
                type="button"
                aria-current={isLabActive ? 'page' : undefined}
                onClick={() => setIsLabActive(true)}
                className={`group relative w-full text-left flex items-center gap-2.5 px-3 py-2.5 rounded-[var(--radius-panel)] transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 focus-visible:ring-offset-surface-rail ${
                  isLabActive
                    ? 'bg-accent-soft text-text-primary'
                    : 'text-text-secondary hover:bg-surface-hover hover:text-text-primary'
                }`}
              >
                {isLabActive && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-accent"
                  />
                )}
                <Terminal
                  aria-hidden="true"
                  className={`w-4 h-4 shrink-0 transition-colors ${
                    isLabActive ? 'text-accent-bright' : 'text-text-secondary group-hover:text-text-primary'
                  }`}
                />
                <div className="flex-1 min-w-0">
                  <span
                    className={`block truncate text-[13px] leading-snug ${
                      isLabActive ? 'font-semibold text-text-primary' : 'font-medium text-text-secondary group-hover:text-text-primary'
                    }`}
                  >
                    Modo Laboratorio
                  </span>
                  <span className="block text-[11px] text-text-muted leading-tight mt-0.5">
                    Lectura pasiva HID
                  </span>
                </div>
              </button>
            </div>

            {/* Dispositivos sin soporte */}
            <div>
              <div className="px-2.5 pb-1.5 flex items-center justify-between">
                <span className="text-[11px] font-medium uppercase tracking-wider text-text-muted">
                  Sin soporte
                </span>
                <span className="text-[11px] font-mono tabular-nums text-text-muted">
                  {unsupportedDevices.length}
                </span>
              </div>
              <div className="space-y-1">
                {unsupportedDevices.length === 0 ? (
                  <div className="px-3 py-2 text-xs text-text-muted">
                    Ningun dispositivo adicional
                  </div>
                ) : (
                  unsupportedDevices.map((dev) => {
                    const isSelected = !isLabActive && selectedId === dev.id;
                    const name = [dev.manufacturer, dev.product].filter(Boolean).join(' ') || 'Dispositivo HID';
                    return (
                      <button
                        key={dev.id}
                        type="button"
                        aria-current={isSelected ? 'page' : undefined}
                        onClick={() => {
                          setSelectedId(dev.id);
                          setIsLabActive(false);
                        }}
                        className={`group relative w-full text-left flex items-center gap-2.5 px-3 py-2 rounded-[var(--radius-panel)] transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 focus-visible:ring-offset-surface-rail ${
                          isSelected
                            ? 'bg-accent-soft text-text-primary'
                            : 'text-text-secondary hover:bg-surface-hover hover:text-text-primary'
                        }`}
                      >
                        {isSelected && (
                          <span
                            aria-hidden="true"
                            className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-accent"
                          />
                        )}
                        {getDeviceIcon(dev, isSelected)}
                        <div className="flex-1 min-w-0">
                          <span
                            className={`block truncate text-xs leading-snug ${
                              isSelected ? 'font-medium text-text-primary' : 'text-text-secondary group-hover:text-text-primary'
                            }`}
                          >
                            {name}
                          </span>
                          <span className="block text-[11px] font-mono tabular-nums text-text-muted leading-tight mt-0.5">
                            {dev.vendorIdHex}:{dev.productIdHex} · {dev.endpoints.length} int
                          </span>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </nav>
        </div>

        {/* Tarjeta inferior de estado del sistema */}
        <div className="p-3">
          <div className="rounded-[var(--radius-card)] bg-surface-card border border-border-subtle divide-y divide-border-subtle text-xs">
            <div className="px-3.5 py-2.5 flex items-center justify-between">
              <span className="flex items-center gap-2 text-text-secondary font-medium">
                <span aria-hidden="true" className="w-2 h-2 rounded-full bg-accent" />
                Escaneo HID
              </span>
              <span className="font-mono tabular-nums text-[11px] text-text-muted">1.5 s</span>
            </div>
            <div className="px-3.5 py-2.5 flex items-center justify-between text-[11px] text-text-muted">
              <span className="font-mono tabular-nums">{devices.length} detectados</span>
              <span className="font-mono tabular-nums">v{appVersion}</span>
            </div>
          </div>
        </div>
      </aside>

      {/* Area Principal de Contenido */}
      <main className="flex-1 hub-workspace-canvas overflow-hidden flex flex-col min-w-0">
        {isLabActive ? (
          <LabModeView devices={devices} initialSelectedPath={targetLabEndpoint} />
        ) : selectedDevice ? (
          selectedDevice.status === 'supported' ? (
            <DeviceView key={selectedDevice.id} device={selectedDevice} onOpenInLab={handleOpenInLab} />
          ) : (
            <UnsupportedDeviceView key={selectedDevice.id} device={selectedDevice} onOpenInLab={handleOpenInLab} />
          )
        ) : (
          <div className="h-full flex flex-col items-center justify-center text-text-muted gap-3 p-6">
            <div className="w-12 h-12 rounded-2xl bg-surface-card border border-border-subtle flex items-center justify-center">
              <Layers aria-hidden="true" className="w-5 h-5 text-text-muted" />
            </div>
            <div className="text-center space-y-1">
              <p className="text-sm font-medium text-text-secondary">Ningun dispositivo seleccionado</p>
              <p className="text-xs text-text-muted">
                Selecciona un periferico en la barra lateral o abre el Modo Laboratorio.
              </p>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export default App;
