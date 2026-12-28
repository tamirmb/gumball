ALTER TABLE `orgs` ADD `address` text;--> statement-breakpoint
CREATE UNIQUE INDEX `orgs_address_unique` ON `orgs` (`address`);