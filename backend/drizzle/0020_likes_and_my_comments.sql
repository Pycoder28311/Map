-- Likes (docs/plans/42): one table, its indexes, and the index of my comments (the profile's Comments tab). Generated, then the triggers
-- added by hand (drizzle-kit does not make them): likes can't have a foreign key to four tables, so each deletes its rows' likes after a
-- DELETE (rows deleted by a cascade too: an account deleted with its rows), as 0012 and 0018 do for rights and invitations.
CREATE TABLE `likes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` text NOT NULL,
	`object_type` text NOT NULL,
	`object_id` integer NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "likes_type" CHECK("likes"."object_type" IN ('projects', 'folders', 'articles', 'maps'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `likes_user_object_uq` ON `likes` (`user_id`,`object_type`,`object_id`);--> statement-breakpoint
CREATE INDEX `likes_user_idx` ON `likes` (`user_id`,`id`);--> statement-breakpoint
CREATE INDEX `likes_object_idx` ON `likes` (`object_type`,`object_id`);--> statement-breakpoint
CREATE INDEX `comments_user_idx` ON `comments` (`user_id`,`id`);--> statement-breakpoint
CREATE TRIGGER `projects_likes_cleanup` AFTER DELETE ON `projects` BEGIN
  DELETE FROM `likes` WHERE `object_type` = 'projects' AND `object_id` = OLD.`id`;
END;--> statement-breakpoint
CREATE TRIGGER `folders_likes_cleanup` AFTER DELETE ON `folders` BEGIN
  DELETE FROM `likes` WHERE `object_type` = 'folders' AND `object_id` = OLD.`id`;
END;--> statement-breakpoint
CREATE TRIGGER `articles_likes_cleanup` AFTER DELETE ON `articles` BEGIN
  DELETE FROM `likes` WHERE `object_type` = 'articles' AND `object_id` = OLD.`id`;
END;--> statement-breakpoint
CREATE TRIGGER `maps_likes_cleanup` AFTER DELETE ON `maps` BEGIN
  DELETE FROM `likes` WHERE `object_type` = 'maps' AND `object_id` = OLD.`id`;
END;
