-- =====================================================================
-- RAF - Procurement Module Migration
-- شغّل هذا الملف مرة واحدة على قاعدة بيانات راف الموجودة لإضافة وحدة المشتريات.
-- =====================================================================

SET NAMES utf8mb4;

-- ---------------------------------------------------------------------
-- Table: purchase_requests (طلبات الشراء)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `purchase_requests` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `request_code` VARCHAR(40) NOT NULL UNIQUE COMMENT 'رقم الطلب - يُولّد تلقائياً PR-YYYY-####',
  `title` VARCHAR(255) NOT NULL,
  `description` TEXT DEFAULT NULL,
  `estimated_cost` DECIMAL(12,2) DEFAULT NULL,
  `created_by` INT UNSIGNED NOT NULL,
  `current_step_index` INT UNSIGNED NOT NULL DEFAULT 1 COMMENT 'المرحلة الحالية النشطة',
  `status` ENUM('draft','in_progress','completed','rejected','returned') NOT NULL DEFAULT 'in_progress',
  `completed_at` TIMESTAMP NULL DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_status` (`status`),
  KEY `idx_creator` (`created_by`),
  CONSTRAINT `fk_purchase_creator` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Table: purchase_workflow_steps (مراحل المسار)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `purchase_workflow_steps` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `purchase_id` INT UNSIGNED NOT NULL,
  `step_order` INT UNSIGNED NOT NULL,
  `step_name` VARCHAR(160) NOT NULL COMMENT 'اسم المرحلة الظاهر للمستخدم',
  `assigned_to_user_id` INT UNSIGNED NOT NULL,
  `status` ENUM('pending','active','approved','rejected','returned') NOT NULL DEFAULT 'pending',
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `acted_at` TIMESTAMP NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_purchase_step` (`purchase_id`,`step_order`),
  KEY `idx_assignee` (`assigned_to_user_id`),
  KEY `idx_status` (`status`),
  CONSTRAINT `fk_pstep_purchase` FOREIGN KEY (`purchase_id`) REFERENCES `purchase_requests`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_pstep_user` FOREIGN KEY (`assigned_to_user_id`) REFERENCES `users`(`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Table: purchase_comments (التعليقات)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `purchase_comments` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `purchase_id` INT UNSIGNED NOT NULL,
  `step_id` INT UNSIGNED DEFAULT NULL,
  `user_id` INT UNSIGNED NOT NULL,
  `comment_text` TEXT NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_purchase` (`purchase_id`),
  KEY `idx_step` (`step_id`),
  CONSTRAINT `fk_pcom_purchase` FOREIGN KEY (`purchase_id`) REFERENCES `purchase_requests`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_pcom_step` FOREIGN KEY (`step_id`) REFERENCES `purchase_workflow_steps`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_pcom_user` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Table: purchase_attachments (المرفقات - فواتير/إيصالات/صور)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `purchase_attachments` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `purchase_id` INT UNSIGNED NOT NULL,
  `step_id` INT UNSIGNED DEFAULT NULL,
  `uploaded_by_user_id` INT UNSIGNED NOT NULL,
  `file_path` VARCHAR(500) NOT NULL COMMENT 'المسار النسبي داخل backend/uploads/purchases/',
  `file_name` VARCHAR(255) NOT NULL,
  `mime_type` VARCHAR(120) DEFAULT NULL,
  `file_size` INT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_purchase` (`purchase_id`),
  KEY `idx_step` (`step_id`),
  CONSTRAINT `fk_patt_purchase` FOREIGN KEY (`purchase_id`) REFERENCES `purchase_requests`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_patt_step` FOREIGN KEY (`step_id`) REFERENCES `purchase_workflow_steps`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_patt_user` FOREIGN KEY (`uploaded_by_user_id`) REFERENCES `users`(`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Register module + default permissions
-- ---------------------------------------------------------------------
INSERT IGNORE INTO `modules` (`slug`,`name_ar`,`name_en`,`icon`,`sort_order`)
VALUES ('purchases','المشتريات','Procurement','shopping-cart',9);

-- Get module id and add default permissions
INSERT INTO `permissions` (`role_id`,`module_id`,`level`)
SELECT r.id, m.id,
  CASE r.slug
    WHEN 'site_creator'    THEN 'edit'
    WHEN 'company_manager' THEN 'edit'
    WHEN 'dept_manager'    THEN 'action'
    WHEN 'employee'        THEN 'action'
    ELSE 'none'
  END
FROM `roles` r CROSS JOIN `modules` m
WHERE m.slug = 'purchases'
ON DUPLICATE KEY UPDATE level = VALUES(level);
