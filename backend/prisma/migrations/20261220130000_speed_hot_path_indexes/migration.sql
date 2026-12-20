-- Speed: indexes for the hot list/search/bootstrap query shapes.
-- Additive only (no drops/renames); safe to apply on a live database.
-- Folder listing subtree aggregates: files by (org, folder, deleted_at)
CREATE INDEX `files_org_id_folder_id_deleted_at_idx` ON `files`(`org_id`, `folder_id`, `deleted_at`);
-- Search / collaboration candidates ordered by updated_at within org
CREATE INDEX `files_org_id_deleted_at_updated_at_idx` ON `files`(`org_id`, `deleted_at`, `updated_at`);
-- Large-files view ordered by size within org
CREATE INDEX `files_org_id_deleted_at_size_idx` ON `files`(`org_id`, `deleted_at`, `size`);
-- Folder tree walks that filter by parent alone (descendant collection)
CREATE INDEX `folders_parent_id_idx` ON `folders`(`parent_id`);
-- Team Folder root lookup (team_folder_id, parent_id IS NULL) + stats
CREATE INDEX `folders_team_folder_id_parent_id_idx` ON `folders`(`team_folder_id`, `parent_id`);
-- Accessible-tree listing ordered by name within org
CREATE INDEX `folders_org_id_name_idx` ON `folders`(`org_id`, `name`);
-- Favorites list ordering (bootstrap)
CREATE INDEX `favorites_org_id_user_id_created_at_idx` ON `favorites`(`org_id`, `user_id`, `created_at`);
-- Trash list (org, not restored, newest first)
CREATE INDEX `trash_entries_org_id_restored_at_deleted_at_idx` ON `trash_entries`(`org_id`, `restored_at`, `deleted_at`);
