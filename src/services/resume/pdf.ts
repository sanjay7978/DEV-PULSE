import { extractText, getDocumentProxy } from "unpdf";
import { AppError } from "@/lib/errors";

export const RESUME_PDF_MAX_BYTES = 2 * 1024 * 1024;
export const RESUME_PDF_MAX_PAGES = 6;

const unreadable = (message: string) => new AppError(message, 400, "RESUME_UNREADABLE");

/** Text of a resume PDF. Nothing is written to disk; the bytes are dropped after this returns. */
export async function pdfToText(bytes: Uint8Array): Promise<string> {
  if (bytes.byteLength > RESUME_PDF_MAX_BYTES) throw unreadable("Resumes are limited to 2 MB.");
  // "%PDF-" header: don't hand arbitrary files to the parser.
  if (!(bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d)) {
    throw unreadable("That file isn't a PDF. Upload a PDF, or paste the resume text.");
  }
  let pdf: Awaited<ReturnType<typeof getDocumentProxy>>;
  try {
    pdf = await getDocumentProxy(bytes);
  } catch {
    throw unreadable("This PDF couldn't be read. Try exporting it again, or paste the text.");
  }
  try {
    if (pdf.numPages > RESUME_PDF_MAX_PAGES) throw unreadable(`Resumes are limited to ${RESUME_PDF_MAX_PAGES} pages.`);
    const { text } = await extractText(pdf, { mergePages: true });
    return text;
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw unreadable("This PDF couldn't be read. Try exporting it again, or paste the text.");
  }
}
