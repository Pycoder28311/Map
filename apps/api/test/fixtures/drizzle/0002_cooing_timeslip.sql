CREATE TABLE `card` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`title` text NOT NULL,
	`pinned` integer DEFAULT false NOT NULL,
	`position` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
) WITHOUT ROWID;
--> statement-breakpoint
CREATE INDEX `card_user_id_pinned_position_id_mixed_idx` ON `card` (`user_id`,"pinned" desc,`position`,`id`);--> statement-breakpoint
CREATE INDEX `card_user_id_created_at_id_idx` ON `card` (`user_id`,`created_at`,`id`);