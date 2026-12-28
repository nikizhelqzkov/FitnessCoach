import { MAX_BACKUP_BYTES, type FileExchange, type PdfExporter } from '@fc/app/src/ports';

const PRINT_FRAME_ATTR = 'data-fc-print';
const REVOKE_AFTER_MS = 60_000;

/** Hidden same-origin iframe without scripts; the parent calls print() on it. */
export function iframePdfExporter(doc: Document): PdfExporter {
  return {
    print: (html, jobName) =>
      new Promise((resolve, reject) => {
        for (const old of doc.querySelectorAll(`iframe[${PRINT_FRAME_ATTR}]`)) old.remove();
        const frame = doc.createElement('iframe');
        frame.setAttribute(PRINT_FRAME_ATTR, '');
        // allow-modals lets print() open the dialog; without allow-scripts the document stays inert.
        frame.setAttribute('sandbox', 'allow-same-origin allow-modals');
        frame.setAttribute('aria-hidden', 'true');
        frame.tabIndex = -1;
        frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
        frame.onload = () => {
          const win = frame.contentWindow;
          if (!win || !frame.contentDocument) {
            reject(new Error('print frame unavailable'));
            return;
          }
          frame.contentDocument.title = jobName;
          win.addEventListener('afterprint', () => frame.remove(), { once: true });
          win.focus();
          win.print();
          resolve();
        };
        frame.srcdoc = html;
        doc.body.appendChild(frame);
      }),
  };
}

/** Download via Blob + <a download>; open via a file input. Browsers cannot report a cancelled download. */
export function browserFileExchange(doc: Document, extensions: readonly string[]): FileExchange {
  let pendingOpen: ((text: string | undefined) => void) | undefined;
  return {
    save: (fileName, mime, content) => {
      const url = URL.createObjectURL(new Blob([content], { type: mime }));
      const link = doc.createElement('a');
      link.href = url;
      link.download = fileName;
      link.rel = 'noopener';
      doc.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS);
      return Promise.resolve(true);
    },
    open: (mime) =>
      new Promise((resolve, reject) => {
        pendingOpen?.(undefined);
        pendingOpen = resolve;
        const input = doc.createElement('input');
        input.type = 'file';
        input.accept = [...extensions, mime].join(',');
        input.style.display = 'none';
        const finish = () => {
          input.remove();
          if (pendingOpen === resolve) pendingOpen = undefined;
        };
        input.addEventListener('cancel', () => {
          finish();
          resolve(undefined);
        });
        input.addEventListener('change', () => {
          finish();
          const file = input.files?.[0];
          if (!file) resolve(undefined);
          else if (file.size > MAX_BACKUP_BYTES) reject(new RangeError('file too large'));
          else file.text().then(resolve, reject);
        });
        doc.body.appendChild(input);
        input.click();
      }),
  };
}
