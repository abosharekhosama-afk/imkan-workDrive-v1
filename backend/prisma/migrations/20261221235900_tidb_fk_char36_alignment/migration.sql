-- TiDB strict FK type alignment: retention_policies.org_id was
-- VARCHAR(191) (drifted by 20260901101528) while organizations.id is
-- CHAR(36). MySQL tolerated the length mismatch; TiDB Cloud rejects it
-- ("Referencing column 'org_id' and referenced column 'id' in foreign
-- key constraint 'retention_policies_org_id_fkey' are incompatible")
-- during `prisma db push` on a fresh database. The Prisma schema now
-- declares @db.Char(36); this migration aligns existing databases.
-- Full-schema sweep (146 models): this was the ONLY relation scalar
-- whose native type mismatched its referenced Char(36) id.
-- Values are UUIDs (36 chars), so narrowing loses nothing.

-- DropForeignKey
ALTER TABLE `retention_policies` DROP FOREIGN KEY `retention_policies_org_id_fkey`;

-- AlterTable
ALTER TABLE `retention_policies` MODIFY `org_id` CHAR(36) NOT NULL;

-- AddForeignKey
ALTER TABLE `retention_policies` ADD CONSTRAINT `retention_policies_org_id_fkey` FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
