import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DriverManifestSchema } from '../../../src/core/drivers/schema.js';
import { AjazzAj159ProDriver, manifest, type Aj159ClosableTransport } from '../index.js';
import {
  AJ159_FEATURE_BUFFER_LENGTH,
  AJ159_READ_COMMANDS,
  AJ159_READ_SEQUENCE,
  AJ159_REPORT_ID,
  AJ159_REPORT_LENGTH,
  Aj159ResponseMismatchError,
  buildReadRequest,
  computeHeaderChecksum,
  frameFeatureReport,
  parseButtonsResponse,
  parseDpiResponse,
  parseFirmwareResponse,
  parseIdentifierResponse,
  parseSettingsResponse,
  verifyHeadedResponse,
} from './codec.js';
import { readAj159ProState, type Aj159FeatureTransport } from './reader.js';

interface FixtureExchange {
  readonly command: string;
  readonly name: string;
  readonly request: number[];
  readonly response: number[];
}

interface FixtureFile {
  readonly sourceCapture: string;
  readonly device: {
    readonly vendorId: string;
    readonly productId: string;
    readonly interface: number;
  };
  readonly exchanges: readonly FixtureExchange[];
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const FIXTURES_DIR = resolve(__dirname, 'fixtures');

function loadFixture(name: string): FixtureFile {
  return JSON.parse(readFileSync(resolve(FIXTURES_DIR, name), 'utf-8')) as FixtureFile;
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`Fallo de asercion: ${message}`);
  }
}

function arraysEqual(a: readonly number[] | Uint8Array, b: readonly number[] | Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

class ReplayAj159Transport implements Aj159FeatureTransport, Aj159ClosableTransport {
  public sentReports: number[][] = [];
  public getCalls: Array<{ reportId: number; length: number }> = [];
  public closed = false;
  public includeReportIdPrefix = true;
  public corruptFirstResponseForCommand: number | null = null;
  public alwaysCorruptCommand: number | null = null;
  public hangOnCommand: number | null = null;
  private attemptsByCommand = new Map<number, number>();
  private lastCommand: number | null = null;
  private readonly responsesByCmd: Map<number, number[]>;

  constructor(exchanges: readonly FixtureExchange[]) {
    this.responsesByCmd = new Map();
    for (const ex of exchanges) {
      const cmd = ex.request[0]!;
      this.responsesByCmd.set(cmd, ex.response);
    }
  }

  public sendFeatureReport(data: number[] | Buffer): number {
    const arr = Array.from(data);
    this.sentReports.push(arr);
    this.lastCommand = arr[1]!;
    const prev = this.attemptsByCommand.get(this.lastCommand) ?? 0;
    this.attemptsByCommand.set(this.lastCommand, prev + 1);
    return arr.length;
  }

  public getFeatureReport(reportId: number, reportLength: number): number[] | Promise<number[]> {
    this.getCalls.push({ reportId, length: reportLength });
    const cmd = this.lastCommand;
    assert(cmd !== null, 'getFeatureReport llamado sin sendFeatureReport previo');

    if (this.hangOnCommand === cmd) {
      return new Promise<number[]>(() => {
        // Nunca resuelve para probar timeout
      });
    }

    const base = this.responsesByCmd.get(cmd);
    assert(base !== undefined, `Sin respuesta fixture para comando 0x${cmd.toString(16)}`);

    const attempt = this.attemptsByCommand.get(cmd) ?? 1;
    const payload = [...base];

    if (this.alwaysCorruptCommand === cmd || (this.corruptFirstResponseForCommand === cmd && attempt === 1)) {
      if (cmd === AJ159_READ_COMMANDS.BUTTONS) {
        // Simular respuesta atrasada de 0xD3 en lugar de botones 0xD0
        payload[0] = AJ159_READ_COMMANDS.SETTINGS;
        payload[7] = (0xff - AJ159_READ_COMMANDS.SETTINGS) & 0xff;
      } else {
        // Alterar checksum en byte 7
        payload[7] = (payload[7]! ^ 0xff) & 0xff;
      }
    }

    return this.includeReportIdPrefix ? [AJ159_REPORT_ID, ...payload] : payload;
  }

  public close(): void {
    this.closed = true;
  }
}

export async function runAj159Tests(): Promise<boolean> {
  console.log('\n=== Iniciando Pruebas de Protocolo y Lector Ajazz AJ159 Pro ===');

  const lecturaFixture = loadFixture('aj159_lectura_completa.json');
  const polling500Fixture = loadFixture('aj159_polling_500hz.json');
  const buttonRemapFixture = loadFixture('aj159_boton_izq_remapeado.json');

  // 1. Validar manifest contra el esquema Zod del hub
  {
    const parsed = DriverManifestSchema.safeParse(manifest);
    assert(parsed.success, `Manifest AJ159 Pro invalido: ${parsed.success ? '' : parsed.error.message}`);
    assert(manifest.controlInterface.interface === 2, 'El manifest debe declarar interface === 2');
    assert(
      manifest.capabilities.every((c) => c.primitive === 'readonly'),
      'Todas las capacidades de Fase M1 deben ser readonly'
    );
    console.log('[Test] Manifest AJ159 Pro validado (interface 2, 4 capacidades readonly).');
  }

  // 2. Construccion de peticiones y checksum byte a byte contra las 5 peticiones reales capturadas
  {
    assert(lecturaFixture.exchanges.length === 5, 'El fixture de lectura debe tener 5 intercambios');
    for (let i = 0; i < AJ159_READ_SEQUENCE.length; i++) {
      const cmd = AJ159_READ_SEQUENCE[i]!;
      const expectedReq = lecturaFixture.exchanges[i]!.request;
      const built = buildReadRequest(cmd);
      assert(built.length === AJ159_REPORT_LENGTH, `Peticion 0x${cmd.toString(16)} debe medir 64 bytes`);
      assert(arraysEqual(built, expectedReq), `Peticion 0x${cmd.toString(16)} difiere byte a byte de la captura real`);

      let headerSum = 0;
      for (let b = 0; b < 8; b++) headerSum = (headerSum + built[b]!) & 0xff;
      assert(headerSum === 0xff, `sum(bytes 0..7) mod 256 debe ser 0xFF en peticion 0x${cmd.toString(16)}`);

      const framed = frameFeatureReport(built);
      assert(framed.length === AJ159_FEATURE_BUFFER_LENGTH, 'Frame de Feature Report debe medir 65 bytes');
      assert(framed[0] === AJ159_REPORT_ID, 'Report ID inicial debe ser 0x00');
    }
    assert(computeHeaderChecksum([0xd4, 0, 0, 0, 0, 0, 0]) === 0x2b, 'Checksum 0xD4 debe ser 0x2B');
    console.log('[Test] 5 peticiones de lectura (0x8F, 0xD4, 0xD3, 0xD0, 0x80) identicas byte a byte a la captura.');
  }

  // 3. Parseo individual y validacion de checksum de respuestas reales
  {
    const idRes = parseIdentifierResponse(lecturaFixture.exchanges[0]!.response);
    assert(idRes.identifierHex === 'DA 06 00 00 06 00', `Identificador inesperado: ${idRes.identifierHex}`);

    const dpiRes = parseDpiResponse(lecturaFixture.exchanges[1]!.response);
    assert(dpiRes.activeStage === 0, `activeStage esperado 0, recibido ${dpiRes.activeStage}`);
    assert(dpiRes.stageCount === 8, `stageCount esperado 8, recibido ${dpiRes.stageCount}`);
    assert(dpiRes.stages[0]!.dpiX === 3200 && dpiRes.stages[0]!.dpiY === 3200, 'Etapa 0 debe ser 3200 DPI');
    assert(dpiRes.stages[0]!.color.hex === '#FF0000' && dpiRes.stages[0]!.active === true, 'Etapa 0 activa #FF0000');
    assert(dpiRes.stages[4]!.dpiX === 1600 && dpiRes.stages[4]!.dpiY === 1600, 'Etapa 4 debe ser 1600 DPI');
    assert(dpiRes.stages[4]!.color.hex === '#FFFF00', 'Etapa 4 color #FFFF00');
    assert(dpiRes.stages[7]!.color.hex === '#FFFFFF', 'Etapa 7 color #FFFFFF');

    const settings1000 = parseSettingsResponse(lecturaFixture.exchanges[2]!.response);
    assert(settings1000.pollingCode === 1 && settings1000.pollingHz === 1000, 'Polling esperado 1000 Hz');
    assert(
      settings1000.uninterpretedByte40.value === 0x14 && settings1000.uninterpretedByte40.status === 'sin interpretar',
      'Byte 40 debe reportarse como 0x14 sin interpretar'
    );

    const settings500 = parseSettingsResponse(polling500Fixture.exchanges[0]!.response);
    assert(settings500.pollingCode === 2 && settings500.pollingHz === 500, 'Polling fixture 500 Hz esperado 500 Hz');

    // Polling desconocido: nunca inventar frecuencia, exponer codigo crudo
    const unknownPollingRaw = [...lecturaFixture.exchanges[2]!.response];
    unknownPollingRaw[9] = 0x08;
    const settingsUnknown = parseSettingsResponse(unknownPollingRaw);
    assert(
      settingsUnknown.pollingHz === null &&
        settingsUnknown.pollingKnown === false &&
        settingsUnknown.pollingLabel.includes('0x08'),
      `Polling desconocido mal manejado: ${settingsUnknown.pollingLabel}`
    );

    // Botones por defecto y remapeados
    const btnsDefault = parseButtonsResponse(lecturaFixture.exchanges[3]!.response);
    assert(btnsDefault.buttons.length === 5, 'Deben decodificarse exactamente 5 botones verificados');
    assert(btnsDefault.buttons[0]!.actionLabel === 'Clic izquierdo', 'Boton 0 debe ser Clic izquierdo');
    assert(btnsDefault.buttons[1]!.actionLabel === 'Clic derecho', 'Boton 1 debe ser Clic derecho');
    assert(btnsDefault.buttons[2]!.actionLabel === 'Clic central', 'Boton 2 debe ser Clic central');
    assert(btnsDefault.buttons[3]!.actionLabel === 'Lateral adelante', 'Boton 3 debe ser Lateral adelante (F4)');
    assert(btnsDefault.buttons[4]!.actionLabel === 'Lateral atras', 'Boton 4 debe ser Lateral atras (F3)');
    assert(btnsDefault.extraRawSlots.length === 5, 'Deben preservarse en crudo los 5 slots extra no nulos');
    assert(btnsDefault.extraRawSlots[0]!.rawHex === '14 00 00 00', 'Slot 5 crudo esperado 14 00 00 00');

    const btnsRemap = parseButtonsResponse(buttonRemapFixture.exchanges[0]!.response);
    assert(
      btnsRemap.buttons[0]!.actionCode === 0xf3 && btnsRemap.buttons[0]!.actionLabel === 'Lateral atras',
      'Fixture remapeado debe mostrar Boton 0 como Lateral atras (0xF3)'
    );

    const fwRes = parseFirmwareResponse(lecturaFixture.exchanges[4]!.response);
    assert(fwRes.version === '3.02' && fwRes.major === 3 && fwRes.minor === 2, `FW esperado 3.02, recibido ${fwRes.version}`);

    // Rechazo ante checksum corrupto
    let rejectedBadChecksum = false;
    try {
      const corrupted = new Uint8Array(lecturaFixture.exchanges[4]!.response);
      corrupted[7] = 0x00;
      verifyHeadedResponse(corrupted, AJ159_READ_COMMANDS.FIRMWARE);
    } catch (err: unknown) {
      rejectedBadChecksum = err instanceof Aj159ResponseMismatchError;
    }
    assert(rejectedBadChecksum, 'Debio rechazar respuesta con checksum invalido en byte 7');

    console.log('[Test] Parseo de 0x8F, 0xD4, 0xD3 (1000/500/desconocido), 0xD0 (normal y remapeado) y 0x80 verificado.');
  }

  // 4. Replay completo del flujo 0x8F -> 0xD4 -> 0xD3 -> 0xD0 -> 0x80 con prefijo Report ID 0x00 (65 bytes)
  {
    const transport = new ReplayAj159Transport(lecturaFixture.exchanges);
    const snap = await readAj159ProState(transport, { waitMs: 0, timeoutMs: 200, maxRetriesOnMismatch: 1 });
    assert(transport.sentReports.length === 5, `Se esperaban 5 sendFeatureReport, hubo ${transport.sentReports.length}`);
    assert(transport.getCalls.length === 5, `Se esperaban 5 getFeatureReport, hubo ${transport.getCalls.length}`);
    assert(
      transport.getCalls.every((c) => c.reportId === 0 && c.length === 65),
      'Todos los getFeatureReport deben usar reportId=0 y length=65'
    );
    assert(snap.firmware.version === '3.02', 'Snapshot firmware esperado 3.02');
    assert(snap.dpi.stages[0]!.dpiX === 3200 && snap.dpi.stages[4]!.dpiX === 1600, 'Snapshot DPI verificado');
    assert(snap.settings.pollingHz === 1000, 'Snapshot polling esperado 1000 Hz');
    console.log('[Test] Replay completo serie (0x8F -> 0xD4 -> 0xD3 -> 0xD0 -> 0x80) verificado.');
  }

  // 5. Reintento unico cuando una respuesta no corresponde (checksum o respuesta atrasada en 0xD0)
  {
    const transport = new ReplayAj159Transport(lecturaFixture.exchanges);
    transport.corruptFirstResponseForCommand = AJ159_READ_COMMANDS.DPI;
    const snap = await readAj159ProState(transport, { waitMs: 0, timeoutMs: 200, maxRetriesOnMismatch: 1 });
    assert(transport.sentReports.length === 6, `Se esperaban 6 envios (5 + 1 reintento), hubo ${transport.sentReports.length}`);
    assert(snap.dpi.stages[0]!.dpiX === 3200, 'DPI recuperado tras reintento');

    const transportD0 = new ReplayAj159Transport(lecturaFixture.exchanges);
    transportD0.corruptFirstResponseForCommand = AJ159_READ_COMMANDS.BUTTONS;
    const snapD0 = await readAj159ProState(transportD0, { waitMs: 0, timeoutMs: 200, maxRetriesOnMismatch: 1 });
    assert(transportD0.sentReports.length === 6, 'Reintento unico en 0xD0 tras respuesta atrasada verificado');
    assert(snapD0.buttons.buttons[0]!.actionLabel === 'Clic izquierdo', 'Botones recuperados tras reintento');
    console.log('[Test] Reintento unico ante desincronizacion/checksum invalido verificado.');
  }

  // 6. Fallo estricto tras agotar reintento y timeout limpio sin devolver estado parcial
  {
    const transportFail = new ReplayAj159Transport(lecturaFixture.exchanges);
    transportFail.alwaysCorruptCommand = AJ159_READ_COMMANDS.SETTINGS;
    let failedMismatch = false;
    try {
      await readAj159ProState(transportFail, { waitMs: 0, timeoutMs: 200, maxRetriesOnMismatch: 1 });
    } catch (err: unknown) {
      failedMismatch = err instanceof Aj159ResponseMismatchError;
    }
    assert(failedMismatch, 'Debio abortar con Aj159ResponseMismatchError tras agotar reintento');

    const transportTimeout = new ReplayAj159Transport(lecturaFixture.exchanges);
    transportTimeout.hangOnCommand = AJ159_READ_COMMANDS.FIRMWARE;
    let timedOut = false;
    try {
      await readAj159ProState(transportTimeout, { waitMs: 0, timeoutMs: 30, maxRetriesOnMismatch: 0 });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      timedOut = msg.includes('Tiempo de espera agotado');
    }
    assert(timedOut, 'Debio fallar por timeout limpio cuando el dispositivo no responde');
    console.log('[Test] Rechazo tras reintento fallido y timeout limpio verificados.');
  }

  // 7. Flujo completo del driver AjazzAj159ProDriver (solo lectura, interfaz 2, bloqueo de apply)
  {
    let lastTransport: ReplayAj159Transport | null = null;
    const driver = new AjazzAj159ProDriver({
      readOptions: { waitMs: 0, timeoutMs: 200 },
      transportFactory: () => {
        lastTransport = new ReplayAj159Transport(lecturaFixture.exchanges);
        return lastTransport;
      },
    });

    // Rechazo si se intenta conectar a interfaz distinta de 2
    let rejectedWrongIface = false;
    try {
      await driver.connect({
        path: 'mock://aj159-if1',
        descriptor: { vendorId: 0x3151, productId: 0x4026, path: 'mock://aj159-if1', release: 770, interface: 1 },
      });
    } catch {
      rejectedWrongIface = true;
    }
    assert(rejectedWrongIface, 'El driver debe rechazar interfaces distintas de 2');

    await driver.connect({
      path: 'mock://aj159-if2',
      descriptor: { vendorId: 0x3151, productId: 0x4026, path: 'mock://aj159-if2', release: 770, interface: 2 },
    });

    const state = await driver.readFromHardware();
    assert(state.connected === true, 'Driver debe reportar connected=true');
    assert(state.values['hasHardwareRead'] === true, 'hasHardwareRead debe ser true');
    assert(state.values['source'] === 'mouse', 'source debe ser mouse');
    assert(state.values['firmwareVersion'] === '3.02', 'firmwareVersion debe ser 3.02');
    assert(lastTransport !== null && (lastTransport as ReplayAj159Transport).closed === true, 'El handle HID debe cerrarse al finalizar');

    let applyBlocked = false;
    try {
      await driver.apply({ pollingRate: 500 });
    } catch {
      applyBlocked = true;
    }
    assert(applyBlocked, 'driver.apply() debe rechazar escrituras en Fase M1');
    console.log('[Test] AjazzAj159ProDriver (interfaz 2, readFromHardware, cierre de handle, bloqueo apply) verificado.');
  }

  console.log('=== Todas las pruebas de Ajazz AJ159 Pro completadas con exito ===\n');
  return true;
}

if (process.argv[1]?.includes('test-aj159')) {
  runAj159Tests().catch((err) => {
    console.error('Error en pruebas AJ159 Pro:', err);
    process.exit(1);
  });
}
