-- VTable societies event portal. All timestamps are stored in UTC.

CREATE TABLE societies (
  id            CHAR(36)     NOT NULL PRIMARY KEY,
  name          VARCHAR(120) NOT NULL,
  email         VARCHAR(190) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  active        TINYINT(1)   NOT NULL DEFAULT 1,
  failed_logins INT          NOT NULL DEFAULT 0,
  locked_until  DATETIME(3)  NULL,
  created_at    DATETIME(3)  NOT NULL,
  updated_at    DATETIME(3)  NOT NULL,
  UNIQUE KEY uq_societies_email (email),
  UNIQUE KEY uq_societies_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Step two of login: a one-time code emailed to the society address.
-- Only a hash of the code is stored.
CREATE TABLE login_challenges (
  id         CHAR(36)    NOT NULL PRIMARY KEY,
  society_id CHAR(36)    NOT NULL,
  code_hash  CHAR(64)    NOT NULL,
  attempts   INT         NOT NULL DEFAULT 0,
  expires_at DATETIME(3) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  KEY ix_challenges_society (society_id),
  KEY ix_challenges_expires (expires_at),
  CONSTRAINT fk_challenges_society FOREIGN KEY (society_id) REFERENCES societies (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Opaque bearer sessions. Only the SHA-256 of the token is stored.
CREATE TABLE sessions (
  token_hash   CHAR(64)    NOT NULL PRIMARY KEY,
  society_id   CHAR(36)    NOT NULL,
  expires_at   DATETIME(3) NOT NULL,
  created_at   DATETIME(3) NOT NULL,
  last_used_at DATETIME(3) NOT NULL,
  KEY ix_sessions_society (society_id),
  KEY ix_sessions_expires (expires_at),
  CONSTRAINT fk_sessions_society FOREIGN KEY (society_id) REFERENCES societies (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE events (
  id               CHAR(36)     NOT NULL PRIMARY KEY,
  society_id       CHAR(36)     NOT NULL,
  title            VARCHAR(160) NOT NULL,
  description      TEXT         NOT NULL,
  venue            VARCHAR(160) NOT NULL,
  starts_at        DATETIME(3)  NOT NULL,
  ends_at          DATETIME(3)  NULL,
  registration_url VARCHAR(500) NULL,
  poster_file      VARCHAR(80)  NULL,
  status           ENUM('published','cancelled') NOT NULL DEFAULT 'published',
  created_at       DATETIME(3)  NOT NULL,
  updated_at       DATETIME(3)  NOT NULL,
  KEY ix_events_starts (starts_at),
  KEY ix_events_society (society_id, starts_at),
  CONSTRAINT fk_events_society FOREIGN KEY (society_id) REFERENCES societies (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
