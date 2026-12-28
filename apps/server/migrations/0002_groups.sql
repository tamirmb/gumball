CREATE TABLE `device_shares` (
	`device_id` text NOT NULL,
	`org_id` text NOT NULL,
	`user_id` text NOT NULL,
	`shared_since` integer NOT NULL,
	PRIMARY KEY(`device_id`, `org_id`),
	FOREIGN KEY (`device_id`) REFERENCES `devices`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`org_id`,`user_id`) REFERENCES `org_members`(`org_id`,`user_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `device_shares_org_id_user_id_idx` ON `device_shares` (`org_id`,`user_id`);--> statement-breakpoint
CREATE TABLE `group_members` (
	`org_id` text NOT NULL,
	`group_id` text NOT NULL,
	`user_id` text NOT NULL,
	`role` text NOT NULL,
	PRIMARY KEY(`group_id`, `user_id`),
	FOREIGN KEY (`org_id`,`user_id`) REFERENCES `org_members`(`org_id`,`user_id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`org_id`,`group_id`) REFERENCES `groups`(`org_id`,`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `group_members_org_id_user_id_idx` ON `group_members` (`org_id`,`user_id`);--> statement-breakpoint
CREATE TABLE `groups` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`parent_id` text,
	`name` text NOT NULL,
	`allow_self_join` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`org_id`) REFERENCES `orgs`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`org_id`,`parent_id`) REFERENCES `groups`(`org_id`,`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `groups_org_id_id_idx` ON `groups` (`org_id`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `groups_one_root_idx` ON `groups` (`org_id`) WHERE parent_id IS NULL;--> statement-breakpoint
CREATE TABLE `invites` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`group_id` text NOT NULL,
	`token_hash` text NOT NULL,
	`expires_at` integer NOT NULL,
	`remaining_uses` integer NOT NULL,
	FOREIGN KEY (`org_id`,`group_id`) REFERENCES `groups`(`org_id`,`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `invites_token_hash_unique` ON `invites` (`token_hash`);--> statement-breakpoint
CREATE INDEX `invites_org_id_group_id_idx` ON `invites` (`org_id`,`group_id`);--> statement-breakpoint
CREATE TABLE `org_members` (
	`org_id` text NOT NULL,
	`user_id` text NOT NULL,
	`role` text NOT NULL,
	`joined_at` integer NOT NULL,
	PRIMARY KEY(`org_id`, `user_id`),
	FOREIGN KEY (`org_id`) REFERENCES `orgs`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `org_members_user_id_idx` ON `org_members` (`user_id`);--> statement-breakpoint
CREATE TABLE `orgs` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`allowed_domain` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `pending_device_shares` (
	`device_code_id` text NOT NULL,
	`org_id` text NOT NULL,
	`shared_since` integer NOT NULL,
	PRIMARY KEY(`device_code_id`, `org_id`),
	FOREIGN KEY (`device_code_id`) REFERENCES `device_code`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`org_id`) REFERENCES `orgs`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `user` ADD `hosted_domain` text;