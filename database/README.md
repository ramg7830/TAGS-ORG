# TAGS database design

[Base schema](migrations/0001_schema.sql) · [Community migration](migrations/0002_community.sql) · [Member IDs](migrations/0003_member_autofill.sql) · [Annual memberships](migrations/0004_annual_memberships.sql) · [Autofill sessions](migrations/0005_member_autofill_sessions.sql) · [Participation IDs](migrations/0006_participation_member_ids.sql) · [Trustees](migrations/0007_trustees.sql) · [Trustee photos](migrations/0008_trustee_photos.sql) · [Membership emails](migrations/0009_membership_emails.sql) · [Approval alerts](migrations/0010_approval_alerts.sql) · [Decline notifications](migrations/0011_decline_notifications.sql) · [Approval reason](migrations/0012_approval_reason.sql) · [Staff access](migrations/0013_staff_access.sql) · [Account portraits](migrations/0014_account_trustees.sql) · [Login challenges](migrations/0015_login_challenges.sql) · [Super-Admin](migrations/0016_super_admin.sql) · [Approved member IDs](migrations/0017_approved_member_ids.sql) · [Cash memberships](migrations/0018_cash_memberships.sql) · [Permanent deletion](migrations/0019_permanent_deletion.sql) · [Unique registrations](migrations/0020_unique_registrations.sql) · [Super-Admin password protection](migrations/0021_super_admin_password.sql) · [Example records and reports](example.sql)

Use one profile per person and one event per dated celebration. For example, a person can volunteer for two Bathukamma groups, give twice, and RSVP for four people. That adds **one volunteer, four attendees, and the sum of both gifts** to the event report.

## Relationships

A profile may have an address and at most one login account. A failed login can have no matching account.

```mermaid
erDiagram
    addresses |o--o{ users : houses
    users ||--o| user_accounts : administers
    user_accounts |o--o{ memberships : reviews
    user_accounts |o--o{ trustee_offices : assigns
    users ||--o{ contribution_pledges : pledges
    events |o--o{ contribution_pledges : supports
    user_accounts ||--o{ auth_tokens : requests
    user_accounts |o--o{ login_failures : records
    user_accounts ||--o{ login_sessions : starts
    user_accounts ||--o| staff_access : delegates
    users ||--o{ user_roles : has
    roles ||--o{ user_roles : defines
    users ||--o{ memberships : holds
    users ||--o| member_cards : identifies
    member_cards ||--o{ member_autofill_sessions : authorizes
    addresses |o--o{ memberships : records
    memberships ||--o{ membership_family_members : covers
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
| Roles | `roles` holds Member, Volunteer, Trustee, Admin and Super-Admin. `user_roles` links people to roles. | A trustee can also volunteer. Assign roles explicitly. Check current dues through `membership_summary` and event staffing through `volunteer_roster`. |
| Memberships | `memberships` stores user, plan, year, fee due, approval status and comments. `membership_payments` stores each transaction ID, amount, payment type, status and timestamp. | Read paid amount, `paid` and `is_active` from `membership_summary`. |
| Volunteers | `volunteers` stores user, group and comments. | A person can join several groups, once each. `volunteer_roster` adds contact details, event ID, year and group name. |
| Event volunteer groups | `event_volunteer_groups` stores event ID and group name. | Add Cooking, Park decoration or Food pickup per event. The group always identifies its event. |
| Contributions | `contributions` records each gift with user, event, amount, receipt date and comments. | `contribution_report` adds contact details and event year. Use `received_on` for the year funds arrived. |
| Event RSVP | `event_rsvps` stores event, user, bringing Bathukamma, attendee count and comments. | Store one RSVP per user per event. `rsvp_roster` adds contact details and year. |

## Registration, authentication and session history

| Table | Purpose |
| --- | --- |
| `user_accounts` | One optional portal credential per profile. Stores a unique sign-in email, registration and verification times, a versioned verifier in `password_hash` and an optional disablement time. |
| `auth_tokens` | Stores password reset links as digests. Records the token digest, purpose, issue time, deadline and consumption or revocation time. |
| `login_failures` | Failed attempt time, internal reason, optional user agent and account ID when known. |
| `login_sessions` | One row per successful sign-in, including the token digest, login time, last activity, idle timeout, absolute expiry, user agent and logout or revocation details. |

Authentication timestamps are UTC Unix seconds. Use `datetime(started_at, 'unixepoch')` for display. The `login_history` view combines successes and failures. The `session_history` view reports each session's status and finish time, including automatic expiry. Neither view returns token digests or password hashes.

### Administrator access

The operator checks the identity of each administrator before provisioning. The email is the login identifier. No self-registration or automatic email verification is enabled. Public forms cannot grant a role or change a profile. Each administrator role is independent of committee office and membership approval.

From the project root, select `--local` for a development account or `--remote` for the Cloudflare database. Use the intended admin address in place of the example. Run only the command for the action you intend.

```sh
npm run admin -- --local create admin@example.org
npm run admin -- --local rotate admin@example.org
npm run admin -- --local disable admin@example.org
```

Create and rotate save a new 256-bit random key to a mode 0600 file under `~/.config/tags-org/`. Import it into a password manager and remove the file. Rotation re-enables a disabled ordinary Admin. The command refuses to rotate a Super-Admin key, even if the account also has the Admin role. Never use a human-chosen password with this verifier. The database stores SHA-256 digests of random keys and random session tokens. Key rotation, account disablement, and removal of the Admin role revoke active sessions. Session cookies use Secure, HttpOnly and SameSite=Strict. Sessions expire after 30 minutes of inactivity or eight hours total.

### Delegated access

Migration 0013 adds `staff_access` for non-admin sign-ins. Each account has an independent JSON map of feature keys to arrays of `READ`, `WRITE` and `DELETE`. For example, `{"events":["WRITE"],"rsvps":["READ"]}` lets a user add events and see RSVPs. The Worker validates the keys against [the feature list](../src/content/permissions.js) and authorizes operations using the current account on every request. Permanent deletion of memberships, events and signups requires the Super-Admin role even when a feature has a DELETE grant. The separate User access tab is available only to administrators.

Migration 0016 grants Super-Admin to the verified `tags.stl@gmail.com` login and ends its sessions. It keeps the existing Admin role for compatibility during rollout. Super-Admin takes precedence. For a fresh database, the operator creation command assigns Super-Admin to this address and Admin to others. The API cannot assign Super-Admin or modify a Super-Admin account.

Only Super-Admins may change DELETE grants, revoke all access, delete accounts or grant and remove Admin. Promotion keeps the staff permission map for demotion. Admins provisioned without a map start with an empty one. Role changes invalidate active sessions and increment the revision. Deleting a sign-in removes staff access and the Admin role, clears the key and disables the login. It frees the address for a new sign-in and keeps the original ID for historical references.

A revision guards against stale changes. Saving a new map, including an empty map to revoke access, or replacing a password ends active sessions. The dashboard omits private data for features without READ. Public trustee names and officer assignments are also available for actions on the public team. A signup reader without Events READ gets a picker containing only published event IDs, names and dates. See [the permission table](../README.md#staff-sign-ins-and-permissions).

The Worker emails a 24-hour random temporary password and setup link through Resend before activating the credential. A delivery failure leaves the original credential in place. The setup page requires the temporary password and sign-in email. The operator CLI continues to provision bootstrap keys separately. Password changes replace both kinds of initial credentials with a salted PBKDF2-HMAC-SHA-256 verifier using 600,000 iterations and a random 16-byte salt.

Migration 0021 preserves existing credentials, revokes outstanding Super-Admin reset links and blocks updates to Super-Admin password hashes. The Worker checks the role before creating a reset token and again when saving any password. Super-Admins cannot change their own password or complete temporary password setup. Provision the permanent key before granting this role.

Forgot-password requests run in the background and return the same response for unknown, disabled, Super-Admin and eligible addresses. The Worker limits requests by IP and reserves one email per eligible account per minute. Only the SHA-256 digest of the 32-byte random reset token is stored in `auth_tokens`. The emailed link carries the token in a URL fragment that the app clears on opening. When the password changes, the existing `invalidate_account_access` trigger revokes all outstanding tokens and ends active sessions in the same statement.

Migration 0014 links existing sign-ins by exact normalized trustee name, excluding the shared TAGS address. The nullable `user_accounts.trustee_id` points to the public roster. The dashboard sends the current versioned photo URL only when the linked trustee is active and has a photo. The link has no effect on login rights, permissions or session lifetime.

Migration 0015 adds `login_challenges`. Each record contains the SHA-256 digest of a random 32-byte HttpOnly cookie and a 90-second deadline. New challenges clean up expired rows. The Worker consumes an unexpired challenge atomically before decryption. The Web Crypto RSA-OAEP label binds the encrypted key to the challenge, the normalized email and the login operation. Neither the private encryption key nor the submitted sign-in key is stored in the challenge table. A second login attempt in the same browser replaces the challenge cookie. Retry with a fresh challenge if it expires.

Use the [Worker entry point](../worker/index.js) for route definitions. The public catalog and active trustee portraits are readable without signing in. Send JSON writes from the same origin with `X-TAGS-Request: 1`. The request body limit is 16 KiB. Trustee creation and photo upload accept up to 140,000 bytes to accommodate a base64 JPEG. The rate limit bindings allow 8 challenge requests, 8 login attempts and 30 public submissions per minute per client IP per Cloudflare location. These limits are best effort. Watch for shared networks at events. Review retention of contact details and login history with TAGS before collecting real submissions.

| Route | Purpose |
| --- | --- |
| GET /api/trustees/:id/photo/:version.jpg | Current public JPEG for an active trustee. Earlier versions and removed photos return 404 at the origin. Browsers may cache the previous URL for up to one hour. |
| GET /api/community | Published events from today onward, open groups, active trustees and current public offices |
| POST /api/memberships | Supply plan (`family_annual` or `single_annual`), age, gender and primary contact details. Use `paymentMethod` of `zelle` (default) with a required `transactionId`, or `cash` with an optional `cashEvent` name up to 120 characters. The optional year must be the current or next year in St. Louis. It defaults to the current year. Family Annual accepts up to three additional `familyMembers` with firstName, lastName, age and gender. An optional address object holds street1, street2, city, county, state, zip and country. The Worker records 5,000 cents for Family Annual or 2,500 cents for Single Annual. The Zelle reference and approval do not mark the fee paid. |
| POST /api/renewals/lookup | Supply the short `memberId`, numeric `year` and private `invite` from the renewal email. Returns only name, phone, email, previously approved plan and selected year. No autofill or admin session is created. |
| POST /api/renewals | Verifies the same fields again. Accepts a plan, age, gender, family, payment and optional comments. Creates a pending linked application for the existing contact through the same renewal function as the admin form. Contact and address overrides are ignored. |
| POST /api/member-lookup | For `volunteers`, `rsvps` and `pledges` send `kind` and one ID, email or phone in `memberId`. Outside a matching session, send a second distinct detail in `memberContact`. Repeat the same fields on submission. A full code still works by itself. The API supports address lookup for kind=memberships. The registration screen uses manual entry and does not call this endpoint. |
| POST /api/member-forget | Expire the autofill cookie and revoke its session. |
| POST /api/admin/memberships/:id/reissue | Replace the private autofill code for a verified applicant after approval. The admin receives the new full value once. |
| POST /api/rsvps | First RSVP per matching contact and open event, including 1–100 guests and an optional Bathukamma answer |
| POST /api/volunteers | Send an array of distinct open `groupIds` for one event or a single `groupId`. One signup per matching contact per group. |
| POST /api/pledges | Event or general pledge in USD. The request UUID prevents duplicate retries. Pledges are separate from funds received. |
| POST /api/login/challenge | Send `{}` to receive the nonce and RSA public JWK, plus a short-lived, HttpOnly challenge cookie. |
| POST /api/login | Send `email` and the Base64 ciphertext `encryptedKey` with the challenge cookie. Use [the browser encryption helper](../src/login.js). A valid temporary password returns `mustChangePassword` without a session. Plaintext credentials are rejected. |
| POST /api/password/setup | Submit the email, encrypted temporary password and encrypted new password. |
| POST /api/admin/password | Requires a session, the matching email, encrypted current password and encrypted new password. |
| POST /api/password/forgot | Send `email` to request a 30-minute single-use link. Returns 202 when email is configured. |
| POST /api/password/reset | Submit the encrypted link token and encrypted new password. The browser helper binds each encrypted field to its endpoint and a fresh challenge. |
| GET /api/admin/access | Both administrator roles. List staff with permissions and revision. Super-Admins also see Admin accounts. |
| POST /api/admin/access | Both administrator roles. Send `firstName`, `lastName`, `email` and `permissions`. Pass `trusteeId` to select an active trustee or omit it to match by full name. Emails the temporary password and setup link to the sign-in address and returns only `id` and `emailAccepted`. |
| PUT /api/admin/access/:id | Both administrator roles. Replace staff `permissions` at the supplied `revision`. Admins must preserve DELETE grants. Only Super-Admins can send `{}` to revoke access. |
| PUT /api/admin/access/:id/role | Super-Admin only. Send `revision` and boolean `isAdmin` to grant or remove Admin. |
| DELETE /api/admin/access/:id | Super-Admin only. Send `revision` to retire a staff or Admin sign-in. |
| PUT /api/admin/access/:id/photo | Both administrator roles. Set `trusteeId` to an active trustee ID or `null` to unlink a staff photo. |
| POST /api/admin/access/:id/key | Both administrator roles. Send `revision` to email a replacement temporary password to the saved login address. Returns `ok` and `emailAccepted`. |
| POST /api/admin/logout | End the current session and clear its cookie |
| GET /api/admin/dashboard | Effective permissions and permitted records, including all membership terms for Members readers. The directory paginates filtered results locally. |
| DELETE /api/admin/memberships/:id | Super-Admin only. Send `confirm: true`, `userId`, `year` and the existing status of `approved` or `cancelled`. Deletes one term. |
| DELETE /api/admin/events/:id | Super-Admin only. Send `confirm: true`, `revision` and `signupVersion` from the dashboard. Deletes linked signups and groups. Returns 409 if the roster or event changed or donations have been recorded. |
| DELETE /api/admin/signups/:kind/:signupKey | Super-Admin only. Send `confirm: true`. Use `rsvps`, `volunteers` or `pledges` and the corresponding key from the roster. |
| PATCH /api/admin/memberships/:id | Choose `status` of `approved` or `cancelled`. Cash approvals require `cashReceived: true`. The server sets `approvalReason` to `Amount Received` for approvals. Declines require a nonblank `declineReason` of up to 500 characters. The server records the reviewer and time. |
| POST /api/admin/events · PUT /api/admin/events/:id | Create or edit an event with its groups. Edits require the current revision. |
| POST /api/admin/signups/:kind · PUT /api/admin/signups/:kind/:signupKey | Admin or Super-Admin only. Choose `rsvps`, `volunteers` or `pledges`. Supply the public form contact fields, comments and signup details, plus `eventId` and the event `revision`. General pledges use `eventId: "general"`. New volunteer signups accept multiple `groupIds`. Edits take one `groupId`. New pledges require a unique `requestId`. A successful edit rotates the signup key and invalidates stale edits and deletes. The response includes the saved short `memberRef` or null. The server checks the previewed `linkMemberRef` against all four contact fields. An explicit selection (`memberSelected: true`) can disambiguate matching cards. Public forms ignore both fields. |
| GET /api/admin/roster/:id | Private RSVP, volunteer and pledge lists. Volunteer and pledge rows include `affiliation` (Volunteer, Member or BOD). Use `general` for pledges without an event. |
| POST /api/admin/memberships/:id/renew | Requires Members READ and WRITE. Creates a pending annual application against an approved annual term’s existing contact. Send year, plan, age, gender, family and new payment details. The year must be later than the source and either this year or next year. Returns 202 on creation and 409 for duplicate terms. |
| POST /api/admin/memberships/:id/reminder | Admin or Super-Admin only. Sends one renewal reminder for the latest approved annual term. Supply the numeric target `year` and `expectedEmail` shown in the preview. The server checks eligibility and the saved address again, and sends only to that address. Returns `emailAccepted` after provider acceptance. No application is created. |
| POST /api/admin/memberships/:id/emails | Check the selected membership for due email jobs and attempt delivery. Requires Members WRITE and a configured Resend key. Receives an empty JSON object. The server selects the recipients. |
| POST /api/admin/trustees | Supply the public display `name` and optionally `photo` as a JPEG data URL. Active names must be unique after normalizing case and whitespace. Re-adding an inactive name preserves its portrait ID. |
| PUT /api/admin/trustees/:id/photo | Send `version` from the dashboard trustee's `photoVersion` and `photo` as a JPEG data URL. A stale version returns 409. |
| DELETE /api/admin/trustees/:id/photo | Send `version` to clear the JPEG and display initials. |
| DELETE /api/admin/trustees/:id | Super-Admin only. Supply the dashboard `revision` in the JSON body. Deactivate the trustee and vacate any assigned office together. |
| PUT /api/admin/offices | Save all six roles in one transaction using the current revision. One office per trustee, with vacancies allowed. |

### Public team

Migration 0007 seeds the thirteen existing trustees with their original portrait IDs. Public trustee records contain an ID, a name and an optional versioned photo URL. The dashboard records which admin changed a trustee and when. The six offices share a revision, which advances when a trustee is removed or assignments change. Refresh after a stale edit. Managing the public list has no effect on site credentials, memberships or account permissions.

### Member autofill and payment references

A new application remains pending without a Member ID or autofill session. Migration 0017 issues a card when a reviewer confirms payment and approves the application. The first approval uses the selected membership year, two uppercase initials and a four-digit number. Each year has a counter from 1000 to 9999. Allocation, card creation, the decision and email queue changes commit together. Renewals keep the original ID.

Approved and imported cards retain their existing references. The migration retires provisional cards held only by unapproved applicants and revokes their autofill sessions. Their previous signups and pledges remain on file with the unverified member reference cleared. Back up D1 before migration and deploy the updated Worker immediately afterward.

The reminder uses `/renew?year=…` and a private invitation in the URL fragment. The member supplies the ID separately. The Worker checks the invitation against the card version, membership, saved email, environment, year and issue date at lookup and submission. It expires after 14 St. Louis calendar days or when that year closes. A later pending or approved application prevents reuse. Do not log the invitation or share the personal link.

For 30 minutes after a successful lookup the browser can retrieve that one contact using any one matching detail. The server hashes a random token from a Secure, HttpOnly, SameSite=Strict cookie and checks its expiry at lookup and submission. Autofill sessions are separate from admin sessions. Forgetting the browser, replacing the code or disabling the card revokes access. Expired rows are pruned on session creation.

Outside a matching session, the API requires two distinct details from the short ID, phone and email. The pair must identify exactly one eligible contact. Anyone who knows a matching pair can retrieve the name, email and phone. This contact match does not prove mailbox or phone ownership. These lookups cannot retrieve an address, authorize renewal or grant account access. The API verifies the digest of the private portion at both lookup and submission. Anyone with the full value can retrieve personal information. Keep it out of logs, URLs and analytics. The **GET** button uses a same-origin JSON POST and no-store responses. Lookups have a separate limit of 30 per minute per IP per Cloudflare location. Public forms do not require an account. The code grants no admin access.

Migration 0003 assigns references to existing applicants and members. After confirming ownership, an admin can issue a private code on an approved application. Replacing a code preserves the reference. Declining the only remaining application disables that code. A repeat application with matching guest details never discloses an existing code. Address changes reach the profile when an admin approves the application. A renewal must use the full ID to replace the saved autofill address.

Zelle transaction references are unique across pending and approved applications, ignoring case. A repeated membership or payment reference returns HTTP 409. Historical rows can lack a reference. This text is self-reported and independent of settled funds in `membership_payments`. The public lookup omits all transaction references, comments and past answers.

Migration 0006 adds a nullable `member_id` referencing `member_cards.member_ref` to `volunteers`, `event_rsvps` and `contribution_pledges`. Each new submission records the short ID from a successful autofill or one unique manual match. Earlier rows are unchanged. Manual matching checks all four primary contact fields, ignoring name case and extra whitespace, email case, phone formatting and an optional US country code. Only approved members and existing cardholders with a Member role qualify. Ambiguous and unmatched entries remain guests. Signup rosters show the reference to admins. A manual match does not disclose membership to the submitter, create a session or prove identity.

### Duplicate submissions

Apply migration 0020 before deploying the Worker. It preserves existing records and checks new submissions within the write transaction. Matching **any one** of email, phone or the pair of first and last names is enough to reject a duplicate with HTTP 409. A partial match never links a member or returns the existing contact. Names ignore case and extra spaces, emails ignore case, and phone numbers ignore formatting and an optional US country code.

- New applications check primary contacts across all pending and approved terms, including expired terms, and imported Member roles. Declined applications alone, staff accounts and guest signups do not reserve membership details. Verified renewals keep the existing contact and annual limit.
- RSVPs check the event. Volunteers check each group. The same rules apply to administrator additions and edits. A conflict or invalid group rolls back all selected assignments.
- Each intentional pledge uses a fresh request UUID, even for the same event, amount and contact. Public retries reuse the original UUID. Recorded donations are separate.

## Business rules to confirm

- **Participation** — A guest can have a profile without a login or membership. Legacy contacts may share phone numbers and email addresses. Reuse a confirmed user ID for repeat visits. Reports show current contact details, so an edit applies to past rosters too.
- **Membership coverage** — Single Annual covers the primary contact. Family Annual can include up to three additional people in `membership_family_members`. Age (0–125, in whole years) and gender are snapshots for this application. The API keeps these details out of public autofill. The primary contact holds the Member ID. The annual plans share one registration limit per contact per year. Historical Life memberships retain their original coverage.
- **Money** — Store USD in whole cents, so $50 is `5000`. Set the fee on each membership to preserve historical pricing. Use a unique receipt number for offline payments. A settled payment counts toward dues. Pending, failed and fully refunded transactions count as zero. For a partial refund, the model would need an additional refund amount or refund record.
- **Membership state** — An unspecified fee remains unpaid. A balance is paid once settled funds cover a specified fee, including an explicit zero fee. The accounting view `membership_summary.is_active` requires approval, payment and coverage in the current year or a lifetime term. The admin directory separately shows approved current and future annual terms and approved lifetime terms as Active, including verified Zelle approvals. A cancellation ends coverage independently of payment status. Each user can have one uncancelled annual membership per year and one uncancelled lifetime membership.
- **RSVP** — The count includes the respondent. Zero means declined. Bringing Bathukamma is 1 for yes, 0 for no and NULL for unanswered or inapplicable. A declined RSVP cannot answer yes.
- **Dates** — Use YYYY-MM-DD local event dates. The membership year rolls over at St. Louis midnight. The summary uses UTC−6 because January 1 is in standard time. SQLite uses UTC for age from DOB and receipt dates. Pass an explicit receipt date and calculate today's date in the API for St. Louis reporting at midnight or year-end.

## Try the design

Run this from the project root with SQLite 3.38 or newer. It uses fictional data in memory and leaves no database file behind.

```sh
sqlite3 -bail -header -column :memory: ".read database/schema.sql" ".read database/example.sql"
```

The example returns an active membership, two volunteer assignments and one event total with four attendees, one party bringing Bathukamma, one distinct volunteer and 4,000 cents contributed. It also shows registration, a failed login, a phone logout and a laptop session that remains active. The example uses dummy digests and a placeholder password hash.

## Permanent deletion

Apply migration 0019 before releasing the Worker. It assigns unique keys to existing signups and tracks changes to event rosters. The Worker sends signup keys to both administrator roles for edits. Only Super-Admins receive event impact counts or can delete entries. Database triggers clean up dependent records within the same transaction and remove unreferenced guest contacts. Sign-in accounts, unrelated terms and donations remain intact. Deleted application numbers and event IDs are reserved to avoid reusing an old reference. Deleting a membership removes its payment and mail records without resetting the member and receipt counters. Messages already sent cannot be recalled.

## Membership emails

Migration 0009 creates `membership_emails`. Triggers queue a member receipt and an internal review alert with every new public registration, plus a member confirmation on admin approval. Migration 0010 preserves previously queued jobs and adds an internal approval alert. On a pending-to-approved transition, the trigger copies the name and login email of the account identified by `reviewed_by` into the new alert. The API takes that account ID from the authenticated session. Migration 0011 adds `memberships.decline_reason`. A pending application changed to cancelled queues a `decline` notice for the applicant and a `decline_alert` for TAGS. Both include the supplied reason. Only the internal decision alerts include the reviewer’s identity, decision time and applicant’s name. The existing `approver_name` and `approver_email` columns store the account snapshot for both kinds of internal alert. The unique membership and message-kind pair prevents duplicate jobs. A rejected or rolled-back submission creates no jobs. Existing records are not backfilled.

Migration 0012 adds `memberships.approval_reason`. The member confirmation and the admin dashboard use the saved value. Earlier approvals keep a null reason. Zelle approval leaves `membership_payments` and the calculation of paid amounts unchanged.

Migration 0017 stops internal approval alerts, including unsent retries. The confirmation goes only to the member and includes the short ID. Application receipts, review alerts and both decline notices continue without a Member ID.

Migration 0018 adds cash at event. The approval trigger inserts a settled `membership_payments` row using the application fee, reviewer ID and approval timestamp. The transaction ID is a cash receipt number allocated from 1001 for each membership year. A failed decision rolls back payment, numbering, card and notification together. Only the member confirmation includes the cash receipt. The optional event name is an applicant-provided label for reconciliation and does not register the person for an event.

The Worker starts sending in the background after a successful commit. A five-minute scheduled task checks for pending mail and retries temporary failures with increasing delays up to one hour. A short database lease prevents simultaneous sends. Retries reuse the [Resend idempotency key](https://resend.com/docs/dashboard/emails/idempotency-keys) and stop 23 hours after the job was created. Expired jobs and permanent provider rejections are marked failed. An absent API key pauses processing without extending the retry window.

Messages include the plan and year. Private autofill codes, family details, transaction references, addresses and comments stay out of email. The queue stores delivery metadata and a link to the application. Recipients come from the saved member contact and the TAGS organization settings. The dashboard exposes configuration status and message states to Members readers. Provider acceptance does not establish inbox delivery. See [setup instructions](../README.md#membership-email-setup).

## Trustee photos

Migration 0008 adds a nullable BLOB and a photo version to each trustee. The editor resizes the selected file in the browser. The Worker checks JPEG structure, dimensions (320 × 320) and size (at most 100,000 bytes). Each save replaces the current bytes. Removing a photo clears the BLOB and advances its version. Deactivating a trustee hides the photo but keeps it for reinstatement.

Both database setup commands run [the original portrait import](../scripts/import-portraits.mjs) after applying migrations. It only populates empty slots at version zero. Repeating the import preserves admin changes and removals. Run `SELECT count(photo), coalesce(sum(length(photo)),0) FROM trustees` for the stored image count and byte total, excluding database overhead.

## D1 setup and updates

The development database lives under the ignored `.wrangler/` directory. The Cloudflare database uses the same ordered SQL files in [migrations](migrations). Apply a migration once per database. Keep previously applied migrations stable and add numbered SQL files for subsequent changes.

```sh
npm run db:local
npx wrangler d1 migrations list DB --remote
npm run db:remote
```

The last two commands use the Cloudflare account and require D1 access. Verify the target database before applying remote changes. Never run the example fixture against live data. The standalone SQLite example uses the base schema via the compatibility link `database/schema.sql`. To exercise the full application, use the D1 commands above and follow the [project instructions](../README.md).
