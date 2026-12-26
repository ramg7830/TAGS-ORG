# TAGS database design

[Schema](schema.sql) · [Example records and reports](example.sql)

Use one profile per person and one event per dated celebration. For example, a person can volunteer for two Bathukamma groups, give twice, and RSVP for four people. That adds **one volunteer, four attendees, and the sum of both gifts** to the event report.

## Relationships

A profile may have an address and at most one login account. A failed login can have no matching account.

```mermaid
erDiagram
    addresses |o--o{ users : houses
    users ||--o| user_accounts : registers
    user_accounts ||--o{ auth_tokens : requests
    user_accounts |o--o{ login_failures : records
    user_accounts ||--o{ login_sessions : starts
    users ||--o{ user_roles : has
    roles ||--o{ user_roles : defines
    users ||--o{ memberships : holds
    memberships ||--o{ membership_payments : receives
    event_types ||--o{ events : categorizes
    events ||--o{ event_volunteer_groups : organizes
    event_volunteer_groups ||--o{ volunteers : assigns
    users ||--o{ volunteers : joins
    users ||--o{ contributions : gives
    events ||--o{ contributions : receives
    users ||--o{ event_rsvps : submits
    events ||--o{ event_rsvps : collects
```

## Where each item lives

| Item | What to store | How to use it |
| --- | --- | --- |
| Users | `users` has first and last name, gender, phone, email, DOB and optional address ID. | Require a phone or email. Read age from `user_profiles`. Unknown DOB gives unknown age. |
| Address | `addresses` has street lines 1 and 2, city, county, ZIP, state and country. | Family members can share an address. Text preserves leading zeros in ZIP codes. |
| Events | `event_types` holds Bathukamma, Bonalu and Formation Day. Each `events` row holds a type, date and optional venue. | Create a new event each year. All signups and gifts reference that occurrence. |
| Roles | `roles` holds Member, Volunteer, Trustee and Admin. `user_roles` links people to roles. | A trustee can also volunteer. Assign roles explicitly. Check current dues through `membership_summary` and event staffing through `volunteer_roster`. |
| Memberships | `memberships` stores user, plan, year, fee due, approval status and comments. `membership_payments` stores each transaction ID, amount, payment type, status and timestamp. | Read paid amount, `paid` and `is_active` from `membership_summary`. |
| Volunteers | `volunteers` stores user, group and comments. | A person can join several groups, once each. `volunteer_roster` adds contact details, event ID, year and group name. |
| Event volunteer groups | `event_volunteer_groups` stores event ID and group name. | Add Cooking, Park decoration or Food pickup per event. The group always identifies its event. |
| Contributions | `contributions` records each gift with user, event, amount, receipt date and comments. | `contribution_report` adds contact details and event year. Use `received_on` for the year funds arrived. |
| Event RSVP | `event_rsvps` stores event, user, bringing Bathukamma, attendee count and comments. | Update one RSVP per user per event. `rsvp_roster` adds contact details and year. |

## Registration, authentication and session history

| Table | Purpose |
| --- | --- |
| `user_accounts` | One optional email and password login per profile. Stores a unique sign-in email, registration and verification times, a password hash and an optional disablement time. |
| `auth_tokens` | One-time email verification and password reset links. Records the token digest, purpose, issue time, deadline and consumption or revocation time. |
| `login_failures` | Failed attempt time, internal reason, optional user agent and account ID when known. |
| `login_sessions` | One row per successful sign-in, including the token digest, login time, last activity, idle timeout, absolute expiry, user agent and logout or revocation details. |

Authentication timestamps are UTC Unix seconds. Use `datetime(started_at, 'unixepoch')` for display. The `login_history` view combines successes and failures. The `session_history` view reports each session's status and finish time, including automatic expiry. Neither view returns token digests or password hashes.

### Server responsibilities

1. **Register.** Validate and normalize the sign-in email before insertion. SQLite NOCASE handles ASCII case differences. Create a new profile or verify the right to claim an existing one independently. Shared contact email alone cannot prove ownership. Registration grants no roles.
2. **Verify or reset.** Generate a random single-use link and store its 32-byte SHA-256 digest. Consume the link with the query below inside a transaction. Require exactly one returned user ID. Check that this account is enabled and in the expected verification state, then set its password hash and, for registration, verification time. Roll back if either step fails. Use an established Argon2id library to create and verify salted password hashes. [OWASP password storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) · [OWASP reset links](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html)
3. **Sign in.** Rate-limit attempts, verify the password and check account status on the server. Record unsuccessful attempts with a generic response to the client. On success generate a fresh random session token and insert its digest. Deliver the original token in a Secure, HttpOnly, SameSite cookie over HTTPS. [OWASP authentication](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html) · [OWASP session management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)
4. **Check each request.** Use the second query below to refresh only a valid session. Require a returned row, then check roles for the requested action. Use the returned user ID to scope personal history. Keep failure details internal and set a retention policy for history and user agents.
5. **End access.** On logout set `ended_at = unixepoch()` and `end_reason = 'logout'` for the authenticated session and clear the cookie. Use `revoked` for an administrative sign-out. Changing the password, disabling an account or changing its email ends active sessions and revokes outstanding links. An email change requires clearing the password and verification timestamp in the same update and verifying the new address.

```sql
-- Bind the expected purpose from the server endpoint and the digest as a BLOB.
UPDATE auth_tokens SET consumed_at = unixepoch()
WHERE token_hash = :digest AND purpose = :expected_purpose
  AND consumed_at IS NULL AND revoked_at IS NULL
  AND issued_at <= unixepoch() AND expires_at > unixepoch()
RETURNING user_id;
```

```sql
-- Bind the digest of the presented session cookie.
UPDATE login_sessions SET last_seen_at = unixepoch()
WHERE token_hash = :digest AND ended_at IS NULL
  AND min(expires_at, last_seen_at + idle_timeout_seconds) > unixepoch()
  AND user_id IN (SELECT user_id FROM user_accounts
                  WHERE verified_at IS NOT NULL AND disabled_at IS NULL)
RETURNING id, user_id;
```

## Business rules to confirm

- **Participation** — A guest can have a profile without a login or membership. People may share phone numbers and email addresses. Reuse a confirmed user ID for repeat visits. Reports show current contact details, so an edit applies to past rosters too.
- **Membership coverage** — Family Annual covers one calendar year under a primary contact. Life Member starts in the recorded year and continues indefinitely. The design tracks the purchaser only. A separate list of covered relatives would require another link table. A person may upgrade to Life during an annual term. Count distinct users when reporting active holders.
- **Money** — Store USD in whole cents, so $50 is `5000`. Set the fee on each membership to preserve historical pricing. Use a unique receipt number for offline payments. A settled payment counts toward dues. Pending, failed and fully refunded transactions count as zero. For a partial refund, the model would need an additional refund amount or refund record.
- **Membership state** — A balance is paid once settled funds cover the fee, including a zero fee. Active means approved, paid and within the covered year or lifetime term. A cancellation ends coverage independently of payment status. Each user can have one uncancelled annual membership per year and one uncancelled lifetime membership.
- **RSVP** — The count includes the respondent. Zero means declined. Bringing Bathukamma is 1 for yes, 0 for no and NULL for unanswered or inapplicable. A declined RSVP cannot answer yes.
- **Dates** — Use YYYY-MM-DD local event dates. SQLite's current date defaults to UTC for age, membership year and receipt date. Pass an explicit receipt date and calculate today's date in the API for St. Louis reporting at midnight or year-end.

## Try the design

Run this from the project root with SQLite 3.38 or newer. It uses fictional data in memory and leaves no database file behind.

```sh
sqlite3 -bail -header -column :memory: ".read database/schema.sql" ".read database/example.sql"
```

The example returns an active membership, two volunteer assignments and one event total with four attendees, one party bringing Bathukamma, one distinct volunteer and 4,000 cents contributed. It also shows registration, a failed login, a phone logout and a laptop session that remains active. The example uses dummy digests and a placeholder password hash.

If you already initialized the **original TAGS schema** at the path below, back it up and apply just the authentication section once. Skip this step for a fresh database.

```sh
{ echo 'PRAGMA foreign_keys = ON; BEGIN;'
  sed -n '/^-- BEGIN authentication$/,/^-- END authentication$/p' database/schema.sql
  echo 'COMMIT;'
} | sqlite3 -bail "$HOME/tags.sqlite"
```

To initialize a new empty local database outside the website directory, run the following command once.

```sh
sqlite3 -bail "$HOME/tags.sqlite" < database/schema.sql
```

The React site remains static. For live use, connect from a server-side API, enable `PRAGMA foreign_keys = ON` on every connection, validate submitted dates and contact details, and restrict role changes, payments and personal data to authorized users. The views are reporting conveniences and provide no access control.
