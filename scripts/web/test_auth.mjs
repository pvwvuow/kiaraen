// Offline checks for web/kiara-auth.js auth additions (no DOM needed):
//  - the file parses
//  - the bundled SHA-256 produces the RFC 7636 PKCE challenge vector
//    (crypto.subtle is not guaranteed in a file:// WebView, so Google
//    sign-in depends on this implementation being exact)
// Run: node scripts/web/test_auth.mjs
import fs from "node:fs";
import vm from "node:vm";

const src = fs.readFileSync(new URL("../../web/kiara-auth.js", import.meta.url), "utf8");
new vm.Script(src); // syntax check

const start = src.indexOf("function sha256Bytes");
const end = src.indexOf("function openExternal");
if (start < 0 || end < 0) { console.error("FAIL: sha256Bytes not found"); process.exit(1); }
const sha256Bytes = vm.runInNewContext(src.slice(start, end) + "\nsha256Bytes");
const b64url = bytes => Buffer.from(bytes).toString("base64url");

const cases = [
  ["", "47DEQpj8HBSa-_TImW-5JCeuQeRkm5NMpJWZG3hSuFU"],
  ["abc", "ungWv48Bz-pBQUDeXa4iI7ADYaOWF3qctBD_YfIAFa0"],
  // RFC 7636 appendix B: verifier -> challenge
  ["dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk",
   "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"],
];
for (const [input, expected] of cases) {
  const got = b64url(sha256Bytes(input));
  if (got !== expected) {
    console.error(`FAIL: sha256(${JSON.stringify(input)}) = ${got}, want ${expected}`);
    process.exit(1);
  }
  console.log("ok - PKCE challenge vector", JSON.stringify(input.slice(0, 12)));
}
console.log("auth web checks passed");
