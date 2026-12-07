/**
 * Phase 6.2 — Pure Node Cryptographic Verification for Server Operations Vault
 *
 * Directly loads and executes `src/lib/security/vault-crypto-node.ts` (transpiled
 * in-memory via TypeScript) and verifies:
 * 1. `hashVaultPasscodeServer` produces unique salted `scrypt$16384$8$1$<salt>$<derived>` hashes.
 * 2. `verifyVaultPasscodeServer` accepts exact passcodes and strictly rejects wrong or malformed hashes.
 * 3. `signVaultCookie` & `verifyVaultCookie` accept valid payloads and strictly reject tampered
 *    payloads, tampered signatures, wrong secrets, expired timestamps, and malformed values.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");
const require = createRequire(import.meta.url);
const ts = require("typescript");

function loadVaultCryptoModule() {
  const sourcePath = path.join(
    projectRoot,
    "src",
    "lib",
    "security",
    "vault-crypto-node.ts",
  );
  const sourceText = fs.readFileSync(sourcePath, "utf8");
  const { outputText } = ts.transpileModule(sourceText, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
    fileName: sourcePath,
  });

  const moduleExports = {};
  const moduleObj = { exports: moduleExports };
  const wrapper = new vm.Script(
    `(function(exports, require, module, __filename, __dirname) {\n${outputText}\n})`,
    { filename: sourcePath },
  );
  const fn = wrapper.runInThisContext();
  fn(moduleExports, require, moduleObj, sourcePath, path.dirname(sourcePath));
  return moduleObj.exports;
}

const {
  OPS_VAULT_COOKIE_NAME,
  hashVaultPasscodeServer,
  verifyVaultPasscodeServer,
  signVaultCookie,
  verifyVaultCookie,
} = loadVaultCryptoModule();

console.log("Running Phase 6.2 Operations Vault crypto verification...\n");

// 1. Unique salted scrypt hashes for identical input
const passcode = "MU-Ops-Vault#2026!";
const hash1 = hashVaultPasscodeServer(passcode);
const hash2 = hashVaultPasscodeServer(passcode);

assert.equal(OPS_VAULT_COOKIE_NAME, "mu_ops_vault");
assert.notEqual(hash1, hash2, "Same passcode must generate unique salted hashes");

const parts1 = hash1.split("$");
const parts2 = hash2.split("$");
assert.equal(parts1.length, 6, "Hash format must have 6 $-separated segments");
assert.equal(parts1[0], "scrypt");
assert.equal(parts1[1], "16384");
assert.equal(parts1[2], "8");
assert.equal(parts1[3], "1");
assert.equal(parts1[4].length, 32, "16-byte random salt must be 32 hex chars");
assert.equal(parts1[5].length, 128, "64-byte scrypt key must be 128 hex chars");
assert.notEqual(parts1[4], parts2[4], "Salts must be unique per hash");
assert.notEqual(parts1[5], parts2[5], "Derived keys must differ when salts differ");
console.log("✓ 1. hashVaultPasscodeServer generates unique salted scrypt hashes");

// 2. Constant-time passcode verification & malformed-hash rejection
assert.equal(verifyVaultPasscodeServer(passcode, hash1), true);
assert.equal(verifyVaultPasscodeServer(passcode, hash2), true);
assert.equal(verifyVaultPasscodeServer("wrong-passcode", hash1), false);
assert.equal(verifyVaultPasscodeServer("", hash1), false);
assert.equal(verifyVaultPasscodeServer(passcode.toLowerCase(), hash1), false);

// Flip a character in the derived hex
const flippedDerived =
  (parts1[5][0] === "a" ? "b" : "a") + parts1[5].slice(1);
const tamperedHash = [
  parts1[0],
  parts1[1],
  parts1[2],
  parts1[3],
  parts1[4],
  flippedDerived,
].join("$");
assert.equal(verifyVaultPasscodeServer(passcode, tamperedHash), false);

// Reject malformed hashes cleanly without throwing
const malformedHashes = [
  "",
  "plaintext",
  "sha256$16384$8$1$" + parts1[4] + "$" + parts1[5],
  "scrypt$99999999$8$1$" + parts1[4] + "$" + parts1[5],
  "scrypt$16384$8$1$short$" + parts1[5],
  "scrypt$16384$8$1$zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz$" + parts1[5],
  "scrypt$16384$8$1$" + parts1[4] + "$nothex",
  "scrypt$16384$8$1",
];
for (const bad of malformedHashes) {
  assert.equal(
    verifyVaultPasscodeServer(passcode, bad),
    false,
    `Malformed hash should be rejected: ${bad}`,
  );
}
console.log(
  "✓ 2. verifyVaultPasscodeServer accepts valid passcodes & rejects wrong/malformed hashes",
);

// 3. HMAC-SHA256 signed vault cookie round-trip
const secretA = "a".repeat(64);
const secretB = "b".repeat(64);
const nowMs = Date.now();
const adminPayload = {
  userId: "11111111-2222-3333-4444-555555555555",
  role: "admin",
  exp: nowMs + 30 * 60_000,
};
const personnelPayload = {
  userId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
  role: "personnel",
  exp: nowMs + 15 * 60_000,
};

const adminCookie = signVaultCookie(adminPayload, secretA);
const personnelCookie = signVaultCookie(personnelPayload, secretA);

const verifiedAdmin = verifyVaultCookie(adminCookie, secretA, nowMs);
assert.deepEqual(verifiedAdmin, adminPayload);

const verifiedPersonnel = verifyVaultCookie(personnelCookie, secretA, nowMs);
assert.deepEqual(verifiedPersonnel, personnelPayload);
console.log(
  "✓ 3. signVaultCookie & verifyVaultCookie round-trip valid admin & personnel payloads",
);

// 4. Strict rejection of tampered payloads, tampered signatures, wrong secrets & expired tokens
const [, originalSig] = personnelCookie.split(".");
const escalatedPayloadB64 = Buffer.from(
  JSON.stringify({ ...personnelPayload, role: "admin" }),
  "utf8",
).toString("base64url");
assert.equal(
  verifyVaultCookie(`${escalatedPayloadB64}.${originalSig}`, secretA, nowMs),
  null,
  "Tampered payload escalating role must be rejected",
);

const [encodedAdmin, adminSig] = adminCookie.split(".");
const tamperedSig =
  (adminSig[0] === "A" ? "B" : "A") + adminSig.slice(1);
assert.equal(
  verifyVaultCookie(`${encodedAdmin}.${tamperedSig}`, secretA, nowMs),
  null,
  "Tampered HMAC signature must be rejected",
);

assert.equal(
  verifyVaultCookie(`${encodedAdmin}.${adminSig.slice(0, -4)}`, secretA, nowMs),
  null,
  "Truncated signature must be rejected",
);

assert.equal(
  verifyVaultCookie(adminCookie, secretB, nowMs),
  null,
  "Cookie signed with a different secret must be rejected",
);

assert.equal(
  verifyVaultCookie(adminCookie, secretA, adminPayload.exp),
  null,
  "Cookie at exact expiry timestamp must be rejected",
);
assert.equal(
  verifyVaultCookie(adminCookie, secretA, adminPayload.exp + 1000),
  null,
  "Expired cookie must be rejected",
);

for (const badCookie of [undefined, "", "no-dot", "a.b.c", ".sig", "payload."]) {
  assert.equal(
    verifyVaultCookie(badCookie, secretA, nowMs),
    null,
    `Malformed cookie must be rejected: ${String(badCookie)}`,
  );
}

// Verify redirect sanitizer logic isn't needed here, all cookie checks passed!
console.log(
  "✓ 4. verifyVaultCookie strictly rejects tampered payloads, tampered signatures, wrong secrets, expired & malformed tokens",
);

console.log("\nALL PHASE 6.2 OPERATIONS VAULT CRYPTO TESTS PASSED!");
