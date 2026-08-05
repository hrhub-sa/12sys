-- =====================================================================
-- RAF v3 Migration: Units Management + HR Attachments + Perm hardening
-- Idempotent: safe to run multiple times on existing DB.
-- =====================================================================
SET NAMES utf8mb4;

-- ---------------------------------------------------------------------
-- 1) Units Management modules registration
-- ---------------------------------------------------------------------
INSERT IGNORE INTO `modules` (`slug`,`name_ar`,`name_en`,`icon`,`sort_order`) VALUES
('investors','عقود المستثمرين','Investor Contracts','file-signature',10),
('units_map','مواقع الوحدات','Units Map','map-location-dot',11),
('units_tracker','متابعة تسجيل الوحدات','Unit Onboarding','clipboard-check',12);

-- Default permissions per role for new modules
INSERT INTO `permissions` (`role_id`,`module_id`,`level`)
SELECT r.id, m.id,
  CASE r.slug
    WHEN 'site_creator'    THEN 'edit'
    WHEN 'company_manager' THEN 'edit'
    WHEN 'dept_manager'    THEN 'action'
    WHEN 'employee'        THEN 'view'
    ELSE 'none'
  END
FROM `roles` r CROSS JOIN `modules` m
WHERE m.slug IN ('investors','units_map','units_tracker')
ON DUPLICATE KEY UPDATE level = VALUES(level);

-- ---------------------------------------------------------------------
-- 2) Investor Contracts (عقود المستثمرين)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `investor_contracts` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `investor_name` VARCHAR(200) NOT NULL,
  `national_id` VARCHAR(40) DEFAULT NULL,
  `phone` VARCHAR(40) DEFAULT NULL,
  `unit_name` VARCHAR(200) NOT NULL,
  `unit_details` TEXT DEFAULT NULL,
  `latitude` DECIMAL(10,7) DEFAULT NULL,
  `longitude` DECIMAL(10,7) DEFAULT NULL,
  `contract_start_date` DATE DEFAULT NULL,
  `contract_end_date` DATE DEFAULT NULL,
  `created_by` INT UNSIGNED DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_natid` (`national_id`),
  KEY `idx_expiry` (`contract_end_date`),
  CONSTRAINT `fk_ic_creator` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `investor_attachments` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `contract_id` INT UNSIGNED NOT NULL,
  `doc_type` ENUM('ownership_deed','housing_license','operation_contract','other') NOT NULL,
  `file_path` VARCHAR(500) NOT NULL,
  `file_name` VARCHAR(255) NOT NULL,
  `mime_type` VARCHAR(120) DEFAULT NULL,
  `file_size` INT UNSIGNED NOT NULL DEFAULT 0,
  `uploaded_by` INT UNSIGNED DEFAULT NULL,
  `uploaded_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_contract` (`contract_id`),
  KEY `idx_type` (`doc_type`),
  CONSTRAINT `fk_iatt_contract` FOREIGN KEY (`contract_id`) REFERENCES `investor_contracts`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_iatt_uploader` FOREIGN KEY (`uploaded_by`) REFERENCES `users`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 3) Unit Onboarding Workflow tables (multi-assignee)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `unit_workflow_settings` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `step_number` INT UNSIGNED NOT NULL UNIQUE,
  `step_name` VARCHAR(160) NOT NULL,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `unit_workflow_settings_users` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `setting_id` INT UNSIGNED NOT NULL,
  `user_id` INT UNSIGNED NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_setting_user` (`setting_id`,`user_id`),
  CONSTRAINT `fk_uws_u_setting` FOREIGN KEY (`setting_id`) REFERENCES `unit_workflow_settings`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_uws_u_user` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `unit_onboarding_requests` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `request_code` VARCHAR(40) NOT NULL UNIQUE,
  `contract_id` INT UNSIGNED DEFAULT NULL COMMENT 'ربط اختياري بعقد مستثمر',
  `unit_name` VARCHAR(200) NOT NULL,
  `notes` TEXT DEFAULT NULL,
  `current_step_index` INT UNSIGNED NOT NULL DEFAULT 1,
  `status` ENUM('in_progress','completed','on_hold') NOT NULL DEFAULT 'in_progress',
  `created_by` INT UNSIGNED NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `completed_at` TIMESTAMP NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_contract` (`contract_id`),
  KEY `idx_status` (`status`),
  CONSTRAINT `fk_uor_contract` FOREIGN KEY (`contract_id`) REFERENCES `investor_contracts`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_uor_creator` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `unit_workflow_steps` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `onboarding_id` INT UNSIGNED NOT NULL,
  `step_order` INT UNSIGNED NOT NULL,
  `step_name` VARCHAR(160) NOT NULL,
  `status` ENUM('pending','active','completed') NOT NULL DEFAULT 'pending',
  `completed_at` TIMESTAMP NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_onb_step` (`onboarding_id`,`step_order`),
  CONSTRAINT `fk_uws_onb` FOREIGN KEY (`onboarding_id`) REFERENCES `unit_onboarding_requests`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `unit_step_assignees` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `step_id` INT UNSIGNED NOT NULL,
  `user_id` INT UNSIGNED NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_step_user` (`step_id`,`user_id`),
  CONSTRAINT `fk_usa_step` FOREIGN KEY (`step_id`) REFERENCES `unit_workflow_steps`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_usa_user` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `unit_step_comments` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `step_id` INT UNSIGNED NOT NULL,
  `user_id` INT UNSIGNED NOT NULL,
  `comment_text` TEXT NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_step` (`step_id`),
  CONSTRAINT `fk_usc_step` FOREIGN KEY (`step_id`) REFERENCES `unit_workflow_steps`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_usc_user` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `unit_step_attachments` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `step_id` INT UNSIGNED NOT NULL,
  `uploaded_by` INT UNSIGNED NOT NULL,
  `file_path` VARCHAR(500) NOT NULL,
  `file_name` VARCHAR(255) NOT NULL,
  `mime_type` VARCHAR(120) DEFAULT NULL,
  `file_size` INT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_step` (`step_id`),
  CONSTRAINT `fk_usat_step` FOREIGN KEY (`step_id`) REFERENCES `unit_workflow_steps`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_usat_user` FOREIGN KEY (`uploaded_by`) REFERENCES `users`(`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Seed 4 default onboarding stages
INSERT IGNORE INTO `unit_workflow_settings` (`step_number`,`step_name`) VALUES
(1, 'استلام الوحدة'),
(2, 'التأثيث والتجهيز'),
(3, 'الترخيص والتشريعات'),
(4, 'جاهزة للحجز');

-- Seed default assignees (admin id=1) for existing stages
INSERT IGNORE INTO `unit_workflow_settings_users` (`setting_id`, `user_id`)
SELECT s.id, 1 FROM `unit_workflow_settings` s;
