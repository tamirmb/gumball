CREATE TABLE `public_daily_usage` (
	`user_id` text NOT NULL,
	`day` text NOT NULL,
	`model` text NOT NULL,
	`speed` text NOT NULL,
	`input_tokens` integer NOT NULL,
	`output_tokens` integer NOT NULL,
	`cache_read_tokens` integer NOT NULL,
	`cache_write_5m_tokens` integer NOT NULL,
	`cache_write_1h_tokens` integer NOT NULL,
	`web_search_count` integer NOT NULL,
	`response_count` integer NOT NULL,
	PRIMARY KEY(`user_id`, `day`, `model`, `speed`),
	FOREIGN KEY (`user_id`) REFERENCES `public_profiles`(`user_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `public_daily_usage_day_idx` ON `public_daily_usage` (`day`);--> statement-breakpoint
CREATE TABLE `public_devices` (
	`device_id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`shared_since` integer NOT NULL,
	FOREIGN KEY (`device_id`) REFERENCES `devices`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `public_profiles`(`user_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `public_devices_user_id_idx` ON `public_devices` (`user_id`);--> statement-breakpoint
CREATE TABLE `public_profiles` (
	`user_id` text PRIMARY KEY NOT NULL,
	`handle` text NOT NULL,
	`joined_at` integer,
	`hidden_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `public_profiles_handle_unique` ON `public_profiles` (`handle`);