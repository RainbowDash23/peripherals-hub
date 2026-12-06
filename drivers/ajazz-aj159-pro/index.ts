import type { DeviceConnection, DeviceState, Driver, DriverManifest } from '../../src/core/drivers/types.js';
import manifestData from './manifest.json' with { type: 'json' };
import {
  AJ159_CONTROL_INTERFACE,
  type Aj159DeviceReadSnapshot,
} from './protocol/codec.js';
import {
  readAj159ProState,
  type Aj159FeatureTransport,
  type Aj159ReadOptions,
} from './protocol/reader.js';

export const manifest = manifestData as unknown as DriverManifest;

export type Aj159ClosableTransport = Aj159FeatureTransport & {
  close(): void;
};

export interface AjazzAj159ProDriverOptions {
  readonly transportFactory?: (path: string) => Promise<Aj159ClosableTransport> | Aj159ClosableTransport;
  readonly readOptions?: Aj159ReadOptions;
}

export class AjazzAj159ProDriver implements Driver {
  public readonly manifest: DriverManifest = manifest;
  private connection: DeviceConnection | null = null;
  private snapshot: Aj159DeviceReadSnapshot | null = null;
  private hasHardwareRead: boolean = false;
  private activeReadPromise: Promise<DeviceState> | null = null;
  private readonly transportFactory?: (path: string) => Promise<Aj159ClosableTransport> | Aj159ClosableTransport;
  private readonly readOptions?: Aj159ReadOptions;

  constructor(options: AjazzAj159ProDriverOptions = {}) {
    this.transportFactory = options.transportFactory;
    this.readOptions = options.readOptions;
  }

  private async openHidTransport(path: string): Promise<Aj159ClosableTransport> {
    if (this.transportFactory) {
      return this.transportFactory(path);
    }
    const HID = await import('node-hid');
    return new HID.default.HID(path) as unknown as Aj159ClosableTransport;
  }

  public async connect(connection: DeviceConnection): Promise<void> {
    const iface = connection.descriptor.interface;
    if (iface !== undefined && iface !== -1 && iface !== AJ159_CONTROL_INTERFACE) {
      throw new Error(
        `Interfaz HID invalida para Ajazz AJ159 Pro: recibida interfaz ${iface}, se requiere interfaz ${AJ159_CONTROL_INTERFACE}.`
      );
    }

    if (this.connection?.path !== connection.path) {
      this.snapshot = null;
      this.hasHardwareRead = false;
    }

    this.connection = connection;
  }

  public async readState(): Promise<DeviceState> {
    const snap = this.snapshot;
    if (!snap) {
      return {
        connected: this.connection !== null,
        values: {
          hasHardwareRead: false,
          source: 'default',
          readAt: null,
          firmwareVersion: null,
          deviceInfo: null,
          dpiStages: null,
          pollingRate: null,
          buttons: null,
        },
      };
    }

    return {
      connected: this.connection !== null,
      values: {
        hasHardwareRead: this.hasHardwareRead,
        source: 'mouse',
        readAt: snap.readAt,
        firmwareVersion: snap.firmware.version,
        deviceInfo: {
          firmwareVersion: snap.firmware.version,
          firmwareMajor: snap.firmware.major,
          firmwareMinor: snap.firmware.minor,
          identifierHex: snap.identifier.identifierHex,
          rawHeaderBytes: snap.identifier.rawHeaderBytes,
          interfaceIndex: snap.interfaceIndex,
          mode: 'Cableado USB',
        },
        dpiStages: snap.dpi,
        pollingRate: snap.settings,
        buttons: snap.buttons,
      },
    };
  }

  /**
   * Ejecuta lectura en vivo de solo lectura mediante Feature Reports (64 bytes, Report ID 0, Interfaz 2).
   * Nunca emite comandos de escritura ni DFU.
   */
  public async readFromHardware(): Promise<DeviceState> {
    if (!this.connection || !this.connection.path) {
      throw new Error('No hay ruta HID enlazada para el Ajazz AJ159 Pro (interfaz 2).');
    }

    if (this.activeReadPromise) {
      return this.activeReadPromise;
    }

    const devicePath = this.connection.path;
    const readPromise = (async () => {
      const transport = await this.openHidTransport(devicePath);
      try {
        console.log(`[AjazzAj159ProDriver] Leyendo estado en vivo (solo lectura) en ${devicePath}...`);
        const snap = await readAj159ProState(transport, this.readOptions);
        this.snapshot = snap;
        this.hasHardwareRead = true;
        console.log(
          `[AjazzAj159ProDriver] Lectura exitosa: FW v${snap.firmware.version}, etapa activa ${snap.dpi.activeStage + 1}/${snap.dpi.stageCount}, polling ${snap.settings.pollingLabel}.`
        );
        return this.readState();
      } finally {
        try {
          transport.close();
        } catch {
          // Ignorar error al cerrar handle
        }
      }
    })();

    this.activeReadPromise = readPromise;
    try {
      return await readPromise;
    } finally {
      this.activeReadPromise = null;
    }
  }

  public async apply(_partialState: Record<string, unknown>): Promise<never> {
    throw new Error(
      'El driver Ajazz AJ159 Pro opera en modo solo lectura (Fase M1). No se permiten escrituras al hardware.'
    );
  }

  public async disconnect(): Promise<void> {
    this.connection = null;
    this.snapshot = null;
    this.hasHardwareRead = false;
  }
}

export default AjazzAj159ProDriver;
