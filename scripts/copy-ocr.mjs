// Kopiert die Texterkennung in public/ocr, damit Fotos nie einen fremden Server brauchen.
import { cpSync, mkdirSync } from 'node:fs';
const out = 'public/ocr';
mkdirSync(out, { recursive: true });
cpSync('node_modules/tesseract.js/dist/worker.min.js', `${out}/worker.min.js`);
for (const v of ['lstm', 'simd-lstm', 'relaxedsimd-lstm'])
  cpSync(`node_modules/tesseract.js-core/tesseract-core-${v}.wasm.js`, `${out}/tesseract-core-${v}.wasm.js`);
cpSync('node_modules/@tesseract.js-data/deu/4.0.0_best_int/deu.traineddata.gz', `${out}/deu.traineddata.gz`);
