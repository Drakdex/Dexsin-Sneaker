-- =============================================================================
--  Migration 003 — live_chat  (DOWN / ROLLBACK)
--  File : database/migrations/003_live_chat.down.sql
--
--  ลบตารางแชททั้ง 3 ตาราง — ⚠ ประวัติแชททั้งหมดหายไป (สำรองด้วย --backup ก่อน)
--  ไม่กระทบตารางอื่น
--
-- @require-table chat_conversations
-- =============================================================================

DROP TABLE IF EXISTS chat_admin_presence;
DROP TABLE IF EXISTS chat_messages;
DROP TABLE IF EXISTS chat_conversations;
