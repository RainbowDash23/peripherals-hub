/**
 * Codec puro de solo lectura para Ajazz AJ159 Pro (0x3151:0x4026, modo cableado, interfaz 2).
 *
 * Todos los bytes y offsets estan respaldados por capturas USBPcap reales en captures/:
 * - aj159_openmouse_lectura.pcapng
 * - aj159_pollingrate_1000hz_a_500hz.pcapng
 * - aj159_button_leftclick_a_back.pcapng
 */

export const AJ159_VENDOR_ID = 0x3151;
export const AJ159_PRODUCT_ID = 0x4026;
export const AJ159_CONTROL_INTERFACE = 2;
export const AJ159_REPORT_ID = 0x00;
export const AJ159_REPORT_LENGTH = 64;
export const AJ159_FEATURE_BUFFER_LENGTH = 65; // 1 byte report ID + 64 bytes payload
export const AJ159_MAX_DPI_STAGES = 8;
export const AJ159_BUTTON_ENTRY_SIZE = 4;
export const AJ159_BUTTON_TOTAL_SLOTS = 16;
export const AJ159_VERIFIED_BUTTON_COUNT = 5;

export const AJ159_READ_COMMANDS = {
  IDENTIFIER: 0x8f,
  DPI: 0xd4,
  SETTINGS: 0xd3,
  BUTTONS: 0xd0,
  FIRMWARE: 0x80,
} as const;

export type Aj159ReadCommand = (typeof AJ159_READ_COMMANDS)[keyof typeof AJ159_READ_COMMANDS];
export type Aj159HeadedReadCommand = Exclude<Aj159ReadCommand, typeof AJ159_READ_COMMANDS.BUTTONS>;

export const AJ159_READ_SEQUENCE: readonly Aj159ReadCommand[] = [
  AJ159_READ_COMMANDS.IDENTIFIER,
  AJ159_READ_COMMANDS.DPI,
  AJ159_READ_COMMANDS.SETTINGS,
  AJ159_READ_COMMANDS.BUTTONS,
  AJ159_READ_COMMANDS.FIRMWARE,
] as const;

const HEADED_COMMANDS_SET = new Set<number>([
  AJ159_READ_COMMANDS.IDENTIFIER,
  AJ159_READ_COMMANDS.DPI,
  AJ159_READ_COMMANDS.SETTINGS,
  AJ159_READ_COMMANDS.FIRMWARE,
]);

export const AJ159_VERIFIED_POLLING_RATES: Readonly<Record<number, number>> = {
  1: 1000,
  2: 500,
};

export const AJ159_VERIFIED_BUTTON_CODES: Readonly<Record<number, string>> = {
  0xf0: 'Clic izquierdo',
  0xf1: 'Clic derecho',
  0xf2: 'Clic central',
  0xf4: 'Lateral adelante',
  0xf3: 'Lateral atras',
};

const VERIFIED_BUTTON_SLOT_NAMES: readonly string[] = [
  'Boton 1 (Principal izquierdo)',
  'Boton 2 (Principal derecho)',
  'Boton 3 (Rueda central)',
  'Boton 4 (Lateral adelante)',
  'Boton 5 (Lateral atras)',
];

export class Aj159ResponseMismatchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'Aj159ResponseMismatchError';
  }
}

export interface Aj159IdentifierInfo {
  readonly rawHeaderBytes: readonly number[];
  readonly identifierHex: string;
}

export interface Aj159FirmwareInfo {
  readonly major: number;
  readonly minor: number;
  readonly version: string;
}

export interface Aj159DpiStage {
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

export interface Aj159DpiConfig {
  readonly activeStage: number;
  readonly stageCount: number;
  readonly stages: readonly Aj159DpiStage[];
}

export interface Aj159SettingsInfo {
  readonly pollingCode: number;
  readonly pollingHz: number | null;
  readonly pollingLabel: string;
  readonly pollingKnown: boolean;
  readonly uninterpretedByte40: {
    readonly offset: number;
    readonly value: number;
    readonly hex: string;
    readonly status: 'sin interpretar';
  };
}

export interface Aj159ButtonEntry {
  readonly index: number;
  readonly slotName: string;
  readonly actionCode: number | null;
  readonly actionCodeHex: string;
  readonly actionLabel: string;
  readonly verified: boolean;
  readonly rawBytes: readonly number[];
  readonly rawHex: string;
}

export interface Aj159RawButtonSlot {
  readonly index: number;
  readonly rawBytes: readonly number[];
  readonly rawHex: string;
}

export interface Aj159ButtonsInfo {
  readonly buttons: readonly Aj159ButtonEntry[];
  readonly extraRawSlots: readonly Aj159RawButtonSlot[];
}

export interface Aj159DeviceReadSnapshot {
  readonly vendorId: number;
  readonly productId: number;
  readonly interfaceIndex: number;
  readonly readAt: number;
  readonly identifier: Aj159IdentifierInfo;
  readonly firmware: Aj159FirmwareInfo;
  readonly dpi: Aj159DpiConfig;
  readonly settings: Aj159SettingsInfo;
  readonly buttons: Aj159ButtonsInfo;
}

function toHexByte(value: number): string {
  return (value & 0xff).toString(16).toUpperCase().padStart(2, '0');
}

export function formatHexBytes(bytes: readonly number[] | Uint8Array): string {
  return Array.from(bytes, (b) => toHexByte(b)).join(' ');
}

/**
 * Calcula el byte 7 de checksum de una cabecera de 8 bytes tal que sum(bytes 0..7) mod 256 === 0xFF.
 */
export function computeHeaderChecksum(headerBytes0To6: readonly number[] | Uint8Array): number {
  if (headerBytes0To6.length < 7) {
    throw new Error(`Se requieren al menos 7 bytes para calcular el checksum, recibidos ${headerBytes0To6.length}.`);
  }
  let sum = 0;
  for (let i = 0; i < 7; i++) {
    sum = (sum + (headerBytes0To6[i]! & 0xff)) & 0xff;
  }
  return (0xff - sum) & 0xff;
}

/**
 * Construye una peticion de lectura de 64 bytes para uno de los 5 comandos verificados.
 * Byte 0 = comando, bytes 1..6 = 0x00, byte 7 = checksum (sum(0..7) mod 256 === 0xFF), bytes 8..63 = 0x00.
 */
export function buildReadRequest(command: Aj159ReadCommand): Uint8Array {
  const payload = new Uint8Array(AJ159_REPORT_LENGTH);
  payload[0] = command & 0xff;
  payload[7] = computeHeaderChecksum(payload.subarray(0, 7));
  return payload;
}

/**
 * Anteponer report ID 0x00 para enviar via node-hid sendFeatureReport([0x00, ...64 bytes]).
 */
export function frameFeatureReport(payload64: Uint8Array): number[] {
  if (payload64.length !== AJ159_REPORT_LENGTH) {
    throw new Error(`El payload debe medir ${AJ159_REPORT_LENGTH} bytes, recibido ${payload64.length}.`);
  }
  const framed = new Array<number>(AJ159_FEATURE_BUFFER_LENGTH);
  framed[0] = AJ159_REPORT_ID;
  for (let i = 0; i < AJ159_REPORT_LENGTH; i++) {
    framed[i + 1] = payload64[i]!;
  }
  return framed;
}

/**
 * Normaliza la salida de getFeatureReport(0, 65) a un Uint8Array de exactamente 64 bytes.
 * En Windows node-hid devuelve 65 bytes con report ID 0x00 inicial; algunos mocks devuelven 64 bytes directos.
 */
export function normalizeFeatureReportResponse(raw: Uint8Array | Buffer | readonly number[]): Uint8Array {
  if (raw.length === AJ159_FEATURE_BUFFER_LENGTH && raw[0] === AJ159_REPORT_ID) {
    const out = new Uint8Array(AJ159_REPORT_LENGTH);
    for (let i = 0; i < AJ159_REPORT_LENGTH; i++) {
      out[i] = raw[i + 1]! & 0xff;
    }
    return out;
  }
  if (raw.length === AJ159_REPORT_LENGTH) {
    const out = new Uint8Array(AJ159_REPORT_LENGTH);
    for (let i = 0; i < AJ159_REPORT_LENGTH; i++) {
      out[i] = raw[i]! & 0xff;
    }
    return out;
  }
  throw new Aj159ResponseMismatchError(
    `Longitud de respuesta Feature Report invalida: recibidos ${raw.length} bytes (se esperaban 64 o 65 con report ID 0x00).`
  );
}

/**
 * Verifica una respuesta con cabecera de 8 bytes (0x8F, 0xD4, 0xD3, 0x80).
 *
 * Verificado en capturas reales:
 * - byte[0] coincide con el comando solicitado.
 * - byte[7] contiene el eco del checksum de la peticion ((byte[0] + byte[7]) mod 256 === 0xFF).
 *   En 0xD3 (donde bytes 1..6 son 0), ademas sum(bytes 0..7) mod 256 === 0xFF.
 *   En 0x8F, 0xD4 y 0x80, el firmware rellena bytes 1..6 con datos de respuesta conservando byte[7] = 0xFF - cmd.
 */
export function verifyHeadedResponse(payload: Uint8Array, expectedCommand: Aj159HeadedReadCommand): void {
  if (payload.length !== AJ159_REPORT_LENGTH) {
    throw new Aj159ResponseMismatchError(
      `Respuesta para 0x${toHexByte(expectedCommand)} con longitud invalida (${payload.length}).`
    );
  }
  const receivedCmd = payload[0]!;
  if (receivedCmd !== expectedCommand) {
    throw new Aj159ResponseMismatchError(
      `Comando de respuesta inesperado: esperado 0x${toHexByte(expectedCommand)}, recibido 0x${toHexByte(receivedCmd)}.`
    );
  }
  const expectedChecksumByte = (0xff - expectedCommand) & 0xff;
  const receivedChecksumByte = payload[7]!;
  const fullHeaderSum =
    (payload[0]! + payload[1]! + payload[2]! + payload[3]! + payload[4]! + payload[5]! + payload[6]! + payload[7]!) &
    0xff;

  const matchesEchoChecksum = receivedChecksumByte === expectedChecksumByte;
  const matchesFullHeaderChecksum = fullHeaderSum === 0xff;

  if (!matchesEchoChecksum && !matchesFullHeaderChecksum) {
    throw new Aj159ResponseMismatchError(
      `Checksum invalido en respuesta 0x${toHexByte(expectedCommand)}: byte 7 = 0x${toHexByte(receivedChecksumByte)} (esperado 0x${toHexByte(expectedChecksumByte)}).`
    );
  }
}

export function parseIdentifierResponse(raw: Uint8Array | Buffer | readonly number[]): Aj159IdentifierInfo {
  const payload = normalizeFeatureReportResponse(raw);
  verifyHeadedResponse(payload, AJ159_READ_COMMANDS.IDENTIFIER);
  const rawHeaderBytes = Array.from(payload.subarray(1, 7));
  return {
    rawHeaderBytes,
    identifierHex: formatHexBytes(rawHeaderBytes),
  };
}

export function parseFirmwareResponse(raw: Uint8Array | Buffer | readonly number[]): Aj159FirmwareInfo {
  const payload = normalizeFeatureReportResponse(raw);
  verifyHeadedResponse(payload, AJ159_READ_COMMANDS.FIRMWARE);
  const minor = payload[1]!;
  const major = payload[2]!;
  return {
    major,
    minor,
    version: `${major}.${String(minor).padStart(2, '0')}`,
  };
}

export function parseDpiResponse(raw: Uint8Array | Buffer | readonly number[]): Aj159DpiConfig {
  const payload = normalizeFeatureReportResponse(raw);
  verifyHeadedResponse(payload, AJ159_READ_COMMANDS.DPI);

  const activeStage = payload[2]!;
  const stageCount = payload[3]!;

  if (stageCount === 0 || stageCount > AJ159_MAX_DPI_STAGES) {
    throw new Aj159ResponseMismatchError(
      `Numero de etapas DPI fuera de rango en respuesta 0xD4: ${stageCount} (esperado 1..${AJ159_MAX_DPI_STAGES}).`
    );
  }
  if (activeStage >= stageCount) {
    throw new Aj159ResponseMismatchError(
      `Etapa DPI activa fuera de rango en respuesta 0xD4: ${activeStage} (total etapas: ${stageCount}).`
    );
  }

  const stages: Aj159DpiStage[] = [];
  for (let i = 0; i < stageCount; i++) {
    const xOffset = 8 + i * 2;
    const yOffset = 24 + i * 2;
    const colorOffset = 40 + i * 3;

    const dpiX = payload[xOffset]! | (payload[xOffset + 1]! << 8);
    const dpiY = payload[yOffset]! | (payload[yOffset + 1]! << 8);
    const r = payload[colorOffset]!;
    const g = payload[colorOffset + 1]!;
    const b = payload[colorOffset + 2]!;
    const hex = `#${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`;

    stages.push({
      index: i,
      stageNumber: i + 1,
      dpiX,
      dpiY,
      active: i === activeStage,
      enabled: dpiX > 0 || dpiY > 0,
      color: { r, g, b, hex },
    });
  }

  return {
    activeStage,
    stageCount,
    stages,
  };
}

export function parseSettingsResponse(raw: Uint8Array | Buffer | readonly number[]): Aj159SettingsInfo {
  const payload = normalizeFeatureReportResponse(raw);
  verifyHeadedResponse(payload, AJ159_READ_COMMANDS.SETTINGS);

  const pollingCode = payload[9]!;
  const knownHz = AJ159_VERIFIED_POLLING_RATES[pollingCode];
  const pollingKnown = knownHz !== undefined;
  const pollingHz = pollingKnown ? knownHz : null;
  const pollingLabel = pollingKnown ? `${knownHz} Hz` : `Codigo crudo 0x${toHexByte(pollingCode)}`;

  const byte40 = payload[40]!;
  return {
    pollingCode,
    pollingHz,
    pollingLabel,
    pollingKnown,
    uninterpretedByte40: {
      offset: 40,
      value: byte40,
      hex: `0x${toHexByte(byte40)}`,
      status: 'sin interpretar',
    },
  };
}

export function parseButtonsResponse(raw: Uint8Array | Buffer | readonly number[]): Aj159ButtonsInfo {
  const payload = normalizeFeatureReportResponse(raw);

  // Detectar si el buffer devolvio una respuesta atrasada con cabecera (0x8F, 0xD4, 0xD3, 0x80)
  const possibleCmd = payload[0]!;
  if (HEADED_COMMANDS_SET.has(possibleCmd) && ((possibleCmd + payload[7]!) & 0xff) === 0xff) {
    throw new Aj159ResponseMismatchError(
      `Se recibio respuesta con cabecera 0x${toHexByte(possibleCmd)} en lugar de la tabla de botones 0xD0.`
    );
  }

  const buttons: Aj159ButtonEntry[] = [];
  for (let i = 0; i < AJ159_VERIFIED_BUTTON_COUNT; i++) {
    const offset = i * AJ159_BUTTON_ENTRY_SIZE;
    const b0 = payload[offset]!;
    const b1 = payload[offset + 1]!;
    const code = payload[offset + 2]!;
    const b3 = payload[offset + 3]!;
    const rawBytes = [b0, b1, code, b3] as const;
    const rawHex = formatHexBytes(rawBytes);

    const isStandardMouseEntry = b0 === 0x01 && b1 === 0x00 && b3 === 0x00;
    const decodedLabel = isStandardMouseEntry ? AJ159_VERIFIED_BUTTON_CODES[code] : undefined;
    const verified = decodedLabel !== undefined;

    buttons.push({
      index: i,
      slotName: VERIFIED_BUTTON_SLOT_NAMES[i] ?? `Boton ${i + 1}`,
      actionCode: isStandardMouseEntry ? code : null,
      actionCodeHex: `0x${toHexByte(code)}`,
      actionLabel: verified ? decodedLabel : `Crudo (${rawHex})`,
      verified,
      rawBytes,
      rawHex,
    });
  }

  const extraRawSlots: Aj159RawButtonSlot[] = [];
  for (let i = AJ159_VERIFIED_BUTTON_COUNT; i < AJ159_BUTTON_TOTAL_SLOTS; i++) {
    const offset = i * AJ159_BUTTON_ENTRY_SIZE;
    const slice = [payload[offset]!, payload[offset + 1]!, payload[offset + 2]!, payload[offset + 3]!] as const;
    if (slice.some((b) => b !== 0)) {
      extraRawSlots.push({
        index: i,
        rawBytes: slice,
        rawHex: formatHexBytes(slice),
      });
    }
  }

  return {
    buttons,
    extraRawSlots,
  };
}
