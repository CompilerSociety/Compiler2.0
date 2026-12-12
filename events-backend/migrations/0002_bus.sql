-- Daily bus schedules. The schedule itself is kept as the JSON the app reads
-- (MEDIUMTEXT works the same on MySQL and MariaDB).
CREATE TABLE bus_schedules (
  id            CHAR(36)    NOT NULL PRIMARY KEY,
  schedule_date DATE        NOT NULL,
  data          MEDIUMTEXT  NOT NULL,
  source        VARCHAR(20) NOT NULL,
  source_ref    VARCHAR(120) NULL,
  created_at    DATETIME(3) NOT NULL,
  KEY ix_bus_schedules_date (schedule_date, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One row per picture received, so WhatsApp retries are ignored and failures
-- can be reviewed. Only the last digits of the sender are kept.
CREATE TABLE bus_ingests (
  id          CHAR(36)     NOT NULL PRIMARY KEY,
  message_id  VARCHAR(190) NOT NULL,
  source      VARCHAR(20)  NOT NULL,
  sender_hint VARCHAR(20)  NULL,
  status      VARCHAR(12)  NOT NULL,
  error       VARCHAR(300) NULL,
  schedule_id CHAR(36)     NULL,
  created_at  DATETIME(3)  NOT NULL,
  updated_at  DATETIME(3)  NOT NULL,
  UNIQUE KEY uq_bus_ingests_message (message_id),
  KEY ix_bus_ingests_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
