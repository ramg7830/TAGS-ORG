-- TAGS • SQLite 3.38+. Run once on an empty database.
-- Enable foreign keys on EVERY connection, before starting a transaction.
PRAGMA foreign_keys = ON;
BEGIN;

CREATE TABLE addresses (
    id       INTEGER PRIMARY KEY,
    street1  TEXT NOT NULL CHECK (trim(street1) <> ''),
    street2  TEXT,
    city     TEXT NOT NULL,
    county   TEXT,
    zip      TEXT NOT NULL,
    state    TEXT NOT NULL,
    country  TEXT NOT NULL DEFAULT 'US'
) STRICT;

-- A person may participate without an account, a role or a membership.
CREATE TABLE users (
    id          INTEGER PRIMARY KEY,
    first_name  TEXT NOT NULL CHECK (trim(first_name) <> ''),
    last_name   TEXT NOT NULL CHECK (trim(last_name) <> ''),
    gender      TEXT,
    phone       TEXT,
    email       TEXT COLLATE NOCASE,
    dob         TEXT CHECK (dob IS date(dob, '+0 days')),
    address_id  INTEGER REFERENCES addresses(id),
    CHECK (coalesce(trim(phone), '') <> '' OR coalesce(trim(email), '') <> '')
) STRICT;
CREATE INDEX users_email ON users(email);
CREATE INDEX users_phone ON users(phone);
CREATE INDEX users_address ON users(address_id);

CREATE TABLE roles (
    id    INTEGER PRIMARY KEY,
    name  TEXT NOT NULL COLLATE NOCASE UNIQUE
) STRICT;
INSERT INTO roles (name) VALUES ('Member'), ('Volunteer'), ('Trustee'), ('Admin');

CREATE TABLE user_roles (
    user_id  INTEGER NOT NULL REFERENCES users(id),
    role_id  INTEGER NOT NULL REFERENCES roles(id),
    PRIMARY KEY (user_id, role_id)
) STRICT;
CREATE INDEX user_roles_by_role ON user_roles(role_id);

-- One row per annual renewal or lifetime purchase, held by the primary contact.
CREATE TABLE memberships (
    id                INTEGER PRIMARY KEY,
    user_id           INTEGER NOT NULL REFERENCES users(id),
    membership_type   TEXT NOT NULL CHECK (membership_type IN ('family_annual', 'life')),
    membership_year   INTEGER NOT NULL CHECK (membership_year BETWEEN 1 AND 9999),
    amount_due_cents  INTEGER NOT NULL CHECK (amount_due_cents >= 0),
    status            TEXT NOT NULL DEFAULT 'pending'
                      CHECK (status IN ('pending', 'approved', 'cancelled')),
    comments          TEXT
) STRICT;
CREATE UNIQUE INDEX one_annual_per_year ON memberships(user_id, membership_year)
    WHERE membership_type = 'family_annual' AND status <> 'cancelled';
CREATE UNIQUE INDEX one_life_per_user ON memberships(user_id)
    WHERE membership_type = 'life' AND status <> 'cancelled';
CREATE INDEX memberships_by_user ON memberships(user_id, membership_year);

-- A transaction is one payment attempt. Only settled funds count toward dues.
CREATE TABLE membership_payments (
    id              INTEGER PRIMARY KEY,
    membership_id   INTEGER NOT NULL REFERENCES memberships(id),
    transaction_id  TEXT NOT NULL UNIQUE CHECK (trim(transaction_id) <> ''),
    amount_cents    INTEGER NOT NULL CHECK (amount_cents > 0),
    payment_type    TEXT NOT NULL CHECK (trim(payment_type) <> ''),
    status          TEXT NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'settled', 'failed', 'refunded')),
    created_at      TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;
CREATE INDEX payments_by_membership ON membership_payments(membership_id, status);

-- Event types recur. Each event is one actual occurrence on a local date.
CREATE TABLE event_types (
    id    INTEGER PRIMARY KEY,
    name  TEXT NOT NULL COLLATE NOCASE UNIQUE CHECK (trim(name) <> '')
) STRICT;
INSERT INTO event_types (name) VALUES ('Bathukamma'), ('Bonalu'), ('Formation Day');

CREATE TABLE events (
    id             INTEGER PRIMARY KEY,
    event_type_id  INTEGER NOT NULL REFERENCES event_types(id),
    event_date     TEXT NOT NULL CHECK (event_date IS date(event_date, '+0 days')),
    venue          TEXT,
    event_year     INTEGER GENERATED ALWAYS AS (CAST(substr(event_date, 1, 4) AS INTEGER)) VIRTUAL
) STRICT;
CREATE INDEX events_by_type_date ON events(event_type_id, event_date);
CREATE INDEX events_by_year ON events(event_year);

CREATE TABLE event_volunteer_groups (
    id        INTEGER PRIMARY KEY,
    event_id  INTEGER NOT NULL REFERENCES events(id),
    name      TEXT NOT NULL COLLATE NOCASE CHECK (name = trim(name) AND name <> ''),
    UNIQUE (event_id, name)
) STRICT;

-- The group determines the event, preventing cross-event assignments.
CREATE TABLE volunteers (
    user_id                   INTEGER NOT NULL REFERENCES users(id),
    event_volunteer_group_id  INTEGER NOT NULL REFERENCES event_volunteer_groups(id),
    comments                  TEXT,
    PRIMARY KEY (user_id, event_volunteer_group_id)
) STRICT;
CREATE INDEX volunteers_by_group ON volunteers(event_volunteer_group_id);

CREATE TABLE contributions (
    id            INTEGER PRIMARY KEY,
    user_id       INTEGER NOT NULL REFERENCES users(id),
    event_id      INTEGER NOT NULL REFERENCES events(id),
    amount_cents  INTEGER NOT NULL CHECK (amount_cents > 0),
    received_on   TEXT NOT NULL DEFAULT CURRENT_DATE
                  CHECK (received_on IS date(received_on, '+0 days')),
    comments      TEXT
) STRICT;
CREATE INDEX contributions_by_event ON contributions(event_id, user_id);
CREATE INDEX contributions_by_user ON contributions(user_id);

CREATE TABLE event_rsvps (
    event_id             INTEGER NOT NULL REFERENCES events(id),
    user_id              INTEGER NOT NULL REFERENCES users(id),
    bringing_bathukamma  INTEGER CHECK (bringing_bathukamma IN (0, 1)),
    attendee_count       INTEGER NOT NULL CHECK (attendee_count >= 0),
    comments             TEXT,
    PRIMARY KEY (event_id, user_id),
    CHECK (attendee_count > 0 OR bringing_bathukamma IS NOT 1)
) STRICT;
CREATE INDEX rsvps_by_user ON event_rsvps(user_id);

-- Current date uses SQLite's UTC clock. Unknown DOB gives NULL age.
CREATE VIEW user_profiles AS
SELECT u.*,
       CAST(strftime('%Y', 'now') AS INTEGER) - CAST(substr(dob, 1, 4) AS INTEGER)
       - (strftime('%m-%d', 'now') < substr(dob, 6, 5)) AS age
FROM users AS u;

CREATE VIEW membership_summary AS
WITH totals AS (
    SELECT membership_id, sum(amount_cents) AS paid_cents
    FROM membership_payments WHERE status = 'settled'
    GROUP BY membership_id
), balances AS (
    SELECT m.*, coalesce(t.paid_cents, 0) AS paid_cents,
           coalesce(t.paid_cents, 0) >= m.amount_due_cents AS paid,
           CAST(strftime('%Y', 'now') AS INTEGER) AS current_year
    FROM memberships AS m
    LEFT JOIN totals AS t ON t.membership_id = m.id
)
SELECT id, user_id, membership_type, membership_year, status, amount_due_cents,
       paid_cents, paid, comments,
       (status = 'approved' AND paid AND
         (membership_year = current_year OR
          (membership_type = 'life' AND membership_year < current_year))) AS is_active
FROM balances;

-- Current contact information is joined only for authorized roster/report queries.
CREATE VIEW volunteer_roster AS
SELECT g.event_id, e.event_year, v.event_volunteer_group_id, g.name AS group_name,
       v.user_id, u.first_name, u.last_name, u.phone, u.email, v.comments
FROM volunteers AS v
JOIN event_volunteer_groups AS g ON g.id = v.event_volunteer_group_id
JOIN events AS e ON e.id = g.event_id
JOIN users AS u ON u.id = v.user_id;

CREATE VIEW contribution_report AS
SELECT c.id, c.event_id, e.event_year, c.user_id, u.first_name, u.last_name,
       u.phone, u.email, c.amount_cents, c.received_on, c.comments
FROM contributions AS c
JOIN events AS e ON e.id = c.event_id
JOIN users AS u ON u.id = c.user_id;

CREATE VIEW rsvp_roster AS
SELECT r.event_id, e.event_year, r.user_id, u.first_name, u.last_name,
       u.phone, u.email, r.bringing_bathukamma, r.attendee_count, r.comments
FROM event_rsvps AS r
JOIN events AS e ON e.id = r.event_id
JOIN users AS u ON u.id = r.user_id;

-- BEGIN authentication
-- UTC Unix seconds. Registration starts without a password. The verified
-- mailbox owner sets the password when completing registration.
CREATE TABLE user_accounts (
    user_id           INTEGER PRIMARY KEY REFERENCES users(id),
    login_email       TEXT NOT NULL COLLATE NOCASE UNIQUE
                      CHECK (login_email = trim(login_email) AND login_email <> ''),
    registered_at     INTEGER NOT NULL DEFAULT (unixepoch()),
    verified_at       INTEGER CHECK (verified_at >= registered_at),
    password_hash     TEXT CHECK (length(trim(password_hash)) > 0),
    disabled_at       INTEGER CHECK (disabled_at >= registered_at),
    CHECK ((verified_at IS NULL) = (password_hash IS NULL))
) STRICT, WITHOUT ROWID;

-- Store only digests of random, purpose-specific links.
CREATE TABLE auth_tokens (
    id            INTEGER PRIMARY KEY,
    user_id       INTEGER NOT NULL REFERENCES user_accounts(user_id),
    purpose       TEXT NOT NULL CHECK (purpose IN ('verify_email', 'reset_password')),
    token_hash    BLOB NOT NULL UNIQUE CHECK (length(token_hash) = 32),
    issued_at     INTEGER NOT NULL DEFAULT (unixepoch()),
    expires_at    INTEGER NOT NULL CHECK (expires_at > issued_at),
    consumed_at   INTEGER CHECK (consumed_at >= issued_at AND consumed_at < expires_at),
    revoked_at    INTEGER CHECK (revoked_at >= issued_at),
    CHECK (consumed_at IS NULL OR revoked_at IS NULL)
) STRICT;
CREATE INDEX auth_tokens_by_account ON auth_tokens(user_id, purpose, expires_at);

CREATE TRIGGER guard_auth_token BEFORE UPDATE ON auth_tokens
WHEN OLD.consumed_at IS NOT NULL OR OLD.revoked_at IS NOT NULL
     OR NEW.user_id <> OLD.user_id OR NEW.purpose <> OLD.purpose
     OR NEW.token_hash <> OLD.token_hash OR NEW.issued_at <> OLD.issued_at
     OR NEW.expires_at <> OLD.expires_at
     OR (NEW.consumed_at IS NOT NULL AND NEW.consumed_at <> unixepoch())
BEGIN
    SELECT RAISE(ABORT, 'Invalid token update');
END;

-- A successful login creates a session. Unknown accounts can still log a failure.
CREATE TABLE login_failures (
    id            INTEGER PRIMARY KEY,
    user_id       INTEGER REFERENCES user_accounts(user_id),
    attempted_at  INTEGER NOT NULL DEFAULT (unixepoch()),
    reason        TEXT NOT NULL CHECK (reason IN
                  ('invalid_credentials', 'unverified', 'disabled', 'rate_limited')),
    user_agent    TEXT
) STRICT;
CREATE INDEX failures_by_account ON login_failures(user_id, attempted_at DESC);

CREATE TABLE login_sessions (
    id                    INTEGER PRIMARY KEY,
    user_id               INTEGER NOT NULL REFERENCES user_accounts(user_id),
    token_hash            BLOB NOT NULL UNIQUE CHECK (length(token_hash) = 32),
    started_at            INTEGER NOT NULL DEFAULT (unixepoch()),
    last_seen_at          INTEGER NOT NULL DEFAULT (unixepoch()) CHECK (last_seen_at >= started_at),
    idle_timeout_seconds  INTEGER NOT NULL CHECK (idle_timeout_seconds > 0),
    expires_at            INTEGER NOT NULL CHECK (expires_at > last_seen_at),
    ended_at              INTEGER CHECK (ended_at >= last_seen_at),
    end_reason            TEXT CHECK (end_reason IN
                          ('logout', 'revoked', 'password_changed', 'account_changed')),
    user_agent            TEXT,
    CHECK ((ended_at IS NULL) = (end_reason IS NULL))
) STRICT;
CREATE INDEX sessions_by_account ON login_sessions(user_id, started_at DESC);

CREATE TRIGGER require_verified_account BEFORE INSERT ON login_sessions
WHEN NOT EXISTS (
    SELECT 1 FROM user_accounts WHERE user_id = NEW.user_id
    AND disabled_at IS NULL AND verified_at <= NEW.started_at
    AND NEW.last_seen_at <= unixepoch()
)
BEGIN
    SELECT RAISE(ABORT, 'An enabled, verified account is required');
END;

-- A new login address must go through verification again.
CREATE TRIGGER require_email_reverification BEFORE UPDATE OF login_email ON user_accounts
WHEN NEW.login_email <> OLD.login_email AND NEW.verified_at IS NOT NULL
BEGIN
    SELECT RAISE(ABORT, 'Clear verification and password when changing login email');
END;

CREATE TRIGGER invalidate_account_access AFTER UPDATE ON user_accounts
WHEN NEW.password_hash IS NOT OLD.password_hash OR NEW.login_email <> OLD.login_email
     OR NEW.disabled_at IS NOT OLD.disabled_at
BEGIN
    UPDATE login_sessions SET ended_at = unixepoch(),
        end_reason = CASE WHEN NEW.disabled_at IS NOT OLD.disabled_at
                            OR NEW.login_email <> OLD.login_email
                          THEN 'account_changed' ELSE 'password_changed' END
    WHERE user_id = OLD.user_id AND ended_at IS NULL
      AND unixepoch() < min(expires_at, last_seen_at + idle_timeout_seconds);
    UPDATE auth_tokens SET revoked_at = unixepoch()
    WHERE user_id = OLD.user_id AND consumed_at IS NULL AND revoked_at IS NULL;
END;

-- Protect session history against a late heartbeat or logout after expiry.
CREATE TRIGGER prevent_session_reopening BEFORE UPDATE ON login_sessions
WHEN OLD.ended_at IS NOT NULL
     OR unixepoch() >= min(OLD.expires_at, OLD.last_seen_at + OLD.idle_timeout_seconds)
     OR NEW.last_seen_at < OLD.last_seen_at OR NEW.last_seen_at > unixepoch()
     OR NEW.user_id <> OLD.user_id OR NEW.started_at <> OLD.started_at
     OR NEW.expires_at <> OLD.expires_at OR NEW.idle_timeout_seconds <> OLD.idle_timeout_seconds
BEGIN
    SELECT RAISE(ABORT, 'Invalid session update');
END;

-- Neither reporting view exposes credentials or token hashes.
CREATE VIEW session_history AS
WITH timeline AS (
    SELECT id, user_id, started_at, last_seen_at, ended_at, end_reason, user_agent,
           min(expires_at, last_seen_at + idle_timeout_seconds) AS deadline
    FROM login_sessions
)
SELECT id AS session_id, user_id, started_at, last_seen_at, deadline, user_agent,
       CASE WHEN ended_at IS NOT NULL THEN ended_at
            WHEN deadline <= unixepoch() THEN deadline END AS finished_at,
       CASE WHEN ended_at IS NOT NULL THEN end_reason
            WHEN deadline <= unixepoch() THEN 'expired'
            ELSE 'active' END AS status
FROM timeline;

CREATE VIEW login_history AS
SELECT user_id, started_at AS attempted_at, 'success' AS outcome,
       NULL AS failure_reason, id AS session_id, user_agent
FROM login_sessions
UNION ALL
SELECT user_id, attempted_at, 'failed', reason, NULL, user_agent
FROM login_failures;
-- END authentication

COMMIT;
