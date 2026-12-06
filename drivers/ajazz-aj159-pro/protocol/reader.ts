/**
 * Lector serie de solo lectura para Ajazz AJ159 Pro (Feature Report 64 bytes, Report ID 0, Interfaz 2).
 *
 * Envia unicamente los 5 comandos de lectura documentados: 0x8F, 0xD4, 0xD3, 0xD0 y 0x80.
 * Nunca emite comandos de escritura ni DFU.
 */

import {
  AJ159_CONTROL_INTERFACE,
  AJ159_FEATURE_BUFFER_LENGTH,
  AJ159_PRODUCT_ID,
  AJ159_READ_COMMANDS,
  AJ159_REPORT_ID,
  AJ159_VENDOR_ID,
  Aj159ResponseMismatchError,
  buildReadRequest,
  frameFeatureReport,
  parseButtonsResponse,
  parseDpiResponse,
  parseFirmwareResponse,
  parseIdentifierResponse,
  parseSettingsResponse,
  type Aj159DeviceReadSnapshot,
  type Aj159ReadCommand,
} from './codec.js';

export interface Aj159FeatureTransport {
  sendFeatureReport(data: number[] | Buffer): number;
  getFeatureReport(reportId: number, reportLength: number): number[] | Buffer | Promise<number[] | Buffer>;
  close?(): void;
}

export interface Aj159ReadOptions {
  /**
   * Espera entre sendFeatureReport y getFeatureReport (capturas reales: 11-15 ms).
   */
  readonly waitMs?: number;
  /**
   * Tiempo maximo de espera por peticion antes de abortar.
   */
  readonly timeoutMs?: number;
  /**
   * Reintentos maximos si la respuesta no corresponde al comando solicitado (por defecto 1).
   */
  readonly maxRetriesOnMismatch?: number;
}

const DEFAULT_WAIT_MS = 15;
const DEFAULT_TIMEOUT_MS = 500;
const DEFAULT_MAX_RETRIES_ON_MISMATCH = 1;

function delay(ms: number): Promise<void> {
  if (ms <= 0) {
    return Promise.resolve();
  }
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withTimeout<T>(operation: () => Promise<T> | T, timeoutMs: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      Promise.resolve().then(operation),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`Tiempo de espera agotado (${timeoutMs} ms) leyendo ${label} del Ajazz AJ159 Pro.`));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

async function exchangeAndParse<T>(
  transport: Aj159FeatureTransport,
  command: Aj159ReadCommand,
  label: string,
  parser: (raw: Uint8Array | Buffer | readonly number[]) => T,
  options: Required<Aj159ReadOptions>
): Promise<T> {
  const payload64 = buildReadRequest(command);
  const framedRequest = frameFeatureReport(payload64);
  const maxAttempts = 1 + options.maxRetriesOnMismatch;

  let lastError: unknown = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await withTimeout(() => transport.sendFeatureReport(framedRequest), options.timeoutMs, `${label} (envio)`);
      await delay(options.waitMs);
      const rawResponse = await withTimeout(
        () => transport.getFeatureReport(AJ159_REPORT_ID, AJ159_FEATURE_BUFFER_LENGTH),
        options.timeoutMs,
        label
      );
      return parser(rawResponse);
    } catch (err: unknown) {
      lastError = err;
      if (err instanceof Aj159ResponseMismatchError && attempt < maxAttempts) {
        continue;
      }
      throw err;
    }
  }

  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

/**
 * Ejecuta la secuencia serie verificada de lectura completa del Ajazz AJ159 Pro:
 * 0x8F (identificador) -> 0xD4 (DPI) -> 0xD3 (ajustes/polling) -> 0xD0 (botones) -> 0x80 (firmware).
 *
 * Si cualquier paso falla o agota el timeout, lanza error sin devolver un estado parcial.
 */
export async function readAj159ProState(
  transport: Aj159FeatureTransport,
  options: Aj159ReadOptions = {}
): Promise<Aj159DeviceReadSnapshot> {
  const resolved: Required<Aj159ReadOptions> = {
    waitMs: options.waitMs ?? DEFAULT_WAIT_MS,
    timeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    maxRetriesOnMismatch: options.maxRetriesOnMismatch ?? DEFAULT_MAX_RETRIES_ON_MISMATCH,
  };

  const identifier = await exchangeAndParse(
    transport,
    AJ159_READ_COMMANDS.IDENTIFIER,
    'identificador (0x8F)',
    parseIdentifierResponse,
    resolved
  );

  const dpi = await exchangeAndParse(
    transport,
    AJ159_READ_COMMANDS.DPI,
    'etapas DPI (0xD4)',
    parseDpiResponse,
    resolved
  );

  const settings = await exchangeAndParse(
    transport,
    AJ159_READ_COMMANDS.SETTINGS,
    'ajustes generales (0xD3)',
    parseSettingsResponse,
    resolved
  );

  const buttons = await exchangeAndParse(
    transport,
    AJ159_READ_COMMANDS.BUTTONS,
    'botones (0xD0)',
    parseButtonsResponse,
    resolved
  );

  const firmware = await exchangeAndParse(
    transport,
    AJ159_READ_COMMANDS.FIRMWARE,
    'firmware (0x80)',
    parseFirmwareResponse,
    resolved
  );

  return {
    vendorId: AJ159_VENDOR_ID,
    productId: AJ159_PRODUCT_ID,
    interfaceIndex: AJ159_CONTROL_INTERFACE,
    readAt: Date.now(),
    identifier,
    firmware,
    dpi,
    settings,
    buttons,
  };
}
