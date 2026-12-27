/**
 * Sekundo Smart Hybrid PDF Engine (`doc/smartPdf.ts`)
 *
 * Implements the ZUGFeRD / Factur-X Smart Hybrid PDF pattern (inspired by HeissLab CV-Maker):
 * - Embeds `sekundo-source.sdoc.yaml` and `sekundo-board.json` directly inside the PDF's
 *   `/Names /EmbeddedFiles` dictionary without altering visual rendering.
 * - Extracts the lossless `.sdoc.yaml` and structured JSON manifest back out of ANY Sekundo
 *   Smart PDF (whether produced by Sekundo Core/App, `@heisslab/sekundo-mcp`, or Backend API),
 *   so AI Agents and humans can inspect, patch, restyle, resize (A3/A4/A5), and recompile
 *   any generated PDF without ever recreating it from scratch!
 */

export const SEKUNDO_SDOC_ATTACHMENT = 'sekundo-source.sdoc.yaml';
export const SEKUNDO_MANIFEST_ATTACHMENT = 'sekundo-board.json';
export const MAX_EMBEDDED_SDOC_BYTES = 256 * 1024; // 256 KB safety cap against YAML/ZIP bombs

export interface SmartPdfEmbedPayload {
  sdocYaml: string;
  manifest?: Record<string, unknown>;
}

export interface SmartPdfExtractedBundle {
  found: boolean;
  sdocYaml: string | null;
  manifest: Record<string, unknown> | null;
  attachments: string[];
}

async function getPdfLib() {
  return await import('pdf-lib');
}

function decodePdfString(obj: any): string {
  if (!obj) return '';
  if (typeof obj.decodeText === 'function') {
    try {
      return obj.decodeText();
    } catch {
      // fallback below
    }
  }
  if (typeof obj.asString === 'function') {
    return obj.asString();
  }
  return String(obj.value ?? obj ?? '').replace(/^\(|\)$/g, '');
}

function collectNameTreeEntries(
  node: any,
  pdfDoc: any,
  PDFName: any,
  PDFDict: any,
  PDFArray: any,
  out: Array<{ name: string; spec: any }>,
  depth = 0
): void {
  if (!node || depth > 8) return;
  const dict = pdfDoc.context.lookupMaybe(node, PDFDict) ?? (node instanceof PDFDict ? node : null);
  if (!dict) return;

  const namesArr = dict.lookupMaybe(PDFName.of('Names'), PDFArray);
  if (namesArr) {
    for (let i = 0; i + 1 < namesArr.size(); i += 2) {
      const keyObj = namesArr.lookup(i);
      const valObj = namesArr.lookup(i + 1);
      const name = decodePdfString(keyObj);
      if (name && valObj) {
        out.push({ name, spec: valObj });
      }
    }
  }

  const kidsArr = dict.lookupMaybe(PDFName.of('Kids'), PDFArray);
  if (kidsArr) {
    for (let i = 0; i < kidsArr.size(); i++) {
      collectNameTreeEntries(kidsArr.lookup(i), pdfDoc, PDFName, PDFDict, PDFArray, out, depth + 1);
    }
  }
}

/**
 * Attaches lossless `sekundo-source.sdoc.yaml` and optional `sekundo-board.json`
 * into an already-instantiated `pdf-lib` `PDFDocument` before `.save()`.
 */
export async function attachSdocBundleToPdfDoc(
  pdfDoc: any,
  payload: SmartPdfEmbedPayload
): Promise<boolean> {
  const encoder = new TextEncoder();
  const yamlBytes = encoder.encode(payload.sdocYaml || '');
  if (yamlBytes.byteLength === 0 || yamlBytes.byteLength > MAX_EMBEDDED_SDOC_BYTES) {
    return false;
  }

  await pdfDoc.attach(yamlBytes, SEKUNDO_SDOC_ATTACHMENT, {
    mimeType: 'text/yaml',
    description: 'Sekundo Canonical SDOC YAML Source (Lossless Editable)',
    creationDate: new Date(),
    modificationDate: new Date(),
  });

  if (payload.manifest && typeof payload.manifest === 'object') {
    const manifestBytes = encoder.encode(JSON.stringify(payload.manifest, null, 2));
    if (manifestBytes.byteLength <= MAX_EMBEDDED_SDOC_BYTES) {
      await pdfDoc.attach(manifestBytes, SEKUNDO_MANIFEST_ATTACHMENT, {
        mimeType: 'application/json',
        description: 'Sekundo Structured Board Manifest (Lossless Agent Editing)',
        creationDate: new Date(),
        modificationDate: new Date(),
      });
    }
  }

  return true;
}

/**
 * Embeds `sekundo-source.sdoc.yaml` and optional `sekundo-board.json` into raw PDF bytes,
 * returning upgraded Smart Hybrid PDF bytes.
 */
export async function embedSdocBundleInPdf(
  pdfBytes: Uint8Array,
  payload: SmartPdfEmbedPayload
): Promise<Uint8Array> {
  const { PDFDocument } = await getPdfLib();
  const pdfDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
  const attached = await attachSdocBundleToPdfDoc(pdfDoc, payload);
  if (!attached) return pdfBytes;
  return await pdfDoc.save({ useObjectStreams: true });
}

/**
 * Extracts lossless `sekundo-source.sdoc.yaml` and `sekundo-board.json` from any Sekundo Smart PDF.
 * Handles both compressed (`/FlateDecode`) and uncompressed embedded streams safely under 256 KB.
 */
export async function extractSdocBundleFromPdf(
  pdfBytes: Uint8Array
): Promise<SmartPdfExtractedBundle> {
  try {
    const { PDFDocument, PDFName, PDFDict, PDFArray, PDFRawStream, decodePDFRawStream } =
      await getPdfLib();
    const pdfDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
    const namesDict = pdfDoc.catalog.lookupMaybe(PDFName.of('Names'), PDFDict);
    if (!namesDict) {
      return { found: false, sdocYaml: null, manifest: null, attachments: [] };
    }
    const efTree = namesDict.lookupMaybe(PDFName.of('EmbeddedFiles'), PDFDict);
    if (!efTree) {
      return { found: false, sdocYaml: null, manifest: null, attachments: [] };
    }

    const entries: Array<{ name: string; spec: any }> = [];
    collectNameTreeEntries(efTree, pdfDoc, PDFName, PDFDict, PDFArray, entries);

    const decoder = new TextDecoder('utf-8');
    let sdocYaml: string | null = null;
    let manifest: Record<string, unknown> | null = null;
    const attachments: string[] = [];

    for (const entry of entries) {
      const specDict =
        entry.spec instanceof PDFDict
          ? entry.spec
          : pdfDoc.context.lookupMaybe(entry.spec, PDFDict);
      if (!specDict) continue;

      const fName =
        decodePdfString(specDict.lookup(PDFName.of('UF'))) ||
        decodePdfString(specDict.lookup(PDFName.of('F'))) ||
        entry.name;
      attachments.push(fName);

      if (
        fName !== SEKUNDO_SDOC_ATTACHMENT &&
        fName !== SEKUNDO_MANIFEST_ATTACHMENT &&
        !fName.endsWith('.sdoc.yaml')
      ) {
        continue;
      }

      const efDict = specDict.lookupMaybe(PDFName.of('EF'), PDFDict);
      if (!efDict) continue;
      const streamObj =
        efDict.lookup(PDFName.of('UF')) || efDict.lookup(PDFName.of('F'));
      if (!streamObj) continue;

      let rawBytes: Uint8Array | null = null;
      if (streamObj instanceof PDFRawStream) {
        // Guard against oversized compressed/uncompressed Smart PDF streams before decoding
        const compressedLen = streamObj.contents?.byteLength ?? 0;
        const paramsDict = streamObj.dict.lookupMaybe(PDFName.of('Params'), PDFDict);
        const declaredSize = paramsDict?.lookup(PDFName.of('Size'));
        const declaredNum =
          declaredSize && typeof (declaredSize as any).asNumber === 'function'
            ? Number((declaredSize as any).asNumber())
            : 0;
        if (compressedLen > MAX_EMBEDDED_SDOC_BYTES || declaredNum > MAX_EMBEDDED_SDOC_BYTES) {
          continue;
        }
        const decoded = decodePDFRawStream(streamObj).decode();
        rawBytes = decoded;
      } else if (typeof (streamObj as any).getContents === 'function') {
        rawBytes = (streamObj as any).getContents();
      }

      if (!rawBytes || rawBytes.byteLength > MAX_EMBEDDED_SDOC_BYTES) continue;
      const text = decoder.decode(rawBytes);

      if (fName === SEKUNDO_SDOC_ATTACHMENT || (!sdocYaml && fName.endsWith('.sdoc.yaml'))) {
        sdocYaml = text;
      } else if (fName === SEKUNDO_MANIFEST_ATTACHMENT) {
        try {
          const parsed = JSON.parse(text);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            manifest = parsed as Record<string, unknown>;
          }
        } catch {
          // ignore malformed manifest JSON
        }
      }
    }

    return {
      found: Boolean(sdocYaml || manifest),
      sdocYaml,
      manifest,
      attachments,
    };
  } catch {
    return { found: false, sdocYaml: null, manifest: null, attachments: [] };
  }
}
