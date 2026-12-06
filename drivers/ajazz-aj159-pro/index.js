// drivers/ajazz-aj159-pro/manifest.json
var manifest_default = {
  id: "ajazz-aj159-pro",
  name: "Ajazz AJ159 Pro",
  category: "mouse",
  version: "0.2.0",
  devices: [
    {
      vendorId: "0x3151",
      productId: "0x4026",
      name: "AJAZZ AJ159 PRO"
    }
  ],
  controlInterface: {
    usagePage: "0xFFFF",
    usage: "0x0002",
    interface: 2
  },
  capabilities: [
    {
      id: "deviceInfo",
      label: "Informacion del dispositivo",
      description: "Version de firmware (0x80) e identificador de hardware (0x8F) leidos de la interfaz 2.",
      primitive: "readonly",
      preset: "mouseDeviceInfo"
    },
    {
      id: "dpiStages",
      label: "Etapas DPI",
      description: "Resolucion X/Y, etapa activa y color RGB asignado por etapa (0xD4).",
      primitive: "readonly",
      preset: "mouseDpiStages"
    },
    {
      id: "pollingRate",
      label: "Frecuencia de sondeo y ajustes",
      description: "Frecuencia de sondeo verificada (1000 Hz / 500 Hz) y campos sin interpretar (0xD3).",
      primitive: "readonly",
      preset: "mousePollingRate"
    },
    {
      id: "buttons",
      label: "Asignacion de botones",
      description: "Botones principales y laterales verificados (0xD0); entradas adicionales en formato crudo.",
      primitive: "readonly",
      preset: "mouseButtons"
    }
  ]
};

// drivers/ajazz-aj159-pro/protocol/codec.ts
var AJ159_VENDOR_ID = 12625;
var AJ159_PRODUCT_ID = 16422;
var AJ159_CONTROL_INTERFACE = 2;
var AJ159_REPORT_ID = 0;
var AJ159_REPORT_LENGTH = 64;
var AJ159_FEATURE_BUFFER_LENGTH = 65;
var AJ159_MAX_DPI_STAGES = 8;
var AJ159_BUTTON_ENTRY_SIZE = 4;
var AJ159_BUTTON_TOTAL_SLOTS = 16;
var AJ159_VERIFIED_BUTTON_COUNT = 5;
var AJ159_READ_COMMANDS = {
  IDENTIFIER: 143,
  DPI: 212,
  SETTINGS: 211,
  BUTTONS: 208,
  FIRMWARE: 128
};
var AJ159_READ_SEQUENCE = [
  AJ159_READ_COMMANDS.IDENTIFIER,
  AJ159_READ_COMMANDS.DPI,
  AJ159_READ_COMMANDS.SETTINGS,
  AJ159_READ_COMMANDS.BUTTONS,
  AJ159_READ_COMMANDS.FIRMWARE
];
var HEADED_COMMANDS_SET = /* @__PURE__ */ new Set([
  AJ159_READ_COMMANDS.IDENTIFIER,
  AJ159_READ_COMMANDS.DPI,
  AJ159_READ_COMMANDS.SETTINGS,
  AJ159_READ_COMMANDS.FIRMWARE
]);
var AJ159_VERIFIED_POLLING_RATES = {
  1: 1e3,
  2: 500
};
var AJ159_VERIFIED_BUTTON_CODES = {
  240: "Clic izquierdo",
  241: "Clic derecho",
  242: "Clic central",
  244: "Lateral adelante",
  243: "Lateral atras"
};
var VERIFIED_BUTTON_SLOT_NAMES = [
  "Boton 1 (Principal izquierdo)",
  "Boton 2 (Principal derecho)",
  "Boton 3 (Rueda central)",
  "Boton 4 (Lateral adelante)",
  "Boton 5 (Lateral atras)"
];
var Aj159ResponseMismatchError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "Aj159ResponseMismatchError";
  }
};
function toHexByte(value) {
  return (value & 255).toString(16).toUpperCase().padStart(2, "0");
}
function formatHexBytes(bytes) {
  return Array.from(bytes, (b) => toHexByte(b)).join(" ");
}
function computeHeaderChecksum(headerBytes0To6) {
  if (headerBytes0To6.length < 7) {
    throw new Error(`Se requieren al menos 7 bytes para calcular el checksum, recibidos ${headerBytes0To6.length}.`);
  }
  let sum = 0;
  for (let i = 0; i < 7; i++) {
    sum = sum + (headerBytes0To6[i] & 255) & 255;
  }
  return 255 - sum & 255;
}
function buildReadRequest(command) {
  const payload = new Uint8Array(AJ159_REPORT_LENGTH);
  payload[0] = command & 255;
  payload[7] = computeHeaderChecksum(payload.subarray(0, 7));
  return payload;
}
function frameFeatureReport(payload64) {
  if (payload64.length !== AJ159_REPORT_LENGTH) {
    throw new Error(`El payload debe medir ${AJ159_REPORT_LENGTH} bytes, recibido ${payload64.length}.`);
  }
  const framed = new Array(AJ159_FEATURE_BUFFER_LENGTH);
  framed[0] = AJ159_REPORT_ID;
  for (let i = 0; i < AJ159_REPORT_LENGTH; i++) {
    framed[i + 1] = payload64[i];
  }
  return framed;
}
function normalizeFeatureReportResponse(raw) {
  if (raw.length === AJ159_FEATURE_BUFFER_LENGTH && raw[0] === AJ159_REPORT_ID) {
    const out = new Uint8Array(AJ159_REPORT_LENGTH);
    for (let i = 0; i < AJ159_REPORT_LENGTH; i++) {
      out[i] = raw[i + 1] & 255;
    }
    return out;
  }
  if (raw.length === AJ159_REPORT_LENGTH) {
    const out = new Uint8Array(AJ159_REPORT_LENGTH);
    for (let i = 0; i < AJ159_REPORT_LENGTH; i++) {
      out[i] = raw[i] & 255;
    }
    return out;
  }
  throw new Aj159ResponseMismatchError(
    `Longitud de respuesta Feature Report invalida: recibidos ${raw.length} bytes (se esperaban 64 o 65 con report ID 0x00).`
  );
}
function verifyHeadedResponse(payload, expectedCommand) {
  if (payload.length !== AJ159_REPORT_LENGTH) {
    throw new Aj159ResponseMismatchError(
      `Respuesta para 0x${toHexByte(expectedCommand)} con longitud invalida (${payload.length}).`
    );
  }
  const receivedCmd = payload[0];
  if (receivedCmd !== expectedCommand) {
    throw new Aj159ResponseMismatchError(
      `Comando de respuesta inesperado: esperado 0x${toHexByte(expectedCommand)}, recibido 0x${toHexByte(receivedCmd)}.`
    );
  }
  const expectedChecksumByte = 255 - expectedCommand & 255;
  const receivedChecksumByte = payload[7];
  const fullHeaderSum = payload[0] + payload[1] + payload[2] + payload[3] + payload[4] + payload[5] + payload[6] + payload[7] & 255;
  const matchesEchoChecksum = receivedChecksumByte === expectedChecksumByte;
  const matchesFullHeaderChecksum = fullHeaderSum === 255;
  if (!matchesEchoChecksum && !matchesFullHeaderChecksum) {
    throw new Aj159ResponseMismatchError(
      `Checksum invalido en respuesta 0x${toHexByte(expectedCommand)}: byte 7 = 0x${toHexByte(receivedChecksumByte)} (esperado 0x${toHexByte(expectedChecksumByte)}).`
    );
  }
}
function parseIdentifierResponse(raw) {
  const payload = normalizeFeatureReportResponse(raw);
  verifyHeadedResponse(payload, AJ159_READ_COMMANDS.IDENTIFIER);
  const rawHeaderBytes = Array.from(payload.subarray(1, 7));
  return {
    rawHeaderBytes,
    identifierHex: formatHexBytes(rawHeaderBytes)
  };
}
function parseFirmwareResponse(raw) {
  const payload = normalizeFeatureReportResponse(raw);
  verifyHeadedResponse(payload, AJ159_READ_COMMANDS.FIRMWARE);
  const minor = payload[1];
  const major = payload[2];
  return {
    major,
    minor,
    version: `${major}.${String(minor).padStart(2, "0")}`
  };
}
function parseDpiResponse(raw) {
  const payload = normalizeFeatureReportResponse(raw);
  verifyHeadedResponse(payload, AJ159_READ_COMMANDS.DPI);
  const activeStage = payload[2];
  const stageCount = payload[3];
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
  const stages = [];
  for (let i = 0; i < stageCount; i++) {
    const xOffset = 8 + i * 2;
    const yOffset = 24 + i * 2;
    const colorOffset = 40 + i * 3;
    const dpiX = payload[xOffset] | payload[xOffset + 1] << 8;
    const dpiY = payload[yOffset] | payload[yOffset + 1] << 8;
    const r = payload[colorOffset];
    const g = payload[colorOffset + 1];
    const b = payload[colorOffset + 2];
    const hex = `#${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`;
    stages.push({
      index: i,
      stageNumber: i + 1,
      dpiX,
      dpiY,
      active: i === activeStage,
      enabled: dpiX > 0 || dpiY > 0,
      color: { r, g, b, hex }
    });
  }
  return {
    activeStage,
    stageCount,
    stages
  };
}
function parseSettingsResponse(raw) {
  const payload = normalizeFeatureReportResponse(raw);
  verifyHeadedResponse(payload, AJ159_READ_COMMANDS.SETTINGS);
  const pollingCode = payload[9];
  const knownHz = AJ159_VERIFIED_POLLING_RATES[pollingCode];
  const pollingKnown = knownHz !== void 0;
  const pollingHz = pollingKnown ? knownHz : null;
  const pollingLabel = pollingKnown ? `${knownHz} Hz` : `Codigo crudo 0x${toHexByte(pollingCode)}`;
  const byte40 = payload[40];
  return {
    pollingCode,
    pollingHz,
    pollingLabel,
    pollingKnown,
    uninterpretedByte40: {
      offset: 40,
      value: byte40,
      hex: `0x${toHexByte(byte40)}`,
      status: "sin interpretar"
    }
  };
}
function parseButtonsResponse(raw) {
  const payload = normalizeFeatureReportResponse(raw);
  const possibleCmd = payload[0];
  if (HEADED_COMMANDS_SET.has(possibleCmd) && (possibleCmd + payload[7] & 255) === 255) {
    throw new Aj159ResponseMismatchError(
      `Se recibio respuesta con cabecera 0x${toHexByte(possibleCmd)} en lugar de la tabla de botones 0xD0.`
    );
  }
  const buttons = [];
  for (let i = 0; i < AJ159_VERIFIED_BUTTON_COUNT; i++) {
    const offset = i * AJ159_BUTTON_ENTRY_SIZE;
    const b0 = payload[offset];
    const b1 = payload[offset + 1];
    const code = payload[offset + 2];
    const b3 = payload[offset + 3];
    const rawBytes = [b0, b1, code, b3];
    const rawHex = formatHexBytes(rawBytes);
    const isStandardMouseEntry = b0 === 1 && b1 === 0 && b3 === 0;
    const decodedLabel = isStandardMouseEntry ? AJ159_VERIFIED_BUTTON_CODES[code] : void 0;
    const verified = decodedLabel !== void 0;
    buttons.push({
      index: i,
      slotName: VERIFIED_BUTTON_SLOT_NAMES[i] ?? `Boton ${i + 1}`,
      actionCode: isStandardMouseEntry ? code : null,
      actionCodeHex: `0x${toHexByte(code)}`,
      actionLabel: verified ? decodedLabel : `Crudo (${rawHex})`,
      verified,
      rawBytes,
      rawHex
    });
  }
  const extraRawSlots = [];
  for (let i = AJ159_VERIFIED_BUTTON_COUNT; i < AJ159_BUTTON_TOTAL_SLOTS; i++) {
    const offset = i * AJ159_BUTTON_ENTRY_SIZE;
    const slice = [payload[offset], payload[offset + 1], payload[offset + 2], payload[offset + 3]];
    if (slice.some((b) => b !== 0)) {
      extraRawSlots.push({
        index: i,
        rawBytes: slice,
        rawHex: formatHexBytes(slice)
      });
    }
  }
  return {
    buttons,
    extraRawSlots
  };
}

// drivers/ajazz-aj159-pro/protocol/reader.ts
var DEFAULT_WAIT_MS = 15;
var DEFAULT_TIMEOUT_MS = 500;
var DEFAULT_MAX_RETRIES_ON_MISMATCH = 1;
function delay(ms) {
  if (ms <= 0) {
    return Promise.resolve();
  }
  return new Promise((resolve) => setTimeout(resolve, ms));
}
async function withTimeout(operation, timeoutMs, label) {
  let timer;
  try {
    return await Promise.race([
      Promise.resolve().then(operation),
      new Promise((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`Tiempo de espera agotado (${timeoutMs} ms) leyendo ${label} del Ajazz AJ159 Pro.`));
        }, timeoutMs);
      })
    ]);
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}
async function exchangeAndParse(transport, command, label, parser, options) {
  const payload64 = buildReadRequest(command);
  const framedRequest = frameFeatureReport(payload64);
  const maxAttempts = 1 + options.maxRetriesOnMismatch;
  let lastError = null;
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
    } catch (err) {
      lastError = err;
      if (err instanceof Aj159ResponseMismatchError && attempt < maxAttempts) {
        continue;
      }
      throw err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}
async function readAj159ProState(transport, options = {}) {
  const resolved = {
    waitMs: options.waitMs ?? DEFAULT_WAIT_MS,
    timeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    maxRetriesOnMismatch: options.maxRetriesOnMismatch ?? DEFAULT_MAX_RETRIES_ON_MISMATCH
  };
  const identifier = await exchangeAndParse(
    transport,
    AJ159_READ_COMMANDS.IDENTIFIER,
    "identificador (0x8F)",
    parseIdentifierResponse,
    resolved
  );
  const dpi = await exchangeAndParse(
    transport,
    AJ159_READ_COMMANDS.DPI,
    "etapas DPI (0xD4)",
    parseDpiResponse,
    resolved
  );
  const settings = await exchangeAndParse(
    transport,
    AJ159_READ_COMMANDS.SETTINGS,
    "ajustes generales (0xD3)",
    parseSettingsResponse,
    resolved
  );
  const buttons = await exchangeAndParse(
    transport,
    AJ159_READ_COMMANDS.BUTTONS,
    "botones (0xD0)",
    parseButtonsResponse,
    resolved
  );
  const firmware = await exchangeAndParse(
    transport,
    AJ159_READ_COMMANDS.FIRMWARE,
    "firmware (0x80)",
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
    buttons
  };
}

// drivers/ajazz-aj159-pro/index.ts
var manifest = manifest_default;
var AjazzAj159ProDriver = class {
  manifest = manifest;
  connection = null;
  snapshot = null;
  hasHardwareRead = false;
  activeReadPromise = null;
  transportFactory;
  readOptions;
  constructor(options = {}) {
    this.transportFactory = options.transportFactory;
    this.readOptions = options.readOptions;
  }
  async openHidTransport(path) {
    if (this.transportFactory) {
      return this.transportFactory(path);
    }
    const HID = await import("node-hid");
    return new HID.default.HID(path);
  }
  async connect(connection) {
    const iface = connection.descriptor.interface;
    if (iface !== void 0 && iface !== -1 && iface !== AJ159_CONTROL_INTERFACE) {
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
  async readState() {
    const snap = this.snapshot;
    if (!snap) {
      return {
        connected: this.connection !== null,
        values: {
          hasHardwareRead: false,
          source: "default",
          readAt: null,
          firmwareVersion: null,
          deviceInfo: null,
          dpiStages: null,
          pollingRate: null,
          buttons: null
        }
      };
    }
    return {
      connected: this.connection !== null,
      values: {
        hasHardwareRead: this.hasHardwareRead,
        source: "mouse",
        readAt: snap.readAt,
        firmwareVersion: snap.firmware.version,
        deviceInfo: {
          firmwareVersion: snap.firmware.version,
          firmwareMajor: snap.firmware.major,
          firmwareMinor: snap.firmware.minor,
          identifierHex: snap.identifier.identifierHex,
          rawHeaderBytes: snap.identifier.rawHeaderBytes,
          interfaceIndex: snap.interfaceIndex,
          mode: "Cableado USB"
        },
        dpiStages: snap.dpi,
        pollingRate: snap.settings,
        buttons: snap.buttons
      }
    };
  }
  /**
   * Ejecuta lectura en vivo de solo lectura mediante Feature Reports (64 bytes, Report ID 0, Interfaz 2).
   * Nunca emite comandos de escritura ni DFU.
   */
  async readFromHardware() {
    if (!this.connection || !this.connection.path) {
      throw new Error("No hay ruta HID enlazada para el Ajazz AJ159 Pro (interfaz 2).");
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
  async apply(_partialState) {
    throw new Error(
      "El driver Ajazz AJ159 Pro opera en modo solo lectura (Fase M1). No se permiten escrituras al hardware."
    );
  }
  async disconnect() {
    this.connection = null;
    this.snapshot = null;
    this.hasHardwareRead = false;
  }
};
var index_default = AjazzAj159ProDriver;
export {
  AjazzAj159ProDriver,
  index_default as default,
  manifest
};
