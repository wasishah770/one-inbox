import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import type { Attachment } from '../generated/prisma/client.js';
import { FileStorage } from '../files/file-storage.js';
import { AiLimitError } from './ai-limit.js';
import { MediaReader } from './media-reader.js';

/** Reads a message's voice notes and images once and stores the text next to the file. */
@Injectable()
export class AttachmentReader {
  private readonly logger = new Logger(AttachmentReader.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: FileStorage,
    private readonly media: MediaReader,
  ) {}

  /** Returns how many attachments could not be read. Ones already read are not read again. */
  async readAll(messageId: string): Promise<number> {
    const unread = await this.prisma.attachment.findMany({
      where: { messageId, extractionStatus: { not: 'SUCCEEDED' } },
      orderBy: { createdAt: 'asc' },
    });
    let failures = 0;
    for (const attachment of unread) {
      if (!(await this.read(attachment))) failures++;
    }
    return failures;
  }

  private async read(attachment: Attachment): Promise<boolean> {
    const where = { id: attachment.id };
    try {
      const file = {
        data: await this.storage.read(attachment.storagePath),
        contentType: attachment.contentType,
        name: attachment.storagePath,
      };
      const extractedText =
        attachment.kind === 'VOICE'
          ? await this.media.transcribe(file)
          : await this.media.readImage(file);
      await this.prisma.attachment.update({
        where,
        data: { extractedText, extractionStatus: 'SUCCEEDED', extractionError: null },
      });
      return true;
    } catch (error) {
      // The file is fine and can be read later.
      if (error instanceof AiLimitError) throw error;
      const reason = error instanceof Error ? error.message : 'Unknown error';
      this.logger.warn(`Attachment ${attachment.id} could not be read: ${reason.slice(0, 300)}`);
      await this.prisma.attachment.update({
        where,
        data: { extractionStatus: 'FAILED', extractionError: reason.slice(0, 1_000) },
      });
      return false;
    }
  }
}
