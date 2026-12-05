-- =============================================================================
--  Migration 003 — live_chat  (UP)
--  File : database/migrations/003_live_chat.up.sql
--
--  Phase 13 Customer Support Live Chat — เพิ่มตารางใหม่ 3 ตาราง ไม่แก้ตาราง/ข้อมูลเดิม
--    chat_conversations · chat_messages · chat_admin_presence
--
-- @require-table users
-- @forbid-table chat_conversations
-- =============================================================================

-- แชทกับร้าน (Phase 13 Live Chat) — ลูกค้า 1 คน = 1 ห้อง (สมาชิกผูก user_id · Guest ผูก hash ของ token ใน cookie dx_chat)
-- สถานะ: unanswered (รอร้านตอบ) → active (ร้านตอบแล้ว) → closed (ปิดเรื่อง) · ลูกค้าพิมพ์หลังปิด = unanswered อีกครั้ง
-- อ่านแล้ว: เก็บ id ข้อความล่าสุดที่แต่ละฝั่งอ่าน · จำนวนยังไม่อ่านคิดจากข้อความที่ id มากกว่านั้น
CREATE TABLE chat_conversations (
  id                    INT UNSIGNED    NOT NULL AUTO_INCREMENT,
  user_id               INT UNSIGNED    NULL COMMENT 'NULL = Guest',
  guest_name            VARCHAR(150)    NULL,
  guest_email           VARCHAR(191)    NULL,
  guest_token_hash      CHAR(64)        NULL COMMENT 'SHA-256 ของ token ใน cookie dx_chat (ไม่เก็บ token จริง)',
  status                ENUM('unanswered','active','closed') NOT NULL DEFAULT 'unanswered',
  customer_last_read_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
  admin_last_read_id    BIGINT UNSIGNED NOT NULL DEFAULT 0,
  last_message_at       DATETIME        NULL,
  closed_by             INT UNSIGNED    NULL,
  closed_at             DATETIME        NULL,
  ip_address            VARCHAR(45)     NULL,
  created_at            DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at            DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_chat_conv_user (user_id),
  UNIQUE KEY uq_chat_conv_guest (guest_token_hash),
  KEY idx_chat_conv_status (status, last_message_at),
  CONSTRAINT fk_chat_conv_user   FOREIGN KEY (user_id)   REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_chat_conv_closer FOREIGN KEY (closed_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE chat_messages (
  id               BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  conversation_id  INT UNSIGNED    NOT NULL,
  sender_type      ENUM('customer','admin') NOT NULL,
  sender_id        INT UNSIGNED    NULL COMMENT 'ผู้ดูแลที่ตอบ (ฝั่งลูกค้าเห็นเป็น DEXSIN Support)',
  body             VARCHAR(1000)   NOT NULL,
  client_msg_id    VARCHAR(36)     NULL COMMENT 'กันข้อความซ้ำเมื่อส่งซ้ำตอนเน็ตหลุด',
  created_at       DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_chat_msg_client (conversation_id, client_msg_id),
  KEY idx_chat_msg_conv (conversation_id, id),
  CONSTRAINT fk_chat_msg_conv   FOREIGN KEY (conversation_id) REFERENCES chat_conversations (id) ON DELETE CASCADE,
  CONSTRAINT fk_chat_msg_sender FOREIGN KEY (sender_id)       REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ผู้ดูแลออนไลน์ = เปิดหน้า Live Chat ภายใน 60 วินาทีล่าสุด (ใช้ได้ทั้งเครื่องที่รันค้างและ Vercel)
CREATE TABLE chat_admin_presence (
  admin_id      INT UNSIGNED NOT NULL,
  last_seen_at  DATETIME     NOT NULL,
  PRIMARY KEY (admin_id),
  CONSTRAINT fk_chat_presence_admin FOREIGN KEY (admin_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
