/**
 * Pure Node Unit Verification for Mahidol University 4-Domain Email Allowlist
 *
 * Directly loads and executes `src/lib/security/email-policy.ts` (transpiled
 * in-memory via TypeScript) and parses `supabase/migrations/003_mahidol_email_auth_hook.sql`:
 * 1. Verifies `MAHIDOL_EMAIL_DOMAINS` contains all 4 exact official domains.
 * 2. Verifies `isMahidolEmail()` accepts all 4 domains (including uppercase/whitespace normalization).
 * 3. Verifies `isMahidolEmail()` strictly rejects spoofed domains, non-allowlisted subdomains,
 *    multi-`@` inputs, empty local parts, whitespace inside local parts, and empty strings.
 * 4. Verifies `supabase/migrations/003_mahidol_email_auth_hook.sql` enforces the exact same 4 domains,
 *    strict single-`@` parsing, and `supabase_auth_admin`-only grants.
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

function loadEmailPolicyModule() {
  const sourcePath = path.join(
    projectRoot,
    "src",
    "lib",
    "security",
    "email-policy.ts",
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

const { MAHIDOL_EMAIL_DOMAINS, isMahidolEmail } = loadEmailPolicyModule();

const EXPECTED_DOMAINS = [
  "mahidol.ac.th",
  "mahidol.edu",
  "student.mahidol.ac.th",
  "alumni.mahidol.ac.th",
];

console.log("Running Mahidol 4-Domain Email Allowlist verification...\n");

// 1. Canonical allowlist check
assert.deepEqual(
  Array.from(MAHIDOL_EMAIL_DOMAINS),
  EXPECTED_DOMAINS,
  "MAHIDOL_EMAIL_DOMAINS must match the exact 4 official Mahidol domains",
);
console.log("✓ 1. MAHIDOL_EMAIL_DOMAINS exports all 4 exact official domains");

// 2. Valid emails MUST PASS (all 4 domains + case/whitespace normalization)
const validCases = [
  "staff.name@mahidol.ac.th",
  "faculty.lead@mahidol.edu",
  "somchai.k@student.mahidol.ac.th",
  "grad.2024@alumni.mahidol.ac.th",
  "  Name.Sur@STUDENT.MAHIDOL.AC.TH  ",
  "  DEAN@MAHIDOL.EDU ",
  "\tAdvisor_01+mu@Mahidol.Ac.Th\n",
  "alumni.member-99@ALUMNI.MAHIDOL.AC.TH",
];

for (const email of validCases) {
  assert.equal(
    isMahidolEmail(email),
    true,
    `Expected valid Mahidol email to PASS: ${JSON.stringify(email)}`,
  );
}
console.log(
  `✓ 2. isMahidolEmail accepted all ${validCases.length} valid 4-domain & normalized test cases`,
);

// 3. Invalid / spoofed emails MUST REJECT
const invalidCases = [
  "student@gmail.com",
  "tester@student.mahidol.edu",
  "user@fakemahidol.ac.th",
  "user@sub.mahidol.ac.th",
  "user@mahidol.ac.th.evil.com",
  "user@evil-mahidol.edu",
  "user@alumni.mahidol.edu",
  "@mahidol.ac.th",
  "@student.mahidol.ac.th",
  "a@b@mahidol.ac.th",
  "a@b@student.mahidol.ac.th",
  "first last@mahidol.ac.th",
  "mahidol.ac.th",
  "student.mahidol.ac.th",
  "",
  "   ",
];

for (const email of invalidCases) {
  assert.equal(
    isMahidolEmail(email),
    false,
    `Expected invalid/spoofed email to REJECT: ${JSON.stringify(email)}`,
  );
}
console.log(
  `✓ 3. isMahidolEmail strictly rejected all ${invalidCases.length} invalid & spoofed test cases`,
);

// 4. SQL Auth Hook parity check
const sqlPath = path.join(
  projectRoot,
  "supabase",
  "migrations",
  "003_mahidol_email_auth_hook.sql",
);
const sqlText = fs.readFileSync(sqlPath, "utf8");

assert.match(
  sqlText,
  /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.hook_enforce_mahidol_email/i,
  "SQL migration must define public.hook_enforce_mahidol_email",
);
assert.match(
  sqlText,
  /SET\s+search_path\s*=\s*public/i,
  "SQL hook must pin SET search_path = public",
);
assert.match(
  sqlText,
  /array_length\(v_parts,\s*1\)\s*=\s*2/i,
  "SQL hook must enforce strictly one '@' symbol",
);
for (const domain of EXPECTED_DOMAINS) {
  assert.ok(
    sqlText.includes(`'${domain}'`),
    `SQL hook allowlist must include exact domain '${domain}'`,
  );
}
assert.match(
  sqlText,
  /GRANT\s+EXECUTE\s+ON\s+FUNCTION\s+public\.hook_enforce_mahidol_email\(JSONB\)\s+TO\s+supabase_auth_admin/i,
  "SQL hook must grant EXECUTE to supabase_auth_admin",
);
assert.match(
  sqlText,
  /REVOKE\s+EXECUTE\s+ON\s+FUNCTION\s+public\.hook_enforce_mahidol_email\(JSONB\)\s+FROM\s+authenticated,\s*anon,\s*PUBLIC/i,
  "SQL hook must revoke EXECUTE from authenticated, anon, and PUBLIC",
);
console.log(
  "✓ 4. supabase/migrations/003_mahidol_email_auth_hook.sql enforces all 4 exact domains & least-privilege grants",
);

console.log("\nALL MAHIDOL 4-DOMAIN EMAIL POLICY CHECKS PASSED!");
