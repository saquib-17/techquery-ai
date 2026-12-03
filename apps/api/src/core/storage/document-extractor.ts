import { createRequire } from "module";
import mammoth from "mammoth";
import { logger } from "../logger/index.js";
import { BadRequestError } from "../errors/AppError.js";

const require = createRequire(import.meta.url);
// Direct import of lib/pdf-parse bypasses the debug block in pdf-parse/index.js that attempts to open test/data files when module.parent is not present in ESM/Vitest
const pdfParse = require("pdf-parse/lib/pdf-parse.js") as (dataBuffer: Buffer, options?: any) => Promise<{ text: string }>;

export class DocumentExtractor {
  // Maximum character limit for extracted resume text to prevent database overflow (100k chars ~ 20-30 pages)
  public static readonly MAX_TEXT_LENGTH = 100000;

  /**
   * Extracts clean, normalized plaintext from a PDF or DOCX buffer.
   */
  public static async extractText(buffer: Buffer, extension: "pdf" | "docx"): Promise<string> {
    if (!buffer || buffer.length === 0) {
      throw new BadRequestError("Document buffer is empty", "EMPTY_DOCUMENT");
    }

    try {
      let rawText = "";

      if (extension === "pdf") {
        try {
          const pdfData = await pdfParse(buffer);
          rawText = pdfData.text || "";
        } catch (pdfErr: any) {
          // Detect password-protected or encrypted PDF
          if (pdfErr.name === "PasswordException" || pdfErr.message?.toLowerCase().includes("password") || pdfErr.message?.toLowerCase().includes("encrypt")) {
            throw new BadRequestError("Password-protected or encrypted PDFs cannot be processed. Please provide an unprotected PDF.", "PASSWORD_PROTECTED_PDF");
          }
          throw new BadRequestError("Failed to parse PDF document. File may be corrupted or malformed.", "CORRUPTED_DOCUMENT");
        }
      } else if (extension === "docx") {
        try {
          const docxResult = await mammoth.extractRawText({ buffer });
          rawText = docxResult.value || "";
        } catch (docxErr: any) {
          throw new BadRequestError("Failed to parse DOCX document. File may be corrupted or malformed.", "CORRUPTED_DOCUMENT");
        }
      }

      // Normalize text:
      // 1. Strip null bytes (\0) which crash PostgreSQL text fields
      // 2. Normalize CRLF to LF
      // 3. Strip excessive whitespace/tabs while keeping paragraph structure
      let normalized = rawText
        .replace(/\0/g, "")
        .replace(/\r\n/g, "\n")
        .replace(/[ \t]+/g, " ")
        .replace(/\n{3,}/g, "\n\n")
        .trim();

      // Enforce text length limits
      if (normalized.length > this.MAX_TEXT_LENGTH) {
        normalized = normalized.substring(0, this.MAX_TEXT_LENGTH);
      }

      if (!normalized || normalized.length < 10) {
        throw new BadRequestError(
          "Document contains insufficient readable text. Scanned image-only documents, non-DOCX archives, or empty files are not supported.",
          "UNREADABLE_DOCUMENT"
        );
      }

      return normalized;
    } catch (err: any) {
      if (err instanceof BadRequestError) {
        throw err;
      }
      logger.error({ err, extension }, "Unexpected document extraction error");
      throw new BadRequestError("Document extraction failed", "EXTRACTION_FAILED");
    }
  }
}

