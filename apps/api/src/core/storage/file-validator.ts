import { BadRequestError } from "../errors/AppError.js";

export type SupportedExtension = "pdf" | "docx";
export type SupportedMimeType =
  | "application/pdf"
  | "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export interface FileValidationResult {
  isValid: boolean;
  extension: SupportedExtension;
  mimeType: SupportedMimeType;
}

/**
 * Magic Bytes signatures:
 * - PDF: %PDF (0x25, 0x50, 0x44, 0x46)
 * - DOCX: PK\x03\x04 (ZIP header: 0x50, 0x4B, 0x03, 0x04)
 */
const PDF_MAGIC = Buffer.from([0x25, 0x50, 0x44, 0x46]);
const DOCX_ZIP_MAGIC = Buffer.from([0x50, 0x4B, 0x03, 0x04]);

export class FileValidator {
  /**
   * Validates a buffer's true signature and cross-checks with declared extension.
   * Rejects spoofed, corrupted, or unsupported files.
   */
  public static validateBuffer(buffer: Buffer, declaredOriginalName: string): FileValidationResult {
    if (!buffer || buffer.length === 0) {
      throw new BadRequestError("File is empty (0 bytes)", "EMPTY_FILE");
    }

    if (buffer.length < 4) {
      throw new BadRequestError("File is too small or corrupted to verify header", "INVALID_FILE_SIGNATURE");
    }

    const lowerName = declaredOriginalName.toLowerCase().trim();
    const ext = lowerName.split(".").pop();

    if (!ext || (ext !== "pdf" && ext !== "docx")) {
      throw new BadRequestError("Unsupported file extension. Only .pdf and .docx are permitted", "UNSUPPORTED_EXTENSION");
    }

    const first4 = buffer.subarray(0, 4);

    if (ext === "pdf") {
      if (!first4.equals(PDF_MAGIC)) {
        throw new BadRequestError("Invalid PDF header signature. File is not a valid PDF or has been spoofed", "INVALID_FILE_SIGNATURE");
      }

      return {
        isValid: true,
        extension: "pdf",
        mimeType: "application/pdf",
      };
    }

    if (ext === "docx") {
      if (!first4.equals(DOCX_ZIP_MAGIC)) {
        throw new BadRequestError("Invalid DOCX header signature. File is not a valid DOCX or has been spoofed", "INVALID_FILE_SIGNATURE");
      }

      return {
        isValid: true,
        extension: "docx",
        mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      };
    }

    throw new BadRequestError("Unsupported document format", "UNSUPPORTED_FORMAT");
  }
}
