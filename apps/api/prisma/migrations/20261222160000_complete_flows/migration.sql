-- CreateEnum
CREATE TYPE "RecordStatus" AS ENUM ('OPEN', 'DONE', 'CANCELLED');

-- AlterTable
ALTER TABLE "department_records" ADD COLUMN     "close_note" VARCHAR(1000),
ADD COLUMN     "closed_at" TIMESTAMPTZ(3),
ADD COLUMN     "closed_by_id" UUID,
ADD COLUMN     "status" "RecordStatus" NOT NULL DEFAULT 'OPEN';

-- AlterTable
ALTER TABLE "staff" ADD COLUMN     "last_login_at" TIMESTAMPTZ(3),
ADD COLUMN     "link_expires_at" TIMESTAMPTZ(3),
ADD COLUMN     "link_hash" CHAR(64);

-- CreateTable
CREATE TABLE "message_replies" (
    "id" UUID NOT NULL,
    "message_id" UUID NOT NULL,
    "body" VARCHAR(2000) NOT NULL,
    "added_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "message_replies_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "message_replies_message_id_created_at_idx" ON "message_replies"("message_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "staff_link_hash_key" ON "staff"("link_hash");

-- AddForeignKey
ALTER TABLE "message_replies" ADD CONSTRAINT "message_replies_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "message_replies" ADD CONSTRAINT "message_replies_added_by_id_fkey" FOREIGN KEY ("added_by_id") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "department_records" ADD CONSTRAINT "department_records_closed_by_id_fkey" FOREIGN KEY ("closed_by_id") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Rules that Prisma cannot express.
ALTER TABLE "staff"
  ADD CONSTRAINT "staff_link_fields_together" CHECK (("link_hash" IS NULL) = ("link_expires_at" IS NULL)),
  ADD CONSTRAINT "staff_link_hash_hex" CHECK ("link_hash" IS NULL OR "link_hash" ~ '^[0-9a-f]{64}$');

ALTER TABLE "department_records"
  ADD CONSTRAINT "department_records_closed_fields_together" CHECK (
    ("status" = 'OPEN') = ("closed_by_id" IS NULL) AND ("status" = 'OPEN') = ("closed_at" IS NULL)
  ),
  ADD CONSTRAINT "department_records_cancelled_has_reason" CHECK ("status" <> 'CANCELLED' OR "close_note" IS NOT NULL);
