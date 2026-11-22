CREATE TABLE `demo_announcement` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`body` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `demo_announcement_created_at_id_idx` ON `demo_announcement` (`created_at`,`id`);--> statement-breakpoint
CREATE TABLE `demo_note` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`project_id` text,
	`title` text NOT NULL,
	`body` text DEFAULT '' NOT NULL,
	`done` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`project_id`) REFERENCES `demo_project`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `demo_note_user_id_created_at_id_idx` ON `demo_note` (`user_id`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `demo_note_user_id_title_id_idx` ON `demo_note` (`user_id`,`title`,`id`);--> statement-breakpoint
CREATE INDEX `demo_note_user_id_project_id_created_at_id_idx` ON `demo_note` (`user_id`,`project_id`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `demo_note_user_id_done_created_at_id_idx` ON `demo_note` (`user_id`,`done`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `demo_note_project_id_idx` ON `demo_note` (`project_id`);--> statement-breakpoint
CREATE TABLE `demo_note_tag` (
	`note_id` text NOT NULL,
	`tag_id` text NOT NULL,
	PRIMARY KEY(`note_id`, `tag_id`),
	FOREIGN KEY (`note_id`) REFERENCES `demo_note`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`tag_id`) REFERENCES `demo_tag`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `demo_note_tag_tag_id_idx` ON `demo_note_tag` (`tag_id`);--> statement-breakpoint
CREATE TABLE `demo_project` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `demo_project_user_id_created_at_id_idx` ON `demo_project` (`user_id`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `demo_project_user_id_name_id_idx` ON `demo_project` (`user_id`,`name`,`id`);--> statement-breakpoint
CREATE TABLE `demo_tag` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `demo_tag_user_id_name_unique` ON `demo_tag` (`user_id`,`name`);