-- Session rotation grace: accept the previous access/refresh token briefly
-- after rotation so parallel tabs/requests don't 401 and end the session.
ALTER TABLE `sessions` ADD COLUMN `prev_token_hash` CHAR(64) NULL;
ALTER TABLE `sessions` ADD COLUMN `prev_refresh_token_hash` CHAR(64) NULL;
ALTER TABLE `sessions` ADD COLUMN `prev_token_grace_until` DATETIME(3) NULL;
CREATE INDEX `sessions_prev_refresh_token_hash_idx` ON `sessions`(`prev_refresh_token_hash`);
