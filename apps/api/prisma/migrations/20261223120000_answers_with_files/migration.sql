-- AlterTable
ALTER TABLE "attachments" ADD COLUMN     "reply_id" UUID;

-- AlterTable
ALTER TABLE "message_replies" ALTER COLUMN "body" DROP NOT NULL;

-- CreateIndex
CREATE INDEX "attachments_reply_id_idx" ON "attachments"("reply_id");

-- AddForeignKey
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_reply_id_fkey" FOREIGN KEY ("reply_id") REFERENCES "message_replies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
