import { resizeImage } from './images';

/** Behebt typische Lesefehler bei Mengen: „½“ wird oft als „%“ gelesen, „TL“ als „TIL“. */
export const fixOcr = (text: string) => text.replace(/^(\s*\d*\s*)%(?=\s)/gm, '$1½').replace(/\bT[Il1|]L\b/g, 'TL').replace(/\bE[Il1|]L\b/g, 'EL');

/** Texterkennung komplett am Gerät. Alle Dateien liegen in der App selbst. */
export async function readTextFromPhotos(photos: Blob[], onProgress: (share: number) => void): Promise<string> {
  const { createWorker, OEM } = await import('tesseract.js');
  const base = new URL('ocr', document.baseURI).href;
  let page = 0;
  const worker = await createWorker('deu', OEM.LSTM_ONLY, {
    workerPath: `${base}/worker.min.js`, corePath: base, langPath: base, workerBlobURL: false,
    logger: (m) => { if (m.status === 'recognizing text') onProgress((page + m.progress) / photos.length); },
  });
  try {
    const texts: string[] = [];
    for (const photo of photos) {
      const { data } = await worker.recognize(await resizeImage(photo, 2400, 0.95));
      texts.push(data.text);
      page++;
    }
    return fixOcr(texts.join('\n'));
  } finally {
    await worker.terminate();
  }
}
