ALTER TABLE `maps` ADD `project_id` text REFERENCES projects(id) ON DELETE set null;--> statement-breakpoint
ALTER TABLE `maps` ADD `folder_id` text REFERENCES folders(id) ON DELETE set null;--> statement-breakpoint
CREATE INDEX `maps_user_id_archived_project_id_pinned_position_id_mixed_idx` ON `maps` (`user_id`,`archived`,`project_id`,"pinned" desc,`position`,`id`);--> statement-breakpoint
CREATE INDEX `maps_user_id_archived_folder_id_pinned_position_id_mixed_idx` ON `maps` (`user_id`,`archived`,`folder_id`,"pinned" desc,`position`,`id`);--> statement-breakpoint
CREATE INDEX `maps_project_id_idx` ON `maps` (`project_id`);--> statement-breakpoint
CREATE INDEX `maps_folder_id_idx` ON `maps` (`folder_id`);