-- Platform admin foundation (Phase 1): platform staff, append-only
-- platform audit log, and internal platform notes.
-- Additive only: no existing table is altered and existing organization
-- storage quotas are preserved untouched. Plan entitlements are Phase 2.

CREATE TABLE `platform_staff` (
  `id` CHAR(36) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `role` ENUM(
    'PLATFORM_OWNER',
    'PLATFORM_ADMIN',
    'BILLING',
    'SUPPORT',
    'READ_ONLY'
  ) NOT NULL,
  `status` ENUM(
    'ACTIVE',
    'DISABLED'
  ) NOT NULL DEFAULT 'ACTIVE',
  `granted_by_id` CHAR(36) NULL,
  `granted_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `last_active_at` DATETIME(3) NULL,
  `mfa_enabled_at` DATETIME(3) NULL,
  `ip_allowlist` JSON NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  UNIQUE INDEX `platform_staff_user_id_key`(`user_id`),
  INDEX `platform_staff_role_status_idx`(`role`, `status`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `platform_audit_logs` (
  `id` CHAR(36) NOT NULL,
  `actor_user_id` CHAR(36) NOT NULL,
  `actor_role` ENUM(
    'PLATFORM_OWNER',
    'PLATFORM_ADMIN',
    'BILLING',
    'SUPPORT',
    'READ_ONLY'
  ) NOT NULL,
  `action` VARCHAR(100) NOT NULL,
  `target_type` VARCHAR(100) NOT NULL,
  `target_id` CHAR(36) NOT NULL,
  `org_id` CHAR(36) NULL,
  `before` JSON NULL,
  `after` JSON NULL,
  `reason` TEXT NULL,
  `ip_address` VARCHAR(64) NULL,
  `user_agent` TEXT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX `platform_audit_logs_org_id_created_at_idx`(`org_id`, `created_at`),
  INDEX `platform_audit_logs_actor_user_id_created_at_idx`(`actor_user_id`, `created_at`),
  INDEX `platform_audit_logs_target_type_target_id_created_at_idx`(`target_type`, `target_id`, `created_at`),
  INDEX `platform_audit_logs_action_created_at_idx`(`action`, `created_at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `platform_notes` (
  `id` CHAR(36) NOT NULL,
  `org_id` CHAR(36) NULL,
  `user_id` CHAR(36) NULL,
  `author_id` CHAR(36) NOT NULL,
  `body` TEXT NOT NULL,
  `pinned` BOOLEAN NOT NULL DEFAULT false,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX `platform_notes_org_id_created_at_idx`(`org_id`, `created_at`),
  INDEX `platform_notes_user_id_created_at_idx`(`user_id`, `created_at`),
  INDEX `platform_notes_author_id_created_at_idx`(`author_id`, `created_at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `platform_staff` ADD CONSTRAINT `platform_staff_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `platform_staff` ADD CONSTRAINT `platform_staff_granted_by_id_fkey` FOREIGN KEY (`granted_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `platform_audit_logs` ADD CONSTRAINT `platform_audit_logs_actor_user_id_fkey` FOREIGN KEY (`actor_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `platform_audit_logs` ADD CONSTRAINT `platform_audit_logs_org_id_fkey` FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `platform_notes` ADD CONSTRAINT `platform_notes_org_id_fkey` FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `platform_notes` ADD CONSTRAINT `platform_notes_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `platform_notes` ADD CONSTRAINT `platform_notes_author_id_fkey` FOREIGN KEY (`author_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
