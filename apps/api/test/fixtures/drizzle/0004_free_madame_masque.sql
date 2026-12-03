CREATE TABLE `example_right` (
	`id` text PRIMARY KEY NOT NULL,
	`resource` text NOT NULL,
	`row_id` text NOT NULL,
	`user_id` text NOT NULL,
	`role` text NOT NULL,
	`granted_by` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`granted_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
) WITHOUT ROWID;
--> statement-breakpoint
CREATE INDEX `example_right_user_id_created_at_id_idx` ON `example_right` (`user_id`,`created_at`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `example_right_resource_row_id_user_id_unique` ON `example_right` (`resource`,`row_id`,`user_id`);--> statement-breakpoint
CREATE INDEX `example_right_granted_by_idx` ON `example_right` (`granted_by`);--> statement-breakpoint
CREATE TABLE `page` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`title` text NOT NULL,
	`body` text DEFAULT '' NOT NULL,
	`draft_notes` text DEFAULT '' NOT NULL,
	`pinned` integer DEFAULT false NOT NULL,
	`visibility` text DEFAULT 'private' NOT NULL,
	`archived` integer DEFAULT false NOT NULL,
	`version` integer DEFAULT 0 NOT NULL,
	`edited_by` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
) WITHOUT ROWID;
--> statement-breakpoint
CREATE INDEX `page_user_id_archived_created_at_id_idx` ON `page` (`user_id`,`archived`,`created_at`,`id`);