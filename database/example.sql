-- Fictional records for a fresh, in-memory copy of schema.sql.
-- From the project root, run
-- sqlite3 -bail -header -column :memory: ".read database/schema.sql" ".read database/example.sql"
BEGIN;
INSERT INTO addresses (id, street1, city, county, state, zip)
VALUES (1, '123 Example Street', 'St. Louis', 'St. Louis', 'MO', '63101');
INSERT INTO users (id, first_name, last_name, email, address_id)
VALUES (1, 'Anu', 'Rao', 'anu@example.org', 1);
INSERT INTO user_roles (user_id, role_id)
SELECT 1, id FROM roles WHERE name IN ('Member', 'Volunteer');

INSERT INTO memberships (id, user_id, membership_type, membership_year, amount_due_cents, status)
VALUES (1, 1, 'family_annual', CAST(strftime('%Y', 'now') AS INTEGER), 5000, 'approved');
INSERT INTO membership_payments (membership_id, transaction_id, amount_cents, payment_type, status)
VALUES (1, 'demo-001', 5000, 'card', 'failed'),
       (1, 'demo-002', 5000, 'card', 'settled');

INSERT INTO events (id, event_type_id, event_date, venue)
SELECT 1, id, '2026-10-10', 'Example Park' FROM event_types WHERE name = 'Bathukamma';
INSERT INTO event_volunteer_groups (id, event_id, name)
VALUES (1, 1, 'Cooking'), (2, 1, 'Park decoration'), (3, 1, 'Food pickup');
INSERT INTO volunteers (user_id, event_volunteer_group_id) VALUES (1, 1), (1, 3);
INSERT INTO contributions (user_id, event_id, amount_cents, received_on)
VALUES (1, 1, 2500, '2026-09-01'), (1, 1, 1500, '2026-10-10');
INSERT INTO event_rsvps (event_id, user_id, attendee_count, bringing_bathukamma)
VALUES (1, 1, 4, 1);

SELECT user_id, membership_year, membership_type, amount_due_cents, paid_cents, paid, is_active
FROM membership_summary;

SELECT group_name, first_name, last_name, email, phone
FROM volunteer_roster WHERE event_id = 1 ORDER BY group_name, last_name;

-- Aggregate separately so multiple donations or assignments never multiply attendance.
WITH guests AS (
    SELECT event_id, sum(attendee_count) AS attendees,
           sum(bringing_bathukamma IS 1) AS parties_bringing_bathukamma
    FROM event_rsvps GROUP BY event_id
), gifts AS (
    SELECT event_id, sum(amount_cents) AS contributed_cents
    FROM contributions GROUP BY event_id
), helpers AS (
    SELECT event_id, count(DISTINCT user_id) AS volunteer_count
    FROM volunteer_roster GROUP BY event_id
)
SELECT t.name, e.event_date,
       coalesce(g.attendees, 0) AS attendees,
       coalesce(g.parties_bringing_bathukamma, 0) AS parties_bringing_bathukamma,
       coalesce(h.volunteer_count, 0) AS volunteers,
       coalesce(d.contributed_cents, 0) AS contributed_cents
FROM events AS e
JOIN event_types AS t ON t.id = e.event_type_id
LEFT JOIN guests AS g ON g.event_id = e.id
LEFT JOIN gifts AS d ON d.event_id = e.id
LEFT JOIN helpers AS h ON h.event_id = e.id
WHERE e.id = 1;

-- Demonstrate registration and login history. All hashes below are dummy data.
INSERT INTO user_accounts (user_id, login_email) VALUES (1, 'anu@example.org');
INSERT INTO auth_tokens (user_id, purpose, token_hash, expires_at)
VALUES (1, 'verify_email', zeroblob(32), unixepoch() + 900);

-- Simulate presenting the matching link. A real API binds the presented digest
-- and must require one returned user ID before continuing this transaction.
UPDATE auth_tokens SET consumed_at = unixepoch()
WHERE token_hash = zeroblob(32)
  AND purpose = 'verify_email' AND consumed_at IS NULL AND revoked_at IS NULL
  AND expires_at > unixepoch() RETURNING user_id;
UPDATE user_accounts SET verified_at = unixepoch(), password_hash = 'demo-only-placeholder'
WHERE user_id = 1 AND verified_at IS NULL AND disabled_at IS NULL;

INSERT INTO login_failures (user_id, reason) VALUES (1, 'invalid_credentials');
INSERT INTO login_sessions (id, user_id, token_hash, idle_timeout_seconds, expires_at, user_agent)
VALUES (1, 1, randomblob(32), 1800, unixepoch() + 28800, 'Demo phone'),
       (2, 1, randomblob(32), 1800, unixepoch() + 28800, 'Demo laptop');
UPDATE login_sessions SET ended_at = unixepoch(), end_reason = 'logout'
WHERE id = 1 AND user_id = 1 AND ended_at IS NULL;

SELECT user_id, datetime(attempted_at, 'unixepoch') AS login_utc, outcome, failure_reason,
       session_id FROM login_history WHERE user_id = 1 ORDER BY attempted_at, session_id;
SELECT session_id, user_agent, status, datetime(finished_at, 'unixepoch') AS finished_utc
FROM session_history WHERE user_id = 1 ORDER BY session_id;
ROLLBACK;
