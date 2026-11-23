-- The demo tables become WITHOUT ROWID (rows stored in id order: no separate primary-key index, one
-- write less per insert / delete) and demo_note's project list index also serves its foreign key
-- (one index less). Written by hand because Drizzle can't express WITHOUT ROWID (see
-- scripts/generate-migration.mjs). EVERY ROW IS KEPT.
--
-- 1. Move the old tables aside, children first. Renaming a table also rewrites the foreign keys
--    that point at it, so the old children keep pointing at the old parents: dropping the old
--    tables later can never cascade into the new ones.
ALTER TABLE `demo_note_tag` RENAME TO `demo_note_tag_old`;--> statement-breakpoint
ALTER TABLE `demo_note` RENAME TO `demo_note_old`;--> statement-breakpoint
ALTER TABLE `demo_tag` RENAME TO `demo_tag_old`;--> statement-breakpoint
ALTER TABLE `demo_project` RENAME TO `demo_project_old`;--> statement-breakpoint
ALTER TABLE `demo_announcement` RENAME TO `demo_announcement_old`;--> statement-breakpoint
-- 2. The new tables, parents first, each filled from its old copy
CREATE TABLE `demo_project` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
) WITHOUT ROWID;--> statement-breakpoint
INSERT INTO `demo_project` (`id`, `user_id`, `name`, `created_at`) SELECT `id`, `user_id`, `name`, `created_at` FROM `demo_project_old`;--> statement-breakpoint
CREATE TABLE `demo_tag` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
) WITHOUT ROWID;--> statement-breakpoint
INSERT INTO `demo_tag` (`id`, `user_id`, `name`, `created_at`) SELECT `id`, `user_id`, `name`, `created_at` FROM `demo_tag_old`;--> statement-breakpoint
CREATE TABLE `demo_note` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`project_id` text,
	`title` text NOT NULL,
	`body` text DEFAULT '' NOT NULL,
	`done` integer DEFAULT false NOT NULL,
	`url` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`project_id`) REFERENCES `demo_project`(`id`) ON UPDATE no action ON DELETE set null
) WITHOUT ROWID;--> statement-breakpoint
INSERT INTO `demo_note` (`id`, `user_id`, `project_id`, `title`, `body`, `done`, `url`, `created_at`, `updated_at`)
	SELECT `id`, `user_id`, `project_id`, `title`, `body`, `done`, `url`, `created_at`, `updated_at` FROM `demo_note_old`;--> statement-breakpoint
CREATE TABLE `demo_note_tag` (
	`note_id` text NOT NULL,
	`tag_id` text NOT NULL,
	PRIMARY KEY(`note_id`, `tag_id`),
	FOREIGN KEY (`note_id`) REFERENCES `demo_note`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`tag_id`) REFERENCES `demo_tag`(`id`) ON UPDATE no action ON DELETE cascade
) WITHOUT ROWID;--> statement-breakpoint
INSERT INTO `demo_note_tag` (`note_id`, `tag_id`) SELECT `note_id`, `tag_id` FROM `demo_note_tag_old`;--> statement-breakpoint
CREATE TABLE `demo_announcement` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`body` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
) WITHOUT ROWID;--> statement-breakpoint
INSERT INTO `demo_announcement` (`id`, `title`, `body`, `created_at`, `updated_at`)
	SELECT `id`, `title`, `body`, `created_at`, `updated_at` FROM `demo_announcement_old`;--> statement-breakpoint
-- 3. Drop the old tables, children first (their indexes go with them)
DROP TABLE `demo_note_tag_old`;--> statement-breakpoint
DROP TABLE `demo_note_old`;--> statement-breakpoint
DROP TABLE `demo_tag_old`;--> statement-breakpoint
DROP TABLE `demo_project_old`;--> statement-breakpoint
DROP TABLE `demo_announcement_old`;--> statement-breakpoint
-- 4. The indexes (the same as before, except demo_note's project index: it starts with the project
--    and replaces both `user_id, project_id, …` and the separate `project_id` index)
CREATE INDEX `demo_project_user_id_created_at_id_idx` ON `demo_project` (`user_id`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `demo_project_user_id_name_id_idx` ON `demo_project` (`user_id`,`name`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `demo_tag_user_id_name_unique` ON `demo_tag` (`user_id`,`name`);--> statement-breakpoint
CREATE INDEX `demo_note_user_id_created_at_id_idx` ON `demo_note` (`user_id`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `demo_note_user_id_title_id_idx` ON `demo_note` (`user_id`,`title`,`id`);--> statement-breakpoint
CREATE INDEX `demo_note_project_id_created_at_id_idx` ON `demo_note` (`project_id`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `demo_note_user_id_done_created_at_id_idx` ON `demo_note` (`user_id`,`done`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `demo_note_tag_tag_id_idx` ON `demo_note_tag` (`tag_id`);--> statement-breakpoint
CREATE INDEX `demo_announcement_created_at_id_idx` ON `demo_announcement` (`created_at`,`id`);
