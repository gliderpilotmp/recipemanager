// Stellt den fertigen Ordner für die Synology zusammen: paket/rezepte
import { cpSync, rmSync } from 'node:fs';
const out = 'paket/rezepte';
rmSync('paket', { recursive: true, force: true });
cpSync('synology', out, { recursive: true });
cpSync('server/server.mjs', `${out}/server.mjs`);
cpSync('dist', `${out}/app`, { recursive: true });
console.log(`Fertig: ${out}`);
