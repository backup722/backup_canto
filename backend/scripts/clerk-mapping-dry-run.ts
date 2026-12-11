import { open } from 'node:fs/promises';
import { MAX_REHEARSAL_BYTES, parseBoundedJson, rehearseIdentityMappings } from '../src/modules/authentication/auth-identity-rehearsal.js';

async function readInput(path: string): Promise<unknown> {
  const file = await open(path, 'r');
  try {
    const info = await file.stat();
    if (!info.isFile() || info.size > MAX_REHEARSAL_BYTES) throw Error('input');
    const bytes = Buffer.alloc(MAX_REHEARSAL_BYTES + 1);
    let size = 0;
    while (size < bytes.length) {
      const next = await file.read(bytes, size, bytes.length - size, null);
      if (next.bytesRead === 0) break;
      size += next.bytesRead;
    }
    return parseBoundedJson(bytes.subarray(0, size));
  } finally { await file.close(); }
}
try {
  const args = process.argv.slice(2);
  if (args.length !== 6 || args[0] !== '--issuer' || args[2] !== '--manifest' || args[4] !== '--snapshot') throw Error('usage');
  const report = rehearseIdentityMappings(await readInput(args[3]!), await readInput(args[5]!), args[1]!);
  console.log(JSON.stringify(report, null, 2));
  process.exitCode = report.readyForReview ? 0 : 1;
} catch {
  console.error(JSON.stringify({ error: 'INVALID_INPUT', message: 'Use --issuer <trusted HTTPS origin> --manifest <file> --snapshot <file>; check the documented input schema and limits. No changes made.' }));
  process.exitCode = 2;
}
