CREATE TABLE `articles` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`title` text DEFAULT '' NOT NULL,
	`content` text DEFAULT '' NOT NULL,
	`preview` text DEFAULT '' NOT NULL,
	`infobox` text DEFAULT '{"image":null,"name":"","rows":[]}' NOT NULL,
	`autolinkers` text DEFAULT '[]' NOT NULL,
	`project_id` text,
	`folder_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`archived` integer DEFAULT false NOT NULL,
	`visibility` text DEFAULT 'private' NOT NULL,
	`version` integer DEFAULT 0 NOT NULL,
	`edited_by` text,
	`pinned` integer DEFAULT false NOT NULL,
	`position` text DEFAULT 'a0' NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`folder_id`) REFERENCES `folders`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "articles_one_parent" CHECK("articles"."project_id" IS NULL OR "articles"."folder_id" IS NULL)
) WITHOUT ROWID;
--> statement-breakpoint
CREATE INDEX `articles_user_id_archived_pinned_position_id_mixed_idx` ON `articles` (`user_id`,`archived`,"pinned" desc,`position`,`id`);--> statement-breakpoint
CREATE INDEX `articles_user_id_archived_project_id_pinned_position_id_mixed_idx` ON `articles` (`user_id`,`archived`,`project_id`,"pinned" desc,`position`,`id`);--> statement-breakpoint
CREATE INDEX `articles_user_id_archived_folder_id_pinned_position_id_mixed_idx` ON `articles` (`user_id`,`archived`,`folder_id`,"pinned" desc,`position`,`id`);--> statement-breakpoint
CREATE INDEX `articles_project_id_idx` ON `articles` (`project_id`);--> statement-breakpoint
CREATE INDEX `articles_folder_id_idx` ON `articles` (`folder_id`);--> statement-breakpoint
CREATE INDEX `articles_explore_idx` ON `articles` (`visibility`,`archived`,`created_at`,`id`);--> statement-breakpoint
CREATE TABLE `auth_event` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text,
	`type` text NOT NULL,
	`detail` text,
	`ip` text,
	`user_agent` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `auth_event_user_id_created_at_idx` ON `auth_event` (`user_id`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `auth_event_created_at_idx` ON `auth_event` (`created_at`);--> statement-breakpoint
CREATE TABLE `comments` (
	`id` text PRIMARY KEY NOT NULL,
	`article_id` text NOT NULL,
	`user_id` text,
	`parent_id` text,
	`depth` integer DEFAULT 1 NOT NULL,
	`content` text NOT NULL,
	`reply_count` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`article_id`) REFERENCES `articles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`parent_id`) REFERENCES `comments`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "comments_depth" CHECK("comments"."depth" BETWEEN 1 AND 5),
	CONSTRAINT "comments_not_empty" CHECK(trim("comments"."content") <> '')
) WITHOUT ROWID;
--> statement-breakpoint
CREATE INDEX `comments_article_id_parent_id_created_at_id_idx` ON `comments` (`article_id`,`parent_id`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `comments_user_id_idx` ON `comments` (`user_id`);--> statement-breakpoint
CREATE INDEX `comments_parent_id_idx` ON `comments` (`parent_id`);--> statement-breakpoint
CREATE TABLE `file` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`kind` text NOT NULL,
	`content_type` text NOT NULL,
	`size` integer NOT NULL,
	`name` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
) WITHOUT ROWID;
--> statement-breakpoint
CREATE INDEX `file_user_id_created_at_id_idx` ON `file` (`user_id`,`created_at`,`id`);--> statement-breakpoint
CREATE TABLE `folders` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`title` text DEFAULT '' NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`project_id` text,
	`folder_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`archived` integer DEFAULT false NOT NULL,
	`visibility` text DEFAULT 'private' NOT NULL,
	`version` integer DEFAULT 0 NOT NULL,
	`edited_by` text,
	`pinned` integer DEFAULT false NOT NULL,
	`position` text DEFAULT 'a0' NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`folder_id`) REFERENCES `folders`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "folders_one_parent" CHECK("folders"."project_id" IS NULL OR "folders"."folder_id" IS NULL)
) WITHOUT ROWID;
--> statement-breakpoint
CREATE INDEX `folders_user_id_archived_pinned_position_id_mixed_idx` ON `folders` (`user_id`,`archived`,"pinned" desc,`position`,`id`);--> statement-breakpoint
CREATE INDEX `folders_user_id_archived_project_id_pinned_position_id_mixed_idx` ON `folders` (`user_id`,`archived`,`project_id`,"pinned" desc,`position`,`id`);--> statement-breakpoint
CREATE INDEX `folders_user_id_archived_folder_id_pinned_position_id_mixed_idx` ON `folders` (`user_id`,`archived`,`folder_id`,"pinned" desc,`position`,`id`);--> statement-breakpoint
CREATE INDEX `folders_project_id_idx` ON `folders` (`project_id`);--> statement-breakpoint
CREATE INDEX `folders_folder_id_idx` ON `folders` (`folder_id`);--> statement-breakpoint
CREATE INDEX `folders_explore_idx` ON `folders` (`visibility`,`archived`,`created_at`,`id`);--> statement-breakpoint
CREATE TABLE `follows` (
	`id` text PRIMARY KEY NOT NULL,
	`follower_id` text NOT NULL,
	`followee_id` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`follower_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`followee_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "follows_not_self" CHECK("follows"."follower_id" <> "follows"."followee_id")
) WITHOUT ROWID;
--> statement-breakpoint
CREATE INDEX `follows_follower_id_created_at_id_idx` ON `follows` (`follower_id`,`created_at`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `follows_follower_id_followee_id_unique` ON `follows` (`follower_id`,`followee_id`);--> statement-breakpoint
CREATE INDEX `follows_followee_idx` ON `follows` (`followee_id`,`created_at`,`id`);--> statement-breakpoint
CREATE TABLE `invitations` (
	`id` text PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`sender_id` text NOT NULL,
	`recipient_id` text NOT NULL,
	`object_type` text,
	`object_id` text,
	`payload` text DEFAULT '{}' NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`created_at` integer NOT NULL,
	`answered_at` integer,
	FOREIGN KEY (`sender_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`recipient_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "invitations_type" CHECK("invitations"."type" IN ('collaboration')),
	CONSTRAINT "invitations_status" CHECK("invitations"."status" IN ('pending', 'accepted', 'declined')),
	CONSTRAINT "invitations_object" CHECK("invitations"."object_type" IS NULL OR "invitations"."object_type" IN ('projects', 'folders', 'articles', 'maps')),
	CONSTRAINT "invitations_object_pair" CHECK(("invitations"."object_type" IS NULL) = ("invitations"."object_id" IS NULL)),
	CONSTRAINT "invitations_not_self" CHECK("invitations"."sender_id" <> "invitations"."recipient_id")
) WITHOUT ROWID;
--> statement-breakpoint
CREATE INDEX `invitations_sender_id_object_type_object_id_status_created_at_id_idx` ON `invitations` (`sender_id`,`object_type`,`object_id`,`status`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `invitations_recipient_idx` ON `invitations` (`recipient_id`,`status`,`created_at`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `invitations_pending_once` ON `invitations` (`type`,`object_type`,`object_id`,`recipient_id`) WHERE "invitations"."status" = 'pending';--> statement-breakpoint
CREATE TABLE `layouts` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`template` text DEFAULT '1' NOT NULL,
	`split_x` integer DEFAULT 500 NOT NULL,
	`split_y` integer DEFAULT 500 NOT NULL,
	`split_x2` integer DEFAULT 0 NOT NULL,
	`split_y2` integer DEFAULT 0 NOT NULL,
	`panel_a` text DEFAULT '' NOT NULL,
	`panel_b` text DEFAULT '' NOT NULL,
	`panel_c` text DEFAULT '' NOT NULL,
	`panel_d` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`archived` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
) WITHOUT ROWID;
--> statement-breakpoint
CREATE INDEX `layouts_user_id_archived_created_at_id_idx` ON `layouts` (`user_id`,`archived`,`created_at`,`id`);--> statement-breakpoint
CREATE TABLE `legacy_id` (
	`table` text NOT NULL,
	`old_id` integer NOT NULL,
	`new_id` text NOT NULL,
	`user_id` text,
	PRIMARY KEY(`table`, `old_id`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `legacy_id_user_id_idx` ON `legacy_id` (`user_id`);--> statement-breakpoint
CREATE TABLE `maps` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`title` text DEFAULT '' NOT NULL,
	`branch_of` text DEFAULT '' NOT NULL,
	`file_key` text,
	`file_version` integer DEFAULT 0 NOT NULL,
	`file_size` integer DEFAULT 0 NOT NULL,
	`saved_at` integer,
	`forked_from` text,
	`forked_version` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`archived` integer DEFAULT false NOT NULL,
	`visibility` text DEFAULT 'private' NOT NULL,
	`version` integer DEFAULT 0 NOT NULL,
	`edited_by` text,
	`pinned` integer DEFAULT false NOT NULL,
	`position` text DEFAULT 'a0' NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
) WITHOUT ROWID;
--> statement-breakpoint
CREATE INDEX `maps_user_id_archived_pinned_position_id_mixed_idx` ON `maps` (`user_id`,`archived`,"pinned" desc,`position`,`id`);--> statement-breakpoint
CREATE INDEX `maps_explore_idx` ON `maps` (`visibility`,`archived`,`created_at`,`id`);--> statement-breakpoint
CREATE TABLE `message_replies` (
	`id` text PRIMARY KEY NOT NULL,
	`message_id` text NOT NULL,
	`user_id` text,
	`content` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`message_id`) REFERENCES `messages`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "message_replies_not_empty" CHECK(trim("message_replies"."content") <> '')
) WITHOUT ROWID;
--> statement-breakpoint
CREATE INDEX `message_replies_message_id_created_at_id_idx` ON `message_replies` (`message_id`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `message_replies_user_id_idx` ON `message_replies` (`user_id`);--> statement-breakpoint
CREATE TABLE `messages` (
	`id` text PRIMARY KEY NOT NULL,
	`article_id` text NOT NULL,
	`user_id` text,
	`title` text DEFAULT '' NOT NULL,
	`content` text DEFAULT '' NOT NULL,
	`done_by` text,
	`done_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`article_id`) REFERENCES `articles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`done_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "messages_not_empty" CHECK("messages"."title" <> '' OR "messages"."content" <> '')
) WITHOUT ROWID;
--> statement-breakpoint
CREATE INDEX `messages_article_id_created_at_id_idx` ON `messages` (`article_id`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `messages_user_id_idx` ON `messages` (`user_id`);--> statement-breakpoint
CREATE INDEX `messages_done_by_idx` ON `messages` (`done_by`);--> statement-breakpoint
CREATE TABLE `notes` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`title` text DEFAULT '' NOT NULL,
	`content` text DEFAULT '' NOT NULL,
	`preview` text DEFAULT '' NOT NULL,
	`project_id` text,
	`folder_id` text,
	`attached_map_id` text,
	`attached_article_id` text,
	`attached_node` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`archived` integer DEFAULT false NOT NULL,
	`visibility` text DEFAULT 'private' NOT NULL,
	`version` integer DEFAULT 0 NOT NULL,
	`edited_by` text,
	`pinned` integer DEFAULT false NOT NULL,
	`position` text DEFAULT 'a0' NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`folder_id`) REFERENCES `folders`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`attached_map_id`) REFERENCES `maps`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`attached_article_id`) REFERENCES `articles`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "notes_one_parent" CHECK("notes"."project_id" IS NULL OR "notes"."folder_id" IS NULL),
	CONSTRAINT "notes_one_attachment" CHECK("notes"."attached_map_id" IS NULL OR "notes"."attached_article_id" IS NULL),
	CONSTRAINT "notes_node_on_a_map" CHECK("notes"."attached_node" IS NULL OR "notes"."attached_map_id" IS NOT NULL)
) WITHOUT ROWID;
--> statement-breakpoint
CREATE INDEX `notes_user_id_archived_pinned_position_id_mixed_idx` ON `notes` (`user_id`,`archived`,"pinned" desc,`position`,`id`);--> statement-breakpoint
CREATE INDEX `notes_user_id_archived_project_id_pinned_position_id_mixed_idx` ON `notes` (`user_id`,`archived`,`project_id`,"pinned" desc,`position`,`id`);--> statement-breakpoint
CREATE INDEX `notes_user_id_archived_folder_id_pinned_position_id_mixed_idx` ON `notes` (`user_id`,`archived`,`folder_id`,"pinned" desc,`position`,`id`);--> statement-breakpoint
CREATE INDEX `notes_project_id_idx` ON `notes` (`project_id`);--> statement-breakpoint
CREATE INDEX `notes_folder_id_idx` ON `notes` (`folder_id`);--> statement-breakpoint
CREATE INDEX `notes_attached_map_id_idx` ON `notes` (`attached_map_id`);--> statement-breakpoint
CREATE INDEX `notes_attached_article_id_idx` ON `notes` (`attached_article_id`);--> statement-breakpoint
CREATE TABLE `object_right` (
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
CREATE INDEX `object_right_user_id_created_at_id_idx` ON `object_right` (`user_id`,`created_at`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `object_right_resource_row_id_user_id_unique` ON `object_right` (`resource`,`row_id`,`user_id`);--> statement-breakpoint
CREATE INDEX `object_right_granted_by_idx` ON `object_right` (`granted_by`);--> statement-breakpoint
CREATE TABLE `projects` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`title` text DEFAULT '' NOT NULL,
	`content` text DEFAULT '' NOT NULL,
	`preview` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`archived` integer DEFAULT false NOT NULL,
	`visibility` text DEFAULT 'private' NOT NULL,
	`version` integer DEFAULT 0 NOT NULL,
	`edited_by` text,
	`pinned` integer DEFAULT false NOT NULL,
	`position` text DEFAULT 'a0' NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
) WITHOUT ROWID;
--> statement-breakpoint
CREATE INDEX `projects_user_id_archived_pinned_position_id_mixed_idx` ON `projects` (`user_id`,`archived`,"pinned" desc,`position`,`id`);--> statement-breakpoint
CREATE INDEX `projects_explore_idx` ON `projects` (`visibility`,`archived`,`created_at`,`id`);--> statement-breakpoint
CREATE TABLE `account` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`provider_id` text NOT NULL,
	`user_id` text NOT NULL,
	`access_token` text,
	`refresh_token` text,
	`id_token` text,
	`access_token_expires_at` integer,
	`refresh_token_expires_at` integer,
	`scope` text,
	`password` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `account_userId_idx` ON `account` (`user_id`);--> statement-breakpoint
CREATE TABLE `passkey` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text,
	`public_key` text NOT NULL,
	`user_id` text NOT NULL,
	`credential_id` text NOT NULL,
	`counter` integer NOT NULL,
	`device_type` text NOT NULL,
	`backed_up` integer NOT NULL,
	`transports` text,
	`created_at` integer,
	`aaguid` text,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `passkey_userId_idx` ON `passkey` (`user_id`);--> statement-breakpoint
CREATE INDEX `passkey_credentialID_idx` ON `passkey` (`credential_id`);--> statement-breakpoint
CREATE TABLE `session` (
	`id` text PRIMARY KEY NOT NULL,
	`expires_at` integer NOT NULL,
	`token` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer NOT NULL,
	`ip_address` text,
	`user_agent` text,
	`user_id` text NOT NULL,
	`impersonated_by` text,
	`strong_auth` integer DEFAULT false,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `session_token_unique` ON `session` (`token`);--> statement-breakpoint
CREATE INDEX `session_userId_idx` ON `session` (`user_id`);--> statement-breakpoint
CREATE TABLE `user` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`email_verified` integer DEFAULT false NOT NULL,
	`image` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`role` text,
	`banned` integer DEFAULT false,
	`ban_reason` text,
	`ban_expires` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_email_unique` ON `user` (`email`);--> statement-breakpoint
CREATE TABLE `verification` (
	`id` text PRIMARY KEY NOT NULL,
	`identifier` text NOT NULL,
	`value` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `verification_identifier_idx` ON `verification` (`identifier`);