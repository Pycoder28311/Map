CREATE TABLE `folder` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`project_id` text,
	`name` text NOT NULL,
	`archived` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`project_id`) REFERENCES `project`(`id`) ON UPDATE no action ON DELETE set null
) WITHOUT ROWID;
--> statement-breakpoint
CREATE INDEX `folder_user_id_archived_created_at_id_idx` ON `folder` (`user_id`,`archived`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `folder_user_id_archived_project_id_created_at_id_idx` ON `folder` (`user_id`,`archived`,`project_id`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `folder_project_id_idx` ON `folder` (`project_id`);