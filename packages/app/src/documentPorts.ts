import { createContext, useContext } from 'react';
import type { BackupCrypto, FileExchange, MusicControl, PdfExporter } from './ports';

/** Optional platform services; a missing one hides the feature that needs it. */
export interface DocumentPorts {
  pdfExporter?: PdfExporter;
  backupCrypto?: BackupCrypto;
  fileExchange?: FileExchange;
  music?: MusicControl;
}

const DocumentPortsContext = createContext<DocumentPorts>({});
export const DocumentPortsProvider = DocumentPortsContext.Provider;

export function useDocumentPorts(): DocumentPorts {
  return useContext(DocumentPortsContext);
}
