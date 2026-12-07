import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Manifeste lu par le hub : GET <url>/fsq-manifest.json. Le schéma est Manifest dans contracts/integration-v1.yaml. */
export const manifest = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../fsq-manifest.json'), 'utf8'),
) as { id: string; contractVersion: string };
