-- Platform remaining (plan sections 4.6-4.8, 6.5, 8, 9, 11, 13.3, 14, 15):
-- usage metering/alerts/abuse, safe impersonation, staff MFA columns,
-- feature flags, announcements, job runs, invoice lines/credit notes/
-- refunds/disputes/webhooks/dunning/receipts/tax rates, and private
-- object-storage keys + honest scan status for support/transfer
-- attachments. ADDITIVE ONLY (enum widenings + nullable columns + new
-- tables). No bank/tax/annual/provider values are seeded: owner inputs
-- stay empty until configured. NOT applied by this change.

ALTER TABLE `subscriptions` MODIFY `source` ENUM('FREE','TRIAL','MANUAL_TRANSFER','ADMIN_GRANT','GATEWAY') NOT NULL DEFAULT 'TRIAL';
ALTER TABLE `invoices` MODIFY `status` ENUM('DRAFT','OPEN','PAID','VOID','UNCOLLECTIBLE') NOT NULL DEFAULT 'OPEN';
ALTER TABLE `payment_records` MODIFY `status` ENUM('PENDING','SUCCEEDED','FAILED','REFUNDED','PARTIALLY_REFUNDED') NOT NULL DEFAULT 'SUCCEEDED';

ALTER TABLE `platform_staff`
  ADD COLUMN `mfa_secret_encrypted` TEXT NULL,
  ADD COLUMN `mfa_pending_secret_encrypted` TEXT NULL,
  ADD COLUMN `mfa_last_used_step` BIGINT NULL,
  ADD COLUMN `mfa_recovery_codes_hash` JSON NULL;

ALTER TABLE `support_ticket_attachments`
  MODIFY `content_base64` LONGTEXT NULL,
  ADD COLUMN `storage_key` VARCHAR(255) NULL,
  ADD COLUMN `scan_status` ENUM('NOT_SCANNED','PENDING','CLEAN','INFECTED','ERROR') NOT NULL DEFAULT 'NOT_SCANNED',
  ADD COLUMN `scan_detail` VARCHAR(255) NULL;

ALTER TABLE `manual_activation_receipts`
  MODIFY `content_base64` LONGTEXT NULL,
  ADD COLUMN `storage_key` VARCHAR(255) NULL,
  ADD COLUMN `scan_status` ENUM('NOT_SCANNED','PENDING','CLEAN','INFECTED','ERROR') NOT NULL DEFAULT 'NOT_SCANNED',
  ADD COLUMN `scan_detail` VARCHAR(255) NULL;

ALTER TABLE `invoices`
  ADD COLUMN `discount_minor` INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN `amount_due_minor` INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN `due_at` DATETIME(3) NULL,
  ADD COLUMN `billing_name` VARCHAR(160) NULL,
  ADD COLUMN `billing_email` VARCHAR(255) NULL,
  ADD COLUMN `billing_country` CHAR(2) NULL,
  ADD COLUMN `tax_id` VARCHAR(80) NULL,
  ADD COLUMN `provider_ref` VARCHAR(160) NULL,
  ADD COLUMN `voided_at` DATETIME(3) NULL,
  ADD COLUMN `void_reason` TEXT NULL,
  ADD COLUMN `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  ADD INDEX `invoices_status_due_at_idx`(`status`, `due_at`);
-- Backfill amount due for pre-existing rows from their own totals.
UPDATE `invoices` SET `amount_due_minor` = GREATEST(`total_minor` - `amount_paid_minor`, 0);

ALTER TABLE `payment_records`
  ADD COLUMN `provider` VARCHAR(60) NULL,
  ADD COLUMN `provider_ref` VARCHAR(160) NULL,
  ADD COLUMN `fee_minor` INTEGER NULL,
  ADD COLUMN `failure_code` VARCHAR(80) NULL,
  ADD COLUMN `failure_message` TEXT NULL,
  ADD COLUMN `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  ADD UNIQUE INDEX `payment_records_provider_provider_ref_key`(`provider`, `provider_ref`);

CREATE TABLE `usage_events` (
  `id` CHAR(36) NOT NULL, `org_id` CHAR(36) NOT NULL,
  `metric_key` VARCHAR(60) NOT NULL, `quantity` BIGINT NOT NULL,
  `unit` VARCHAR(20) NOT NULL DEFAULT 'count',
  `source_type` VARCHAR(40) NOT NULL DEFAULT 'API',
  `source_id` VARCHAR(120) NULL, `actor_user_id` CHAR(36) NULL,
  `metadata` JSON NULL, `idempotency_key` VARCHAR(160) NULL,
  `occurred_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `usage_events_idempotency_key_key`(`idempotency_key`),
  INDEX `usage_events_org_id_metric_key_occurred_at_idx`(`org_id`, `metric_key`, `occurred_at`),
  INDEX `usage_events_metric_key_occurred_at_idx`(`metric_key`, `occurred_at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `usage_daily` (
  `id` CHAR(36) NOT NULL, `org_id` CHAR(36) NOT NULL, `date` DATE NOT NULL,
  `metric_key` VARCHAR(60) NOT NULL, `quantity` BIGINT NOT NULL DEFAULT 0,
  `peak_value` BIGINT NULL, `event_count` INTEGER NOT NULL DEFAULT 0,
  `updated_at` DATETIME(3) NOT NULL,
  UNIQUE INDEX `usage_daily_org_id_date_metric_key_key`(`org_id`, `date`, `metric_key`),
  INDEX `usage_daily_date_metric_key_idx`(`date`, `metric_key`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `usage_alerts` (
  `id` CHAR(36) NOT NULL, `org_id` CHAR(36) NOT NULL,
  `metric_key` VARCHAR(60) NOT NULL, `threshold_percent` INTEGER NOT NULL,
  `period_key` VARCHAR(20) NOT NULL, `used_value` BIGINT NOT NULL,
  `limit_value` BIGINT NOT NULL, `notified_owner_at` DATETIME(3) NULL,
  `notified_staff_at` DATETIME(3) NULL, `resolved_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `usage_alerts_org_id_metric_key_threshold_percent_period_key_key`(`org_id`, `metric_key`, `threshold_percent`, `period_key`),
  INDEX `usage_alerts_org_id_created_at_idx`(`org_id`, `created_at`),
  INDEX `usage_alerts_threshold_percent_created_at_idx`(`threshold_percent`, `created_at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `abuse_signals` (
  `id` CHAR(36) NOT NULL, `org_id` CHAR(36) NOT NULL,
  `type` VARCHAR(60) NOT NULL, `severity` VARCHAR(20) NOT NULL DEFAULT 'MEDIUM',
  `period_key` VARCHAR(20) NOT NULL, `details` JSON NULL,
  `status` ENUM('OPEN','REVIEWED','DISMISSED','ACTIONED') NOT NULL DEFAULT 'OPEN',
  `reviewed_by_id` CHAR(36) NULL, `reviewed_at` DATETIME(3) NULL,
  `review_note` TEXT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `abuse_signals_org_id_type_period_key_key`(`org_id`, `type`, `period_key`),
  INDEX `abuse_signals_status_created_at_idx`(`status`, `created_at`),
  INDEX `abuse_signals_org_id_created_at_idx`(`org_id`, `created_at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `impersonation_sessions` (
  `id` CHAR(36) NOT NULL, `org_id` CHAR(36) NOT NULL,
  `target_user_id` CHAR(36) NOT NULL, `staff_id` CHAR(36) NOT NULL,
  `staff_user_id` CHAR(36) NOT NULL, `ticket_id` CHAR(36) NULL,
  `reason` TEXT NOT NULL,
  `mode` ENUM('READ_ONLY','WRITE') NOT NULL DEFAULT 'READ_ONLY',
  `status` ENUM('PENDING_APPROVAL','APPROVED','ACTIVE','ENDED','REVOKED','REJECTED','EXPIRED') NOT NULL DEFAULT 'PENDING_APPROVAL',
  `duration_minutes` INTEGER NOT NULL DEFAULT 30,
  `approved_by_id` CHAR(36) NULL, `approval_kind` VARCHAR(20) NULL,
  `approved_at` DATETIME(3) NULL, `approval_expires_at` DATETIME(3) NULL,
  `started_at` DATETIME(3) NULL, `expires_at` DATETIME(3) NULL,
  `ended_at` DATETIME(3) NULL, `end_reason` TEXT NULL,
  `ip_address` VARCHAR(64) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  INDEX `impersonation_sessions_status_created_at_idx`(`status`, `created_at`),
  INDEX `impersonation_sessions_org_id_created_at_idx`(`org_id`, `created_at`),
  INDEX `impersonation_sessions_staff_user_id_status_idx`(`staff_user_id`, `status`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `feature_flags` (
  `id` CHAR(36) NOT NULL, `key` VARCHAR(80) NOT NULL,
  `description_ar` TEXT NULL, `description_en` TEXT NULL,
  `enabled` BOOLEAN NOT NULL DEFAULT false,
  `rollout_percent` INTEGER NOT NULL DEFAULT 0,
  `target_plan_codes` JSON NULL, `target_org_ids` JSON NULL,
  `updated_by_id` CHAR(36) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  UNIQUE INDEX `feature_flags_key_key`(`key`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `announcements` (
  `id` CHAR(36) NOT NULL, `title_ar` VARCHAR(200) NOT NULL,
  `title_en` VARCHAR(200) NOT NULL, `body_ar` TEXT NOT NULL,
  `body_en` TEXT NOT NULL, `severity` VARCHAR(20) NOT NULL DEFAULT 'INFO',
  `audience` VARCHAR(20) NOT NULL DEFAULT 'ALL', `target_ids` JSON NULL,
  `starts_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `ends_at` DATETIME(3) NULL, `is_active` BOOLEAN NOT NULL DEFAULT true,
  `created_by_id` CHAR(36) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  INDEX `announcements_is_active_starts_at_ends_at_idx`(`is_active`, `starts_at`, `ends_at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `platform_job_runs` (
  `id` CHAR(36) NOT NULL, `kind` VARCHAR(60) NOT NULL,
  `status` VARCHAR(20) NOT NULL DEFAULT 'REQUESTED',
  `org_id` CHAR(36) NULL, `requested_by_id` CHAR(36) NULL,
  `detail` JSON NULL, `error` TEXT NULL,
  `started_at` DATETIME(3) NULL, `finished_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX `platform_job_runs_kind_created_at_idx`(`kind`, `created_at`),
  INDEX `platform_job_runs_status_created_at_idx`(`status`, `created_at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `invoice_lines` (
  `id` CHAR(36) NOT NULL, `invoice_id` CHAR(36) NOT NULL,
  `description_ar` TEXT NOT NULL, `description_en` TEXT NOT NULL,
  `quantity` INTEGER NOT NULL DEFAULT 1,
  `unit_amount_minor` INTEGER NOT NULL, `amount_minor` INTEGER NOT NULL,
  `tax_rate_bp` INTEGER NOT NULL DEFAULT 0,
  `period_start` DATETIME(3) NULL, `period_end` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX `invoice_lines_invoice_id_idx`(`invoice_id`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `credit_notes` (
  `id` CHAR(36) NOT NULL, `number` INTEGER NOT NULL AUTO_INCREMENT,
  `org_id` CHAR(36) NOT NULL, `invoice_id` CHAR(36) NULL,
  `applied_to_invoice_id` CHAR(36) NULL, `amount_minor` INTEGER NOT NULL,
  `currency` CHAR(3) NOT NULL DEFAULT 'USD', `reason` TEXT NOT NULL,
  `status` ENUM('ISSUED','APPLIED','VOID') NOT NULL DEFAULT 'ISSUED',
  `issued_by_id` CHAR(36) NOT NULL, `applied_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `credit_notes_number_key`(`number`),
  INDEX `credit_notes_org_id_status_created_at_idx`(`org_id`, `status`, `created_at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `payment_refunds` (
  `id` CHAR(36) NOT NULL, `org_id` CHAR(36) NOT NULL,
  `payment_id` CHAR(36) NOT NULL, `invoice_id` CHAR(36) NULL,
  `amount_minor` INTEGER NOT NULL, `currency` CHAR(3) NOT NULL DEFAULT 'USD',
  `reason` TEXT NOT NULL,
  `status` ENUM('PENDING','SUCCEEDED','FAILED') NOT NULL DEFAULT 'PENDING',
  `provider` VARCHAR(60) NULL, `provider_ref` VARCHAR(160) NULL,
  `requested_by_id` CHAR(36) NOT NULL, `approved_by_id` CHAR(36) NULL,
  `failure_message` TEXT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  UNIQUE INDEX `payment_refunds_provider_provider_ref_key`(`provider`, `provider_ref`),
  INDEX `payment_refunds_org_id_created_at_idx`(`org_id`, `created_at`),
  INDEX `payment_refunds_payment_id_idx`(`payment_id`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `payment_disputes` (
  `id` CHAR(36) NOT NULL, `org_id` CHAR(36) NOT NULL,
  `payment_id` CHAR(36) NULL, `provider` VARCHAR(60) NOT NULL,
  `provider_ref` VARCHAR(160) NOT NULL, `amount_minor` INTEGER NOT NULL,
  `currency` CHAR(3) NOT NULL DEFAULT 'USD', `reason` VARCHAR(160) NULL,
  `status` ENUM('OPEN','UNDER_REVIEW','WON','LOST','CLOSED') NOT NULL DEFAULT 'OPEN',
  `evidence_due_at` DATETIME(3) NULL, `resolved_at` DATETIME(3) NULL,
  `details` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  UNIQUE INDEX `payment_disputes_provider_provider_ref_key`(`provider`, `provider_ref`),
  INDEX `payment_disputes_status_evidence_due_at_idx`(`status`, `evidence_due_at`),
  INDEX `payment_disputes_org_id_created_at_idx`(`org_id`, `created_at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `billing_webhook_events` (
  `id` CHAR(36) NOT NULL, `provider` VARCHAR(60) NOT NULL,
  `event_id` VARCHAR(160) NOT NULL, `type` VARCHAR(120) NOT NULL,
  `payload` JSON NOT NULL, `signature_valid` BOOLEAN NOT NULL DEFAULT false,
  `processed_at` DATETIME(3) NULL, `processing_error` TEXT NULL,
  `received_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `billing_webhook_events_provider_event_id_key`(`provider`, `event_id`),
  INDEX `billing_webhook_events_type_received_at_idx`(`type`, `received_at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `dunning_attempts` (
  `id` CHAR(36) NOT NULL, `subscription_id` CHAR(36) NOT NULL,
  `invoice_id` CHAR(36) NULL, `attempt_number` INTEGER NOT NULL,
  `channel` VARCHAR(20) NOT NULL DEFAULT 'EMAIL',
  `scheduled_at` DATETIME(3) NOT NULL, `executed_at` DATETIME(3) NULL,
  `result` VARCHAR(40) NULL, `next_attempt_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `dunning_attempts_subscription_id_attempt_number_scheduled_at_key`(`subscription_id`, `attempt_number`, `scheduled_at`),
  INDEX `dunning_attempts_scheduled_at_executed_at_idx`(`scheduled_at`, `executed_at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `payment_receipts` (
  `id` CHAR(36) NOT NULL, `number` INTEGER NOT NULL AUTO_INCREMENT,
  `org_id` CHAR(36) NOT NULL, `payment_id` CHAR(36) NOT NULL,
  `invoice_id` CHAR(36) NULL, `amount_minor` INTEGER NOT NULL,
  `currency` CHAR(3) NOT NULL DEFAULT 'USD',
  `issued_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `payment_receipts_number_key`(`number`),
  UNIQUE INDEX `payment_receipts_payment_id_key`(`payment_id`),
  INDEX `payment_receipts_org_id_issued_at_idx`(`org_id`, `issued_at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `tax_rates` (
  `id` CHAR(36) NOT NULL, `country_code` CHAR(2) NOT NULL,
  `region` VARCHAR(60) NULL, `name_ar` VARCHAR(120) NOT NULL,
  `name_en` VARCHAR(120) NOT NULL, `rate_bp` INTEGER NOT NULL,
  `inclusive` BOOLEAN NOT NULL DEFAULT false,
  `is_active` BOOLEAN NOT NULL DEFAULT true,
  `effective_from` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_by_id` CHAR(36) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  INDEX `tax_rates_country_code_is_active_effective_from_idx`(`country_code`, `is_active`, `effective_from`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `usage_events` ADD CONSTRAINT `usage_events_org_id_fkey` FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `usage_daily` ADD CONSTRAINT `usage_daily_org_id_fkey` FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `usage_alerts` ADD CONSTRAINT `usage_alerts_org_id_fkey` FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `abuse_signals` ADD CONSTRAINT `abuse_signals_org_id_fkey` FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `impersonation_sessions` ADD CONSTRAINT `impersonation_sessions_org_id_fkey` FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `impersonation_sessions` ADD CONSTRAINT `impersonation_sessions_staff_id_fkey` FOREIGN KEY (`staff_id`) REFERENCES `platform_staff`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `invoice_lines` ADD CONSTRAINT `invoice_lines_invoice_id_fkey` FOREIGN KEY (`invoice_id`) REFERENCES `invoices`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `credit_notes` ADD CONSTRAINT `credit_notes_org_id_fkey` FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `credit_notes` ADD CONSTRAINT `credit_notes_invoice_id_fkey` FOREIGN KEY (`invoice_id`) REFERENCES `invoices`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `payment_refunds` ADD CONSTRAINT `payment_refunds_org_id_fkey` FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `payment_refunds` ADD CONSTRAINT `payment_refunds_payment_id_fkey` FOREIGN KEY (`payment_id`) REFERENCES `payment_records`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `payment_disputes` ADD CONSTRAINT `payment_disputes_org_id_fkey` FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `payment_disputes` ADD CONSTRAINT `payment_disputes_payment_id_fkey` FOREIGN KEY (`payment_id`) REFERENCES `payment_records`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `dunning_attempts` ADD CONSTRAINT `dunning_attempts_subscription_id_fkey` FOREIGN KEY (`subscription_id`) REFERENCES `subscriptions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `dunning_attempts` ADD CONSTRAINT `dunning_attempts_invoice_id_fkey` FOREIGN KEY (`invoice_id`) REFERENCES `invoices`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `payment_receipts` ADD CONSTRAINT `payment_receipts_org_id_fkey` FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `payment_receipts` ADD CONSTRAINT `payment_receipts_payment_id_fkey` FOREIGN KEY (`payment_id`) REFERENCES `payment_records`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `payment_receipts` ADD CONSTRAINT `payment_receipts_invoice_id_fkey` FOREIGN KEY (`invoice_id`) REFERENCES `invoices`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
