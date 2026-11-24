CREATE TABLE `conformance_reports` (
  `id` text PRIMARY KEY NOT NULL,
  `user_id` text NOT NULL,
  `project_name` text NOT NULL,
  `commit_sha` text NOT NULL,
  `spec_version` text NOT NULL,
  `verdict` text NOT NULL,
  `report_jsonl` text NOT NULL,
  `validation_json` text NOT NULL,
  `created_at` text NOT NULL,
  `updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `conformance_reports_user_updated_idx` ON `conformance_reports` (`user_id`, `updated_at`);
