import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import ts from "typescript";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const offlineSosTsPath = path.resolve(__dirname, "../src/lib/offlineSos.ts");

function loadOfflineSosModule() {
  const source = fs.readFileSync(offlineSosTsPath, "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  });

  const moduleObj = { exports: {} };
  const context = vm.createContext({
    module: moduleObj,
    exports: moduleObj.exports,
    Uint8Array,
    DataView,
    Math,
    Date,
    Number,
    Boolean,
    Error,
    String,
  });
  vm.runInContext(outputText, context);
  return moduleObj.exports;
}

const offlineSos = loadOfflineSosModule();

test("encodeOfflineSOSLocal produces 29-byte P108 packet (<160B) with valid CRC-16-CCITT", () => {
  const packet = {
    version: 1,
    lat: 20.1755,
    lng: 85.6425,
    severity: "CRITICAL",
    mechanism: "TWO_WHEELER_COLLISION",
    avpu: "P",
    airway_ok: true,
    heavy_bleeding: true,
    helmet_on: true,
    peak_g: 8.4,
    timestamp_epoch_min: 1074240,
  };

  const encoded = offlineSos.encodeOfflineSOSLocal(packet);

  assert.equal(encoded.packet_b64, "P108:EFwBM9qMBRrNBANIABBkQMr1");
  assert.equal(encoded.crc16_hex, "CAF5");
  assert.ok(encoded.packet_b64.startsWith("P108:"));
  assert.equal(encoded.byte_length, 29);
  assert.ok(encoded.byte_length < 160);

  const decoded = offlineSos.decodeOfflineSOSLocal(encoded.packet_b64);
  assert.equal(decoded.validChecksum, true);
  assert.equal(decoded.crc16Hex, encoded.crc16_hex);
  assert.equal(decoded.byteLength, 29);
  assert.equal(decoded.payload.version, 1);
  assert.equal(decoded.payload.lat, 20.1755);
  assert.equal(decoded.payload.lng, 85.6425);
  assert.equal(decoded.payload.severity, "CRITICAL");
  assert.equal(decoded.payload.mechanism, "TWO_WHEELER_COLLISION");
  assert.equal(decoded.payload.avpu, "P");
  assert.equal(decoded.payload.airway_ok, true);
  assert.equal(decoded.payload.heavy_bleeding, true);
  assert.equal(decoded.payload.helmet_on, true);
  assert.equal(decoded.payload.peak_g, 8.4);
  assert.equal(decoded.payload.timestamp_epoch_min, 1074240);
});

test("decodeOfflineSOSLocal matches Python offline_packet.py binary layout & rejects tampered CRC", () => {
  // Known vector: version=1, CRITICAL(0), HIGHWAY_HIGH_SPEED(1), U(3),
  // airway_ok=false(0), heavy_bleeding=true(1), helmet_on=false(0)
  // header = (1<<12)|(0<<10)|(1<<7)|(3<<5)|(0<<4)|(1<<3)|(0<<2) = 0x10E8
  const sample = {
    version: 1,
    lat: 20.2362,
    lng: 85.7248,
    severity: "CRITICAL",
    mechanism: "HIGHWAY_HIGH_SPEED",
    avpu: "U",
    airway_ok: false,
    heavy_bleeding: true,
    helmet_on: false,
    peak_g: 7.6,
    timestamp_epoch_min: 1000000,
  };

  const res = offlineSos.encodeOfflineSOSLocal(sample);
  const b64 = res.packet_b64.slice("P108:".length);
  const raw = offlineSos.fromBase64UrlUnpadded(b64);
  assert.equal(raw.length, 18);

  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  assert.equal(view.getUint16(0, false), 0x10e8);
  assert.equal(view.getInt32(2, false), 20236200);
  assert.equal(view.getInt32(6, false), 85724800);
  assert.equal(view.getUint16(10, false), 760);
  assert.equal(view.getUint32(12, false), 1000000);

  const expectedCrc = offlineSos.crc16Ccitt(raw.subarray(0, 16));
  assert.equal(view.getUint16(16, false), expectedCrc);

  // Tamper one character -> CRC verification must fail
  const lastChar = res.packet_b64.slice(-1);
  const flippedChar = lastChar === "A" ? "B" : "A";
  const tampered = res.packet_b64.slice(0, -1) + flippedChar;
  assert.throws(() => offlineSos.decodeOfflineSOSLocal(tampered), /CRC-16 mismatch/);
});
