-- AlterEnum
ALTER TYPE "ActorType" ADD VALUE 'SENDER';

-- AlterTable
ALTER TABLE "message_replies" ADD COLUMN     "questions" TEXT[] DEFAULT ARRAY[]::TEXT[],
ALTER COLUMN "added_by_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "messages" ADD COLUMN     "chat_hash" CHAR(64);

-- CreateIndex
CREATE INDEX "messages_chat_hash_received_at_idx" ON "messages"("chat_hash", "received_at");

-- Rules that Prisma cannot express.
ALTER TABLE "messages"
  ADD CONSTRAINT "messages_chat_hash_hex" CHECK ("chat_hash" IS NULL OR "chat_hash" ~ '^[0-9a-f]{64}$');
