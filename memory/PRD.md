# RAF Enterprise Management System — PRD

## Original Problem
Build a full PHP 8.2 + MySQL + HTML/CSS/JS enterprise management system for Hostinger deployment. Arabic-first RTL. RAF brand (Taupe Bronze #8F7961, Gold #A68C6D, Charcoal #1E1E1E). Modules: RBAC with 4 permission levels, sequential task workflows, HR (employees + documents + expiry counters), Excel import.

## User Choices
- Tech stack: **PHP + MySQL + HTML/CSS/JS** (downloadable for Hostinger)
- Auth: JWT custom
- File storage: Directly in DB (LONGBLOB)
- Language: Arabic only (RTL)
- MVP scope: All modules

## Architecture
- **Backend**: PHP 8.2 REST API (PDO/MySQL), custom HS256 JWT, no external deps
- **Frontend**: Vanilla JS ES modules, IBM Plex Sans Arabic font
- **DB**: MySQL utf8mb4, 11 tables with FK constraints

## Implemented (2026-08-03)
- JWT auth with bcrypt passwords, install.php seeder
- Users, Roles, Departments CRUD
- Permission matrix (4 levels × 8 modules)
- Employees full CRUD + expiry counters (ID/passport/insurance/contract/probation/notice)
- Document upload/download from DB (LONGBLOB)
- Tasks with sequential workflow (approve/reject/return-to-previous)
- Excel/CSV import with preview + column auto-mapping
- Dashboard with KPIs, activity feed, bar charts
- Full RTL Arabic UI with RAF brand colors
- Ships as `/app/raf-hostinger/` + zip

## Files
- Backend: `/app/raf-hostinger/backend/`
- Frontend: `/app/raf-hostinger/frontend/`
- DB Schema: `/app/raf-hostinger/database/schema.sql`
- Zip: `/app/raf-hostinger.zip`

## Backlog (P1)
- Password reset flow
- Notification system (in-app bell)
- Task attachments (files on tasks)
- Reports/export module (PDF)
- Multi-language (English toggle)

## Test Credentials
- admin@raf.local / Raf@12345 (site_creator)
- manager@raf.local / Manager@12345 (company_manager)
