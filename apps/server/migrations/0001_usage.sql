CREATE TABLE `usage_buckets` (
	`user_id` text NOT NULL,
	`hour` integer NOT NULL,
	`session_id` text NOT NULL,
	`model` text NOT NULL,
	`entrypoint` text NOT NULL,
	`speed` text NOT NULL,
	`device_id` text NOT NULL,
	`source` text NOT NULL,
	`parser_version` integer NOT NULL,
	`input_tokens` integer NOT NULL,
	`output_tokens` integer NOT NULL,
	`thinking_tokens` integer NOT NULL,
	`cache_read_tokens` integer NOT NULL,
	`cache_write_5m_tokens` integer NOT NULL,
	`cache_write_1h_tokens` integer NOT NULL,
	`response_count` integer NOT NULL,
	`web_search_count` integer NOT NULL,
	`web_fetch_count` integer NOT NULL,
	PRIMARY KEY(`user_id`, `hour`, `session_id`, `model`, `entrypoint`, `speed`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`device_id`) REFERENCES `devices`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `usage_buckets_device_id_idx` ON `usage_buckets` (`device_id`);--> statement-breakpoint
ALTER TABLE `devices` ADD `collector_version` text;