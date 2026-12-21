-- Technical support foundation (platform plan §13): tickets, messages,
-- attachments, canned responses. Additive only.
CREATE TABLE `support_tickets` (
  `id` CHAR(36) NOT NULL,
  `number` INTEGER NOT NULL AUTO_INCREMENT,
  `org_id` CHAR(36) NOT NULL,
  `requester_id` CHAR(36) NOT NULL,
  `assignee_staff_id` CHAR(36) NULL,
  `subject` VARCHAR(200) NOT NULL,
  `category` ENUM('TECHNICAL','ACCOUNT','BILLING','LIMITS','OFFICE','SECURITY','OTHER') NOT NULL DEFAULT 'TECHNICAL',
  `priority` ENUM('LOW','NORMAL','HIGH','URGENT') NOT NULL DEFAULT 'NORMAL',
  `status` ENUM('NEW','IN_PROGRESS','WAITING_CUSTOMER','RESOLVED','CLOSED') NOT NULL DEFAULT 'NEW',
  `escalation` ENUM('NONE','PLATFORM_ADMIN','BILLING') NOT NULL DEFAULT 'NONE',
  `escalation_reason` TEXT NULL,
  `first_response_due_at` DATETIME(3) NOT NULL,
  `resolution_due_at` DATETIME(3) NOT NULL,
  `first_responded_at` DATETIME(3) NULL,
  `resolved_at` DATETIME(3) NULL,
  `closed_at` DATETIME(3) NULL,
  `satisfaction_rating` INTEGER NULL,
  `satisfaction_comment` TEXT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  UNIQUE INDEX `support_tickets_number_key`(`number`),
  INDEX `support_tickets_org_id_requester_id_created_at_idx`(`org_id`,`requester_id`,`created_at`),
  INDEX `support_tickets_status_priority_created_at_idx`(`status`,`priority`,`created_at`),
  INDEX `support_tickets_assignee_staff_id_status_idx`(`assignee_staff_id`,`status`),
  INDEX `support_tickets_escalation_status_idx`(`escalation`,`status`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE TABLE `support_ticket_messages` (
  `id` CHAR(36) NOT NULL,
  `ticket_id` CHAR(36) NOT NULL,
  `author_id` CHAR(36) NULL,
  `authorType` ENUM('CUSTOMER','STAFF','SYSTEM') NOT NULL,
  `internal` BOOLEAN NOT NULL DEFAULT false,
  `body` TEXT NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX `support_ticket_messages_ticket_id_created_at_idx`(`ticket_id`,`created_at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE TABLE `support_ticket_attachments` (
  `id` CHAR(36) NOT NULL,
  `ticket_id` CHAR(36) NOT NULL,
  `message_id` CHAR(36) NULL,
  `uploader_id` CHAR(36) NOT NULL,
  `file_name` VARCHAR(255) NOT NULL,
  `mime_type` VARCHAR(120) NOT NULL,
  `size_bytes` INTEGER NOT NULL,
  `sha256` CHAR(64) NOT NULL,
  `content_base64` LONGTEXT NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX `support_ticket_attachments_ticket_id_created_at_idx`(`ticket_id`,`created_at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE TABLE `support_canned_responses` (
  `id` CHAR(36) NOT NULL,
  `title_ar` VARCHAR(160) NOT NULL,
  `title_en` VARCHAR(160) NOT NULL,
  `body_ar` TEXT NOT NULL,
  `body_en` TEXT NOT NULL,
  `active` BOOLEAN NOT NULL DEFAULT true,
  `author_id` CHAR(36) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  INDEX `support_canned_responses_active_updated_at_idx`(`active`,`updated_at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
ALTER TABLE `support_tickets` ADD CONSTRAINT `support_tickets_org_id_fkey` FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `support_tickets` ADD CONSTRAINT `support_tickets_requester_id_fkey` FOREIGN KEY (`requester_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `support_tickets` ADD CONSTRAINT `support_tickets_assignee_staff_id_fkey` FOREIGN KEY (`assignee_staff_id`) REFERENCES `platform_staff`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `support_ticket_messages` ADD CONSTRAINT `support_ticket_messages_ticket_id_fkey` FOREIGN KEY (`ticket_id`) REFERENCES `support_tickets`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `support_ticket_messages` ADD CONSTRAINT `support_ticket_messages_author_id_fkey` FOREIGN KEY (`author_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `support_ticket_attachments` ADD CONSTRAINT `support_ticket_attachments_ticket_id_fkey` FOREIGN KEY (`ticket_id`) REFERENCES `support_tickets`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `support_ticket_attachments` ADD CONSTRAINT `support_ticket_attachments_uploader_id_fkey` FOREIGN KEY (`uploader_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `support_canned_responses` ADD CONSTRAINT `support_canned_responses_author_id_fkey` FOREIGN KEY (`author_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
