import fs from "node:fs/promises";
import path from "node:path";
import { config } from "../config/index.js";
import { logger } from "../logger/index.js";
import { AppError } from "../errors/AppError.js";

export interface IStorageService {
  save(filename: string, buffer: Buffer): Promise<{ storagePath: string; fileSize: number }>;
  read(filename: string): Promise<Buffer>;
  delete(filename: string): Promise<void>;
  exists(filename: string): Promise<boolean>;
  getPhysicalPath(filename: string): string;
}

export class LocalStorageService implements IStorageService {
  private baseDir: string;

  constructor(customStorageDir?: string) {
    this.baseDir = path.resolve(customStorageDir || config.STORAGE_DIR);
  }

  /**
   * Initializes storage directory if it does not already exist.
   */
  public async init(): Promise<void> {
    try {
      await fs.mkdir(this.baseDir, { recursive: true });
    } catch (err) {
      logger.error({ err, baseDir: this.baseDir }, "Failed to create storage directory");
      throw new AppError("Storage initialization error", 500);
    }
  }

  /**
   * Resolves safe physical path and guards against path traversal attempts.
   */
  public getPhysicalPath(filename: string): string {
    // Disallow directory separators, null bytes, or traversal patterns in filename
    const sanitized = path.basename(filename);
    if (!sanitized || sanitized !== filename || filename.includes("..") || filename.includes("/") || filename.includes("\\")) {
      throw new AppError("Invalid storage filename or path traversal detected", 400, "INVALID_FILENAME");
    }

    const resolved = path.resolve(this.baseDir, sanitized);
    if (!resolved.startsWith(this.baseDir)) {
      throw new AppError("Path traversal violation", 403, "PATH_TRAVERSAL_DETECTED");
    }

    return resolved;
  }

  /**
   * Saves a buffer to local disk under the generated filename.
   */
  public async save(filename: string, buffer: Buffer): Promise<{ storagePath: string; fileSize: number }> {
    await this.init();
    const targetPath = this.getPhysicalPath(filename);

    try {
      // Flag 'wx': fails if path exists, preventing accidental overwrite
      await fs.writeFile(targetPath, buffer, { flag: "wx" });
      return {
        storagePath: filename, // Store relative identifier, never leak full host filesystem path
        fileSize: buffer.length,
      };
    } catch (err: any) {
      if (err.code === "EEXIST") {
        throw new AppError("File already exists", 409, "FILE_COLLISION");
      }
      logger.error({ err, filename }, "Failed to save file to local storage");
      throw new AppError("Failed to save uploaded file", 500, "STORAGE_ERROR");
    }
  }

  /**
   * Reads a file buffer from local disk.
   */
  public async read(filename: string): Promise<Buffer> {
    const targetPath = this.getPhysicalPath(filename);
    try {
      return await fs.readFile(targetPath);
    } catch (err: any) {
      if (err.code === "ENOENT") {
        throw new AppError("Stored file not found", 404, "FILE_NOT_FOUND");
      }
      logger.error({ err, filename }, "Failed to read file from storage");
      throw new AppError("Failed to read file", 500, "STORAGE_ERROR");
    }
  }

  /**
   * Deletes a file from local disk safely.
   */
  public async delete(filename: string): Promise<void> {
    const targetPath = this.getPhysicalPath(filename);
    try {
      await fs.unlink(targetPath);
    } catch (err: any) {
      if (err.code === "ENOENT") {
        return; // Idempotent: safe if already deleted
      }
      logger.warn({ err, filename }, "Failed to delete file from storage");
    }
  }

  /**
   * Checks whether a file exists in storage.
   */
  public async exists(filename: string): Promise<boolean> {
    const targetPath = this.getPhysicalPath(filename);
    try {
      await fs.access(targetPath);
      return true;
    } catch {
      return false;
    }
  }
}

export const storageService = new LocalStorageService();
