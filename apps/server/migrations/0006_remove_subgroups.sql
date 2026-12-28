ALTER TABLE `orgs` ADD `anonymizes_people` integer DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE `orgs` SET `anonymizes_people` = coalesce((SELECT `anonymizes_people` FROM `groups` WHERE `groups`.`org_id` = `orgs`.`id` AND `groups`.`parent_id` IS NULL), false);--> statement-breakpoint
CREATE TABLE `__new_invites` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`token_hash` text NOT NULL,
	`expires_at` integer NOT NULL,
	`remaining_uses` integer NOT NULL,
	FOREIGN KEY (`org_id`) REFERENCES `orgs`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_invites`("id", "org_id", "token_hash", "expires_at", "remaining_uses") SELECT "id", "org_id", "token_hash", "expires_at", "remaining_uses" FROM `invites`;--> statement-breakpoint
DROP TABLE `invites`;--> statement-breakpoint
ALTER TABLE `__new_invites` RENAME TO `invites`;--> statement-breakpoint
CREATE UNIQUE INDEX `invites_token_hash_unique` ON `invites` (`token_hash`);--> statement-breakpoint
CREATE INDEX `invites_org_id_idx` ON `invites` (`org_id`);--> statement-breakpoint
DROP TABLE `group_members`;--> statement-breakpoint
DROP TABLE `groups`;
