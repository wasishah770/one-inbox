-- CreateEnum
CREATE TYPE "Department" AS ENUM ('SALES', 'FINANCE', 'RECOVERY', 'CUSTOMER_SERVICE', 'MARKETING_LEADS', 'FILE_TRANSFER_POSSESSION');

-- CreateEnum
CREATE TYPE "PlotCategory" AS ENUM ('RESIDENTIAL', 'COMMERCIAL');

-- CreateEnum
CREATE TYPE "PlotStatus" AS ENUM ('AVAILABLE', 'BOOKED', 'SOLD', 'POSSESSION_GIVEN');

-- CreateEnum
CREATE TYPE "InstallmentStatus" AS ENUM ('PENDING', 'PARTIALLY_PAID', 'PAID');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'BANK_DEPOSIT', 'BANK_TRANSFER', 'CHEQUE');

-- CreateEnum
CREATE TYPE "StaffRole" AS ENUM ('ADMIN', 'REVIEWER');

-- CreateEnum
CREATE TYPE "MessageChannel" AS ENUM ('WHATSAPP', 'SMS', 'EMAIL', 'WEB');

-- CreateEnum
CREATE TYPE "MessageStatus" AS ENUM ('RECEIVED', 'PROCESSING', 'NEEDS_INFO', 'AWAITING_REVIEW', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "AttachmentKind" AS ENUM ('VOICE', 'IMAGE');

-- CreateEnum
CREATE TYPE "ExtractionStatus" AS ENUM ('PENDING', 'SUCCEEDED', 'FAILED');

-- CreateEnum
CREATE TYPE "AgentRunStatus" AS ENUM ('RUNNING', 'SUCCEEDED', 'FAILED');

-- CreateEnum
CREATE TYPE "RecordType" AS ENUM ('PLOT_BOOKING', 'PAYMENT_RECEIPT', 'PAYMENT_DISPUTE', 'RECOVERY_PROMISE', 'COMPLAINT', 'LEAD', 'TRANSFER_REQUEST', 'POSSESSION_REQUEST', 'GENERAL_INQUIRY');

-- CreateEnum
CREATE TYPE "DraftStatus" AS ENUM ('PENDING_REVIEW', 'NEEDS_INFO', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "JobType" AS ENUM ('EXTRACT_ATTACHMENT', 'PROCESS_MESSAGE');

-- CreateEnum
CREATE TYPE "JobStatus" AS ENUM ('PENDING', 'RUNNING', 'SUCCEEDED', 'FAILED');

-- CreateEnum
CREATE TYPE "ActorType" AS ENUM ('STAFF', 'AGENT', 'SYSTEM');

-- CreateTable
CREATE TABLE "plots" (
    "id" UUID NOT NULL,
    "code" VARCHAR(16) NOT NULL,
    "block" VARCHAR(4) NOT NULL,
    "number" INTEGER NOT NULL,
    "size_marla" INTEGER NOT NULL,
    "category" "PlotCategory" NOT NULL DEFAULT 'RESIDENTIAL',
    "status" "PlotStatus" NOT NULL DEFAULT 'AVAILABLE',
    "list_price_pkr" INTEGER,
    "owner_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "plots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "owners" (
    "id" UUID NOT NULL,
    "full_name" VARCHAR(120) NOT NULL,
    "cnic" VARCHAR(13),
    "phone" VARCHAR(16),
    "email" VARCHAR(254),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "owners_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dealers" (
    "id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "agency_name" VARCHAR(120) NOT NULL,
    "phone" VARCHAR(16),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "dealers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "installments" (
    "id" UUID NOT NULL,
    "plot_id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "sequence" INTEGER NOT NULL,
    "due_date" DATE NOT NULL,
    "amount_pkr" INTEGER NOT NULL,
    "paid_pkr" INTEGER NOT NULL DEFAULT 0,
    "late_fee_pkr" INTEGER NOT NULL DEFAULT 0,
    "status" "InstallmentStatus" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "installments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments" (
    "id" UUID NOT NULL,
    "plot_id" UUID NOT NULL,
    "owner_id" UUID,
    "installment_id" UUID,
    "amount_pkr" INTEGER NOT NULL,
    "paid_on" DATE NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "reference" VARCHAR(64),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staff" (
    "id" UUID NOT NULL,
    "full_name" VARCHAR(120) NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "role" "StaffRole" NOT NULL DEFAULT 'REVIEWER',
    "department" "Department",
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "staff_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "messages" (
    "id" UUID NOT NULL,
    "channel" "MessageChannel" NOT NULL,
    "external_id" VARCHAR(255),
    "sender_name" VARCHAR(120),
    "sender_phone" VARCHAR(16),
    "sender_email" VARCHAR(254),
    "body" TEXT,
    "received_at" TIMESTAMPTZ(3) NOT NULL,
    "status" "MessageStatus" NOT NULL DEFAULT 'RECEIVED',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attachments" (
    "id" UUID NOT NULL,
    "message_id" UUID NOT NULL,
    "kind" "AttachmentKind" NOT NULL,
    "storage_path" VARCHAR(512) NOT NULL,
    "content_type" VARCHAR(100) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "extracted_text" TEXT,
    "extraction_status" "ExtractionStatus" NOT NULL DEFAULT 'PENDING',
    "extraction_error" VARCHAR(1000),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "attachments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_runs" (
    "id" UUID NOT NULL,
    "message_id" UUID NOT NULL,
    "status" "AgentRunStatus" NOT NULL DEFAULT 'RUNNING',
    "model" VARCHAR(100) NOT NULL,
    "trace" JSONB NOT NULL DEFAULT '[]',
    "input_tokens" INTEGER,
    "output_tokens" INTEGER,
    "error" VARCHAR(2000),
    "started_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMPTZ(3),

    CONSTRAINT "agent_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "drafts" (
    "id" UUID NOT NULL,
    "message_id" UUID NOT NULL,
    "agent_run_id" UUID,
    "department" "Department" NOT NULL,
    "record_type" "RecordType" NOT NULL,
    "payload" JSONB NOT NULL,
    "summary" VARCHAR(500) NOT NULL,
    "open_questions" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" "DraftStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
    "reviewed_by_id" UUID,
    "reviewed_at" TIMESTAMPTZ(3),
    "review_note" VARCHAR(1000),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "drafts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "department_records" (
    "id" UUID NOT NULL,
    "serial" SERIAL NOT NULL,
    "department" "Department" NOT NULL,
    "record_type" "RecordType" NOT NULL,
    "payload" JSONB NOT NULL,
    "summary" VARCHAR(500) NOT NULL,
    "plot_id" UUID,
    "owner_id" UUID,
    "dealer_id" UUID,
    "source_draft_id" UUID NOT NULL,
    "message_id" UUID NOT NULL,
    "approved_by_id" UUID NOT NULL,
    "approved_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "department_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "jobs" (
    "id" UUID NOT NULL,
    "type" "JobType" NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "JobStatus" NOT NULL DEFAULT 'PENDING',
    "dedupe_key" VARCHAR(255) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "max_attempts" INTEGER NOT NULL DEFAULT 3,
    "run_after" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "locked_at" TIMESTAMPTZ(3),
    "last_error" VARCHAR(2000),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_log" (
    "id" UUID NOT NULL,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actor_type" "ActorType" NOT NULL,
    "actor_id" VARCHAR(64),
    "action" VARCHAR(64) NOT NULL,
    "entity_type" VARCHAR(64) NOT NULL,
    "entity_id" VARCHAR(64) NOT NULL,
    "data" JSONB,

    CONSTRAINT "audit_log_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "plots_code_key" ON "plots"("code");

-- CreateIndex
CREATE INDEX "plots_block_size_marla_status_idx" ON "plots"("block", "size_marla", "status");

-- CreateIndex
CREATE INDEX "plots_owner_id_idx" ON "plots"("owner_id");

-- CreateIndex
CREATE UNIQUE INDEX "plots_block_number_key" ON "plots"("block", "number");

-- CreateIndex
CREATE UNIQUE INDEX "owners_cnic_key" ON "owners"("cnic");

-- CreateIndex
CREATE INDEX "owners_phone_idx" ON "owners"("phone");

-- CreateIndex
CREATE INDEX "owners_full_name_idx" ON "owners"("full_name");

-- CreateIndex
CREATE UNIQUE INDEX "dealers_phone_key" ON "dealers"("phone");

-- CreateIndex
CREATE UNIQUE INDEX "dealers_agency_name_name_key" ON "dealers"("agency_name", "name");

-- CreateIndex
CREATE INDEX "installments_owner_id_idx" ON "installments"("owner_id");

-- CreateIndex
CREATE INDEX "installments_status_due_date_idx" ON "installments"("status", "due_date");

-- CreateIndex
CREATE UNIQUE INDEX "installments_plot_id_sequence_key" ON "installments"("plot_id", "sequence");

-- CreateIndex
CREATE INDEX "payments_plot_id_paid_on_idx" ON "payments"("plot_id", "paid_on");

-- CreateIndex
CREATE UNIQUE INDEX "payments_method_reference_key" ON "payments"("method", "reference");

-- CreateIndex
CREATE UNIQUE INDEX "staff_email_key" ON "staff"("email");

-- CreateIndex
CREATE INDEX "messages_status_received_at_idx" ON "messages"("status", "received_at");

-- CreateIndex
CREATE UNIQUE INDEX "messages_channel_external_id_key" ON "messages"("channel", "external_id");

-- CreateIndex
CREATE UNIQUE INDEX "attachments_message_id_sha256_key" ON "attachments"("message_id", "sha256");

-- CreateIndex
CREATE INDEX "agent_runs_message_id_started_at_idx" ON "agent_runs"("message_id", "started_at");

-- CreateIndex
CREATE INDEX "drafts_status_department_created_at_idx" ON "drafts"("status", "department", "created_at");

-- CreateIndex
CREATE INDEX "drafts_message_id_idx" ON "drafts"("message_id");

-- CreateIndex
CREATE UNIQUE INDEX "department_records_serial_key" ON "department_records"("serial");

-- CreateIndex
CREATE UNIQUE INDEX "department_records_source_draft_id_key" ON "department_records"("source_draft_id");

-- CreateIndex
CREATE INDEX "department_records_department_approved_at_idx" ON "department_records"("department", "approved_at");

-- CreateIndex
CREATE INDEX "department_records_plot_id_idx" ON "department_records"("plot_id");

-- CreateIndex
CREATE UNIQUE INDEX "jobs_dedupe_key_key" ON "jobs"("dedupe_key");

-- CreateIndex
CREATE INDEX "jobs_status_run_after_idx" ON "jobs"("status", "run_after");

-- CreateIndex
CREATE INDEX "audit_log_entity_type_entity_id_occurred_at_idx" ON "audit_log"("entity_type", "entity_id", "occurred_at");

-- CreateIndex
CREATE INDEX "audit_log_occurred_at_idx" ON "audit_log"("occurred_at");

-- AddForeignKey
ALTER TABLE "plots" ADD CONSTRAINT "plots_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "owners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "installments" ADD CONSTRAINT "installments_plot_id_fkey" FOREIGN KEY ("plot_id") REFERENCES "plots"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "installments" ADD CONSTRAINT "installments_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "owners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_plot_id_fkey" FOREIGN KEY ("plot_id") REFERENCES "plots"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "owners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_installment_id_fkey" FOREIGN KEY ("installment_id") REFERENCES "installments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "drafts" ADD CONSTRAINT "drafts_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "messages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "drafts" ADD CONSTRAINT "drafts_agent_run_id_fkey" FOREIGN KEY ("agent_run_id") REFERENCES "agent_runs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "drafts" ADD CONSTRAINT "drafts_reviewed_by_id_fkey" FOREIGN KEY ("reviewed_by_id") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "department_records" ADD CONSTRAINT "department_records_plot_id_fkey" FOREIGN KEY ("plot_id") REFERENCES "plots"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "department_records" ADD CONSTRAINT "department_records_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "owners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "department_records" ADD CONSTRAINT "department_records_dealer_id_fkey" FOREIGN KEY ("dealer_id") REFERENCES "dealers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "department_records" ADD CONSTRAINT "department_records_source_draft_id_fkey" FOREIGN KEY ("source_draft_id") REFERENCES "drafts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "department_records" ADD CONSTRAINT "department_records_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "messages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "department_records" ADD CONSTRAINT "department_records_approved_by_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Added by hand: rules Prisma's schema language cannot express.
-- ---------------------------------------------------------------------------

-- Data integrity
ALTER TABLE "plots"
  ADD CONSTRAINT "plots_code_matches_block_number" CHECK ("code" = "block" || '-' || "number"::text),
  ADD CONSTRAINT "plots_number_positive" CHECK ("number" > 0),
  ADD CONSTRAINT "plots_size_marla_positive" CHECK ("size_marla" > 0),
  ADD CONSTRAINT "plots_list_price_non_negative" CHECK ("list_price_pkr" IS NULL OR "list_price_pkr" >= 0);

ALTER TABLE "owners"
  ADD CONSTRAINT "owners_cnic_13_digits" CHECK ("cnic" IS NULL OR "cnic" ~ '^[0-9]{13}$'),
  ADD CONSTRAINT "owners_phone_e164" CHECK ("phone" IS NULL OR "phone" ~ '^\+[1-9][0-9]{7,14}$');

ALTER TABLE "dealers"
  ADD CONSTRAINT "dealers_phone_e164" CHECK ("phone" IS NULL OR "phone" ~ '^\+[1-9][0-9]{7,14}$');

ALTER TABLE "installments"
  ADD CONSTRAINT "installments_sequence_positive" CHECK ("sequence" > 0),
  ADD CONSTRAINT "installments_amount_positive" CHECK ("amount_pkr" > 0),
  ADD CONSTRAINT "installments_paid_non_negative" CHECK ("paid_pkr" >= 0),
  ADD CONSTRAINT "installments_late_fee_non_negative" CHECK ("late_fee_pkr" >= 0);

ALTER TABLE "payments"
  ADD CONSTRAINT "payments_amount_positive" CHECK ("amount_pkr" > 0);

ALTER TABLE "messages"
  ADD CONSTRAINT "messages_sender_phone_e164" CHECK ("sender_phone" IS NULL OR "sender_phone" ~ '^\+[1-9][0-9]{7,14}$');

ALTER TABLE "attachments"
  ADD CONSTRAINT "attachments_size_positive" CHECK ("size_bytes" > 0),
  ADD CONSTRAINT "attachments_sha256_hex" CHECK ("sha256" ~ '^[0-9a-f]{64}$');

ALTER TABLE "drafts"
  ADD CONSTRAINT "drafts_version_positive" CHECK ("version" > 0),
  ADD CONSTRAINT "drafts_reviewed_fields_together" CHECK (("reviewed_by_id" IS NULL) = ("reviewed_at" IS NULL)),
  ADD CONSTRAINT "drafts_decided_has_reviewer" CHECK ("status" NOT IN ('APPROVED', 'REJECTED') OR "reviewed_by_id" IS NOT NULL);

ALTER TABLE "jobs"
  ADD CONSTRAINT "jobs_attempts_within_limit" CHECK ("attempts" >= 0 AND "attempts" <= "max_attempts"),
  ADD CONSTRAINT "jobs_max_attempts_positive" CHECK ("max_attempts" > 0);

-- The audit log is append-only. This holds for every role, including the schema owner, so a bug
-- or a compromised connection cannot rewrite history.
CREATE FUNCTION "audit_log_reject_change"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_log is append-only: % is not allowed', TG_OP
    USING ERRCODE = 'insufficient_privilege';
END;
$$;

CREATE TRIGGER "audit_log_no_update_or_delete"
  BEFORE UPDATE OR DELETE ON "audit_log"
  FOR EACH ROW EXECUTE FUNCTION "audit_log_reject_change"();

CREATE TRIGGER "audit_log_no_truncate"
  BEFORE TRUNCATE ON "audit_log"
  FOR EACH STATEMENT EXECUTE FUNCTION "audit_log_reject_change"();
