-- Platform billing Phase 2 (plan section 4-10): plans, historical
-- prices, entitlements, subscriptions + events, per-account limit
-- overrides, limit-raise requests, manual bank-transfer activation
-- (requests, private receipts, correspondence), invoices, payment
-- records and owner-configured platform settings.
-- ADDITIVE ONLY: no existing table is dropped or narrowed; existing
-- organizations keep their StorageQuota untouched (grandfathered)
-- until a subscription is explicitly assigned. Approved owner pricing
-- (2026-12-21, USD): Free 2GB; Starter 100GB $3/user/mo min 3;
-- Team 500GB $6/user/mo min 3; Business 2TB $12/user/mo min 3;
-- extra storage $0.06/GB/mo; trial 14d no card; grace 7d then
-- read-only; retention 90d; guests seat-free. Bank/tax/annual
-- discount were NOT provided: settings are seeded EMPTY.

ALTER TABLE `notifications` MODIFY `type` ENUM(
  'SHARE','COMMENT','MENTION','INVITATION','FILE_UPLOADED','FILE_UPDATED',
  'FILE_DELETED','FILE_RESTORED','VERSION_CREATED','VERSION_RESTORED',
  'ACCESS_REQUEST','SYSTEM','BILLING'
) NOT NULL;

CREATE TABLE `plans` (
  `id` CHAR(36) NOT NULL,
  `code` VARCHAR(60) NOT NULL,
  `name_ar` VARCHAR(120) NOT NULL,
  `name_en` VARCHAR(120) NOT NULL,
  `description_ar` TEXT NULL,
  `description_en` TEXT NULL,
  `status` ENUM('DRAFT','ACTIVE','ARCHIVED') NOT NULL DEFAULT 'ACTIVE',
  `visibility` ENUM('PUBLIC','PRIVATE') NOT NULL DEFAULT 'PUBLIC',
  `sort_order` INTEGER NOT NULL DEFAULT 0,
  `trial_days` INTEGER NOT NULL DEFAULT 14,
  `min_seats` INTEGER NOT NULL DEFAULT 1,
  `is_default_free` BOOLEAN NOT NULL DEFAULT false,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  UNIQUE INDEX `plans_code_key`(`code`),
  INDEX `plans_status_visibility_sort_order_idx`(`status`, `visibility`, `sort_order`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `plan_prices` (
  `id` CHAR(36) NOT NULL,
  `plan_id` CHAR(36) NOT NULL,
  `currency` CHAR(3) NOT NULL DEFAULT 'USD',
  `interval` ENUM('MONTH','YEAR') NOT NULL DEFAULT 'MONTH',
  `amount_minor` INTEGER NOT NULL,
  `tax_behavior` ENUM('INCLUSIVE','EXCLUSIVE','UNCONFIGURED') NOT NULL DEFAULT 'UNCONFIGURED',
  `effective_from` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `effective_to` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX `plan_prices_plan_id_interval_effective_from_idx`(`plan_id`, `interval`, `effective_from`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `plan_entitlements` (
  `id` CHAR(36) NOT NULL,
  `plan_id` CHAR(36) NOT NULL,
  `key` VARCHAR(80) NOT NULL,
  `value_numeric` BIGINT NULL,
  `value_bool` BOOLEAN NULL,
  `value_text` VARCHAR(255) NULL,
  UNIQUE INDEX `plan_entitlements_plan_id_key_key`(`plan_id`, `key`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `subscriptions` (
  `id` CHAR(36) NOT NULL,
  `org_id` CHAR(36) NOT NULL,
  `live_org_key` CHAR(36) NULL,
  `plan_id` CHAR(36) NOT NULL,
  `price_id` CHAR(36) NULL,
  `status` ENUM('TRIALING','ACTIVE','PAST_DUE','GRACE','READ_ONLY','CANCELLED') NOT NULL DEFAULT 'TRIALING',
  `interval` ENUM('MONTH','YEAR') NOT NULL DEFAULT 'MONTH',
  `currency` CHAR(3) NOT NULL DEFAULT 'USD',
  `amount_minor` INTEGER NOT NULL DEFAULT 0,
  `seats` INTEGER NOT NULL DEFAULT 1,
  `extra_storage_gb` INTEGER NOT NULL DEFAULT 0,
  `source` ENUM('FREE','TRIAL','MANUAL_TRANSFER','ADMIN_GRANT') NOT NULL DEFAULT 'TRIAL',
  `trial_starts_at` DATETIME(3) NULL,
  `trial_ends_at` DATETIME(3) NULL,
  `current_period_start` DATETIME(3) NULL,
  `current_period_end` DATETIME(3) NULL,
  `grace_ends_at` DATETIME(3) NULL,
  `read_only_at` DATETIME(3) NULL,
  `retention_ends_at` DATETIME(3) NULL,
  `cancel_at_period_end` BOOLEAN NOT NULL DEFAULT false,
  `cancelled_at` DATETIME(3) NULL,
  `scheduled_plan_id` CHAR(36) NULL,
  `scheduled_price_id` CHAR(36) NULL,
  `scheduled_seats` INTEGER NULL,
  `scheduled_extra_storage_gb` INTEGER NULL,
  `grandfathered_quota_bytes` BIGINT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  UNIQUE INDEX `subscriptions_live_org_key_key`(`live_org_key`),
  INDEX `subscriptions_org_id_status_idx`(`org_id`, `status`),
  INDEX `subscriptions_status_current_period_end_idx`(`status`, `current_period_end`),
  INDEX `subscriptions_status_trial_ends_at_idx`(`status`, `trial_ends_at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `subscription_events` (
  `id` CHAR(36) NOT NULL,
  `subscription_id` CHAR(36) NOT NULL,
  `from_status` ENUM('TRIALING','ACTIVE','PAST_DUE','GRACE','READ_ONLY','CANCELLED') NULL,
  `to_status` ENUM('TRIALING','ACTIVE','PAST_DUE','GRACE','READ_ONLY','CANCELLED') NOT NULL,
  `reason` TEXT NULL,
  `actor_type` VARCHAR(20) NOT NULL DEFAULT 'SYSTEM',
  `actor_id` CHAR(36) NULL,
  `metadata` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX `subscription_events_subscription_id_created_at_idx`(`subscription_id`, `created_at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `limit_overrides` (
  `id` CHAR(36) NOT NULL,
  `org_id` CHAR(36) NOT NULL,
  `key` VARCHAR(80) NOT NULL,
  `active_key` VARCHAR(140) NULL,
  `value_numeric` BIGINT NULL,
  `value_bool` BOOLEAN NULL,
  `reason` TEXT NOT NULL,
  `granted_by_id` CHAR(36) NOT NULL,
  `starts_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `expires_at` DATETIME(3) NULL,
  `revoked_at` DATETIME(3) NULL,
  `revoked_by_id` CHAR(36) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `limit_overrides_active_key_key`(`active_key`),
  INDEX `limit_overrides_org_id_key_revoked_at_idx`(`org_id`, `key`, `revoked_at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `limit_raise_requests` (
  `id` CHAR(36) NOT NULL,
  `org_id` CHAR(36) NOT NULL,
  `requested_by_id` CHAR(36) NOT NULL,
  `key` VARCHAR(80) NOT NULL,
  `current_value` BIGINT NULL,
  `requested_value` BIGINT NOT NULL,
  `reason` TEXT NOT NULL,
  `duration_days` INTEGER NULL,
  `status` ENUM('PENDING','APPROVED','REJECTED') NOT NULL DEFAULT 'PENDING',
  `reviewer_id` CHAR(36) NULL,
  `reviewed_at` DATETIME(3) NULL,
  `review_note` TEXT NULL,
  `override_id` CHAR(36) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  INDEX `limit_raise_requests_status_created_at_idx`(`status`, `created_at`),
  INDEX `limit_raise_requests_org_id_created_at_idx`(`org_id`, `created_at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `manual_activation_requests` (
  `id` CHAR(36) NOT NULL,
  `number` INTEGER NOT NULL AUTO_INCREMENT,
  `org_id` CHAR(36) NOT NULL,
  `requested_by_id` CHAR(36) NOT NULL,
  `plan_id` CHAR(36) NOT NULL,
  `price_id` CHAR(36) NOT NULL,
  `kind` ENUM('NEW','RENEWAL','UPGRADE') NOT NULL DEFAULT 'NEW',
  `interval` ENUM('MONTH','YEAR') NOT NULL DEFAULT 'MONTH',
  `seats` INTEGER NOT NULL,
  `extra_storage_gb` INTEGER NOT NULL DEFAULT 0,
  `amount_minor` INTEGER NOT NULL,
  `currency` CHAR(3) NOT NULL DEFAULT 'USD',
  `transfer_date` DATETIME(3) NULL,
  `sender_name` VARCHAR(160) NULL,
  `sender_bank` VARCHAR(160) NULL,
  `transfer_reference` VARCHAR(120) NULL,
  `status` ENUM('PENDING','NEEDS_INFO','APPROVED','REJECTED','EXPIRED','CANCELLED') NOT NULL DEFAULT 'PENDING',
  `reviewer_id` CHAR(36) NULL,
  `reviewed_at` DATETIME(3) NULL,
  `review_note` TEXT NULL,
  `approved_subscription_id` CHAR(36) NULL,
  `approved_invoice_id` CHAR(36) NULL,
  `expires_at` DATETIME(3) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  UNIQUE INDEX `manual_activation_requests_number_key`(`number`),
  INDEX `manual_activation_requests_status_created_at_idx`(`status`, `created_at`),
  INDEX `manual_activation_requests_org_id_created_at_idx`(`org_id`, `created_at`),
  INDEX `manual_activation_requests_transfer_reference_idx`(`transfer_reference`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `manual_activation_receipts` (
  `id` CHAR(36) NOT NULL,
  `request_id` CHAR(36) NOT NULL,
  `uploader_id` CHAR(36) NOT NULL,
  `file_name` VARCHAR(255) NOT NULL,
  `mime_type` VARCHAR(120) NOT NULL,
  `size_bytes` INTEGER NOT NULL,
  `sha256` CHAR(64) NOT NULL,
  `content_base64` LONGTEXT NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX `manual_activation_receipts_request_id_created_at_idx`(`request_id`, `created_at`),
  INDEX `manual_activation_receipts_sha256_idx`(`sha256`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `manual_activation_messages` (
  `id` CHAR(36) NOT NULL,
  `request_id` CHAR(36) NOT NULL,
  `author_type` ENUM('CUSTOMER','STAFF') NOT NULL,
  `author_id` CHAR(36) NOT NULL,
  `body` TEXT NOT NULL,
  `internal` BOOLEAN NOT NULL DEFAULT false,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX `manual_activation_messages_request_id_created_at_idx`(`request_id`, `created_at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `invoices` (
  `id` CHAR(36) NOT NULL,
  `number` INTEGER NOT NULL AUTO_INCREMENT,
  `org_id` CHAR(36) NOT NULL,
  `subscription_id` CHAR(36) NULL,
  `activation_request_id` CHAR(36) NULL,
  `status` ENUM('OPEN','PAID','VOID') NOT NULL DEFAULT 'OPEN',
  `currency` CHAR(3) NOT NULL DEFAULT 'USD',
  `subtotal_minor` INTEGER NOT NULL,
  `tax_minor` INTEGER NOT NULL DEFAULT 0,
  `total_minor` INTEGER NOT NULL,
  `amount_paid_minor` INTEGER NOT NULL DEFAULT 0,
  `description_ar` TEXT NULL,
  `description_en` TEXT NULL,
  `period_start` DATETIME(3) NULL,
  `period_end` DATETIME(3) NULL,
  `issued_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `paid_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `invoices_number_key`(`number`),
  INDEX `invoices_org_id_created_at_idx`(`org_id`, `created_at`),
  INDEX `invoices_status_created_at_idx`(`status`, `created_at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `payment_records` (
  `id` CHAR(36) NOT NULL,
  `org_id` CHAR(36) NOT NULL,
  `invoice_id` CHAR(36) NULL,
  `subscription_id` CHAR(36) NULL,
  `activation_request_id` CHAR(36) NULL,
  `method` VARCHAR(40) NOT NULL DEFAULT 'BANK_TRANSFER',
  `amount_minor` INTEGER NOT NULL,
  `currency` CHAR(3) NOT NULL DEFAULT 'USD',
  `status` ENUM('SUCCEEDED','FAILED','REFUNDED') NOT NULL DEFAULT 'SUCCEEDED',
  `transfer_reference` VARCHAR(120) NULL,
  `receipt_sha256` CHAR(64) NULL,
  `recorded_by_id` CHAR(36) NULL,
  `received_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `payment_records_transfer_reference_key`(`transfer_reference`),
  UNIQUE INDEX `payment_records_receipt_sha256_key`(`receipt_sha256`),
  INDEX `payment_records_org_id_created_at_idx`(`org_id`, `created_at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `platform_settings` (
  `id` CHAR(36) NOT NULL,
  `key` VARCHAR(80) NOT NULL,
  `value` JSON NULL,
  `updated_by_id` CHAR(36) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  UNIQUE INDEX `platform_settings_key_key`(`key`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `plan_prices` ADD CONSTRAINT `plan_prices_plan_id_fkey` FOREIGN KEY (`plan_id`) REFERENCES `plans`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `plan_entitlements` ADD CONSTRAINT `plan_entitlements_plan_id_fkey` FOREIGN KEY (`plan_id`) REFERENCES `plans`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `subscriptions` ADD CONSTRAINT `subscriptions_org_id_fkey` FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `subscriptions` ADD CONSTRAINT `subscriptions_plan_id_fkey` FOREIGN KEY (`plan_id`) REFERENCES `plans`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `subscriptions` ADD CONSTRAINT `subscriptions_price_id_fkey` FOREIGN KEY (`price_id`) REFERENCES `plan_prices`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `subscription_events` ADD CONSTRAINT `subscription_events_subscription_id_fkey` FOREIGN KEY (`subscription_id`) REFERENCES `subscriptions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `limit_overrides` ADD CONSTRAINT `limit_overrides_org_id_fkey` FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `limit_raise_requests` ADD CONSTRAINT `limit_raise_requests_org_id_fkey` FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `manual_activation_requests` ADD CONSTRAINT `manual_activation_requests_org_id_fkey` FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `manual_activation_requests` ADD CONSTRAINT `manual_activation_requests_plan_id_fkey` FOREIGN KEY (`plan_id`) REFERENCES `plans`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `manual_activation_requests` ADD CONSTRAINT `manual_activation_requests_price_id_fkey` FOREIGN KEY (`price_id`) REFERENCES `plan_prices`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `manual_activation_receipts` ADD CONSTRAINT `manual_activation_receipts_request_id_fkey` FOREIGN KEY (`request_id`) REFERENCES `manual_activation_requests`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `manual_activation_messages` ADD CONSTRAINT `manual_activation_messages_request_id_fkey` FOREIGN KEY (`request_id`) REFERENCES `manual_activation_requests`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `invoices` ADD CONSTRAINT `invoices_org_id_fkey` FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `invoices` ADD CONSTRAINT `invoices_subscription_id_fkey` FOREIGN KEY (`subscription_id`) REFERENCES `subscriptions`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `invoices` ADD CONSTRAINT `invoices_activation_request_id_fkey` FOREIGN KEY (`activation_request_id`) REFERENCES `manual_activation_requests`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `payment_records` ADD CONSTRAINT `payment_records_org_id_fkey` FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `payment_records` ADD CONSTRAINT `payment_records_invoice_id_fkey` FOREIGN KEY (`invoice_id`) REFERENCES `invoices`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `payment_records` ADD CONSTRAINT `payment_records_subscription_id_fkey` FOREIGN KEY (`subscription_id`) REFERENCES `subscriptions`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `payment_records` ADD CONSTRAINT `payment_records_activation_request_id_fkey` FOREIGN KEY (`activation_request_id`) REFERENCES `manual_activation_requests`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- Approved plans (idempotent: fixed ids + INSERT IGNORE).
INSERT IGNORE INTO `plans` (`id`,`code`,`name_ar`,`name_en`,`description_ar`,`description_en`,`status`,`visibility`,`sort_order`,`trial_days`,`min_seats`,`is_default_free`,`created_at`,`updated_at`) VALUES
('00000000-0000-4000-8000-0000000000b1','free','المجانية','Free','للبدء الفردي والفرق الصغيرة','For individuals and small teams getting started','ACTIVE','PUBLIC',1,0,1,true,NOW(3),NOW(3)),
('00000000-0000-4000-8000-0000000000b2','starter','الأساسية','Starter','للفريق الذي ينمو','For a growing team','ACTIVE','PUBLIC',2,14,3,false,NOW(3),NOW(3)),
('00000000-0000-4000-8000-0000000000b3','team','الفريق','Team','مساحة أوسع لعمل الفريق اليومي','More room for everyday team work','ACTIVE','PUBLIC',3,14,3,false,NOW(3),NOW(3)),
('00000000-0000-4000-8000-0000000000b4','business','الأعمال','Business','للمؤسسات ذات الملفات الكبيرة','For organizations with large file libraries','ACTIVE','PUBLIC',4,14,3,false,NOW(3),NOW(3));

INSERT IGNORE INTO `plan_prices` (`id`,`plan_id`,`currency`,`interval`,`amount_minor`,`tax_behavior`,`effective_from`,`created_at`) VALUES
('00000000-0000-4000-8000-0000000000c1','00000000-0000-4000-8000-0000000000b1','USD','MONTH',0,'UNCONFIGURED',NOW(3),NOW(3)),
('00000000-0000-4000-8000-0000000000c2','00000000-0000-4000-8000-0000000000b2','USD','MONTH',300,'UNCONFIGURED',NOW(3),NOW(3)),
('00000000-0000-4000-8000-0000000000c3','00000000-0000-4000-8000-0000000000b3','USD','MONTH',600,'UNCONFIGURED',NOW(3),NOW(3)),
('00000000-0000-4000-8000-0000000000c4','00000000-0000-4000-8000-0000000000b4','USD','MONTH',1200,'UNCONFIGURED',NOW(3),NOW(3));

-- storage_bytes uses GiB, matching the existing 10GiB StorageQuota.
INSERT IGNORE INTO `plan_entitlements` (`id`,`plan_id`,`key`,`value_numeric`,`value_bool`) VALUES
('00000000-0000-4000-8000-0000000000d1','00000000-0000-4000-8000-0000000000b1','storage_bytes',2147483648,NULL),
('00000000-0000-4000-8000-0000000000d2','00000000-0000-4000-8000-0000000000b1','seats',3,NULL),
('00000000-0000-4000-8000-0000000000d3','00000000-0000-4000-8000-0000000000b2','storage_bytes',107374182400,NULL),
('00000000-0000-4000-8000-0000000000d4','00000000-0000-4000-8000-0000000000b3','storage_bytes',536870912000,NULL),
('00000000-0000-4000-8000-0000000000d5','00000000-0000-4000-8000-0000000000b4','storage_bytes',2199023255552,NULL),
('00000000-0000-4000-8000-0000000000d6','00000000-0000-4000-8000-0000000000b2','extra_storage_gb_price_minor',6,NULL),
('00000000-0000-4000-8000-0000000000d7','00000000-0000-4000-8000-0000000000b3','extra_storage_gb_price_minor',6,NULL),
('00000000-0000-4000-8000-0000000000d8','00000000-0000-4000-8000-0000000000b4','extra_storage_gb_price_minor',6,NULL),
('00000000-0000-4000-8000-0000000000d9','00000000-0000-4000-8000-0000000000b1','guests_seat_free',NULL,true),
('00000000-0000-4000-8000-0000000000da','00000000-0000-4000-8000-0000000000b2','guests_seat_free',NULL,true),
('00000000-0000-4000-8000-0000000000db','00000000-0000-4000-8000-0000000000b3','guests_seat_free',NULL,true),
('00000000-0000-4000-8000-0000000000dc','00000000-0000-4000-8000-0000000000b4','guests_seat_free',NULL,true),
('00000000-0000-4000-8000-0000000000dd','00000000-0000-4000-8000-0000000000b2','grace_days',7,NULL),
('00000000-0000-4000-8000-0000000000de','00000000-0000-4000-8000-0000000000b3','grace_days',7,NULL),
('00000000-0000-4000-8000-0000000000df','00000000-0000-4000-8000-0000000000b4','grace_days',7,NULL),
('00000000-0000-4000-8000-0000000000e0','00000000-0000-4000-8000-0000000000b2','retention_days',90,NULL),
('00000000-0000-4000-8000-0000000000e1','00000000-0000-4000-8000-0000000000b3','retention_days',90,NULL),
('00000000-0000-4000-8000-0000000000e2','00000000-0000-4000-8000-0000000000b4','retention_days',90,NULL);

-- Owner configuration starts EMPTY (bank/tax/annual discount not sent).
INSERT IGNORE INTO `platform_settings` (`id`,`key`,`value`,`created_at`,`updated_at`) VALUES
('00000000-0000-4000-8000-0000000000f1','bank_transfer',NULL,NOW(3),NOW(3)),
('00000000-0000-4000-8000-0000000000f2','tax',NULL,NOW(3),NOW(3)),
('00000000-0000-4000-8000-0000000000f3','annual_discount',NULL,NOW(3),NOW(3));
