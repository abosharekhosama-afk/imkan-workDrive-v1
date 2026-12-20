-- Internal e-signature for IMKAN Office (Writer/Show): ordered signers,
-- drawn/typed signature, document hash pinning, audit trail. Not a
-- certified CA / qualified electronic signature.
CREATE TABLE `office_signature_requests` (
  `id` CHAR(36) NOT NULL,
  `org_id` CHAR(36) NOT NULL,
  `file_id` CHAR(36) NOT NULL,
  `document_id` CHAR(36) NOT NULL,
  `requested_by_id` CHAR(36) NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `message` VARCHAR(2000) NULL,
  `placement_label` VARCHAR(255) NULL,
  `status` ENUM('PENDING','COMPLETED','DECLINED','CANCELLED','EXPIRED') NOT NULL DEFAULT 'PENDING',
  `document_hash` CHAR(64) NOT NULL,
  `signed_copy_file_id` CHAR(36) NULL,
  `expires_at` DATETIME(3) NULL,
  `completed_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  INDEX `office_signature_requests_org_id_file_id_status_idx`(`org_id`, `file_id`, `status`),
  INDEX `office_signature_requests_org_id_requested_by_id_created_at_idx`(`org_id`, `requested_by_id`, `created_at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `office_signature_signers` (
  `id` CHAR(36) NOT NULL,
  `request_id` CHAR(36) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `position` INTEGER NOT NULL,
  `status` ENUM('WAITING','PENDING','SIGNED','DECLINED','SKIPPED') NOT NULL DEFAULT 'WAITING',
  `method` ENUM('DRAWN','TYPED') NULL,
  `typed_name` VARCHAR(255) NULL,
  `typed_style` VARCHAR(64) NULL,
  `signature_image` MEDIUMTEXT NULL,
  `block_id` VARCHAR(100) NULL,
  `consent_at` DATETIME(3) NULL,
  `signed_at` DATETIME(3) NULL,
  `declined_at` DATETIME(3) NULL,
  `decline_reason` VARCHAR(1000) NULL,
  `document_hash_before` CHAR(64) NULL,
  `document_hash_after` CHAR(64) NULL,
  `version_id` CHAR(36) NULL,
  `reminded_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  UNIQUE INDEX `office_signature_signers_request_id_position_key`(`request_id`, `position`),
  UNIQUE INDEX `office_signature_signers_request_id_user_id_key`(`request_id`, `user_id`),
  INDEX `office_signature_signers_user_id_status_idx`(`user_id`, `status`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `office_signature_events` (
  `id` CHAR(36) NOT NULL,
  `request_id` CHAR(36) NOT NULL,
  `actor_id` CHAR(36) NULL,
  `action` VARCHAR(64) NOT NULL,
  `metadata` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX `office_signature_events_request_id_created_at_idx`(`request_id`, `created_at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `office_signature_requests` ADD CONSTRAINT `office_signature_requests_org_id_fkey` FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `office_signature_requests` ADD CONSTRAINT `office_signature_requests_file_id_fkey` FOREIGN KEY (`file_id`) REFERENCES `files`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `office_signature_requests` ADD CONSTRAINT `office_signature_requests_signed_copy_file_id_fkey` FOREIGN KEY (`signed_copy_file_id`) REFERENCES `files`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `office_signature_requests` ADD CONSTRAINT `office_signature_requests_document_id_fkey` FOREIGN KEY (`document_id`) REFERENCES `office_documents`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `office_signature_requests` ADD CONSTRAINT `office_signature_requests_requested_by_id_fkey` FOREIGN KEY (`requested_by_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `office_signature_signers` ADD CONSTRAINT `office_signature_signers_request_id_fkey` FOREIGN KEY (`request_id`) REFERENCES `office_signature_requests`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `office_signature_signers` ADD CONSTRAINT `office_signature_signers_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `office_signature_events` ADD CONSTRAINT `office_signature_events_request_id_fkey` FOREIGN KEY (`request_id`) REFERENCES `office_signature_requests`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `office_signature_events` ADD CONSTRAINT `office_signature_events_actor_id_fkey` FOREIGN KEY (`actor_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
