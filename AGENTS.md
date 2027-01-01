# Working on TAGS St. Louis

This guide applies to the whole [TAGS-ORG repository](https://github.com/ramg7830/TAGS-ORG). TAGS is the **Telangana Association of Greater St. Louis**. Families use the site to learn about Telangana culture, join the association and sign up for local gatherings. Volunteers and staff use the same site to run events, verify dues and manage access. A change to a public form can affect a private roster, a receipt and a report.

[Setup](#local-development) · [File map](#where-changes-belong) · [Design](#design-and-content-preferences) · [Forms](#public-forms-and-data-rules) · [Membership](#membership-lifecycle) · [Access](#authorization-checks) · [Email](#email) · [D1](#d1-and-permanent-deletion) · [Testing](#verify-the-change) · [Release](#release-and-handoff)

## Start here

1. Run `git rev-parse --show-toplevel`, `git status -sb`, `git remote -v` and `git log -5 --oneline`. Confirm the remote is `ramg7830/TAGS-ORG`. Some workspaces open in an older sibling named `TAGS`. The active checkout has `worker/index.js`, `wrangler.jsonc` and `database/migrations/`. Run the remaining commands inside that checkout.
2. Read the relevant section of [README.md](README.md) for the operator's workflow and [database/README.md](database/README.md) for the API and data model. Check the actual route, latest applicable migration and tests before changing behavior. Old checkpoints, deployment results and migration numbers can be stale.
3. Identify the audience, the data owner and the environment. Respect the requested branch and any local-only scope. Preserve unrelated work and existing local D1 data. A request to change a screen does not authorize changes to real registrations, staff access or outgoing email.
4. Follow one example end to end. Trace the React control, request fields, Worker permission and validation, D1 write and triggers, response, refreshed UI and any mail or export. Change the smallest set of files that keeps those pieces consistent. Add a regression test for the observed behavior.

**Common sources of confusion**

- `/#members` shows Our Team. `/#membership` explains dues. `/membership` opens a new application. `/#admin/members` opens the private directory.
- A **local** Worker can send **real** email if `RESEND_API_KEY` is configured. Use simulated delivery for ordinary testing.
- A push to `main` normally **deploys production**. The workflow does **not** apply D1 migrations. Read [Release and handoff](#release-and-handoff) before pushing.

## Local development

Use **Node 24** and npm from the repository root. On a fresh checkout install the locked dependencies with `npm ci`.

| Goal | Command and behavior |
| --- | --- |
| Start website, Worker and local D1 | `npm run dev` applies pending local migrations, imports missing seed portraits, builds the UI and starts local Wrangler. Use its printed URL. |
| Restart after migrations | `npm start` rebuilds the UI and runs Wrangler with `LOCAL_LOGIN:1`. It skips migration and portrait setup. |
| Edit React or CSS live | Keep Wrangler running on `127.0.0.1:8787`. Run `npm run dev:ui` in a second terminal and open Vite's URL. [vite.config.js](vite.config.js) proxies `/api` to that fixed port. |
| Set up a fresh local admin if needed | Run `npm run db:local` first, then `npm run admin -- --local create admin@example.org` once. Open `/#admin`. See [operator instructions](database/README.md#administrator-access). |
| Inspect built assets only | `npm run build` then `npm run preview`. Static preview alone cannot verify API, login or persistence. |
| Check Worker packaging locally | `npm run build && node scripts/deploy.mjs --dry-run`. Keep `--publish` and `npm run deploy` for authorized releases. |

Use localhost or 127.0.0.1 consistently for cookies. If Vite shows an empty team, unavailable service or failed login, check the Worker port and `/api/community` first. Restart Wrangler after changing local bindings or secrets. The UI served by Wrangler comes from `dist/`, so rebuild it after frontend edits.

Operator keys go to private files under `~/.config/tags-org/`. Keep them out of chat, command arguments, screenshots and commits. Local and remote accounts are independent. Avoid rotating an existing account to run a test. Keep `.env*`, `.dev.vars*`, `.wrangler/`, logs, exports, `node_modules/` and `dist/` out of Git.

## Where changes belong

React 19 runs in Strict Mode under Vite 6. One Cloudflare Worker serves static assets and JSON APIs. D1 stores operational records.

| Task | Start with | Follow through |
| --- | --- | --- |
| Home, anchors, navigation | [App.jsx](src/App.jsx), [Header.jsx](src/components/Header.jsx), [Footer.jsx](src/components/Footer.jsx) | The `navigation` export drives section tracking and footer links. Match section order, IDs, sticky offsets and direct fragment navigation. |
| Identity, welcome, traditions, contact | [organization.js](src/content/organization.js), [traditions.js](src/content/traditions.js), [Stories.jsx](src/components/Stories.jsx) | [index.html](index.html) carries metadata, canonical URL and no-script contact. Preserve festival `legacyId` bookmarks. Verify email changes separately for contact, payments, provisioning and mail. |
| Shareable forms | [forms.js](src/content/forms.js), [Community.jsx](src/components/Community.jsx), [Registration.jsx](src/components/Registration.jsx) | `App.jsx` reads pathname, query and fragment. Vite generates per-form HTML by replacing exact title and URL strings in the built index. Check the emitted files after metadata edits. |
| Admin shell and navigation | [Admin.jsx](src/components/Admin.jsx), [permissions.js](src/content/permissions.js) | `/#admin/<page>` changes the selected page without remounting the dashboard. Check tab visibility, data returned by `GET /api/admin/dashboard` and each protected action separately. |
| Members and approvals | [Membership.jsx](src/components/Membership.jsx), [MemberDirectory.jsx](src/components/MemberDirectory.jsx), [MembershipReview.jsx](src/components/MembershipReview.jsx) | [members.js](worker/members.js) validates and writes terms. [community.js](worker/community.js) lists and reviews them. [renewals.js](worker/renewals.js) checks invitations. |
| Events, signups and pledges | `Admin.jsx`, [Signups.jsx](src/components/Signups.jsx), [VolunteerGroups.jsx](src/components/VolunteerGroups.jsx) | `worker/community.js` owns catalog, events, public submissions and rosters. [signups.js](worker/signups.js) handles admin entry and edits. [removal.js](worker/removal.js) guards permanent deletes. |
| Accounts and login | [UserAccess.jsx](src/components/UserAccess.jsx), [PasswordForm.jsx](src/components/PasswordForm.jsx), [api.js](src/api.js), [login.js](src/login.js) | Under `worker/` see `access.js`, `auth.js`, `login-challenge.js`, `passwords.js` and `signin-email.js`. |
| API contract and runtime | [worker/index.js](worker/index.js), [common.js](worker/common.js), [wrangler.jsonc](wrangler.jsonc) | Match method, route, payload, status, rate limit, authorization and returned fields. Check [public/_headers](public/_headers) for static response policies. |

### Implementation conventions

- Match nearby code. Use JavaScript ES modules, two spaces, single-quoted JS strings, double-quoted JSX attributes, no trailing semicolons, PascalCase components and camelCase helpers. Use explicit `.js` extensions for imports consumed by Node or the Worker. Keep frontend dependencies out of shared rule modules.
- Prefer the existing function components, hooks, native controls, `FormData` and plain CSS. Reuse shared fields and pure functions under `src/content/` before duplicating rules. Keep effects safe to mount twice. Clean up listeners, timers and observers and ignore stale async responses.
- Use `api(path, method, data)` with a relative path such as `admin/events`. It adds `/api/`, handles login encryption, checks JSON responses and exposes failure status. In `Admin.jsx`, keep the busy guard and dashboard refresh in `save()`. If the write succeeded and the refresh failed, tell the user the change was saved so they do not submit twice.
- On the Worker, use `readBody`, `requireThat`, `Problem`, `json` and bound `query` statements. Keep same-origin JSON writes with `X-TAGS-Request: 1`, including a body for DELETE. Normal bodies have a 16 KiB cap. Trustee creation and photo upload allow 140,000 bytes. Keep rate limits and no-store JSON responses in place.
- Preserve response field names. Directory records use `memberRef` and `userId`, while roster rows mix `member_id`, `first_name` and `memberStatus`. Trace consumers before renaming. Return only permitted fields. Give users a useful next step on failure and keep internal errors and personal data out of logs.

## Design and content preferences

### Public site

- Write for local families and newcomers to Telangana culture. Use short, welcoming English and retain Telugu labels with `lang="te"`. Preserve the spelling of people's names and cultural terms. Ask for confirmation when a translation, attribution or event detail is uncertain. Keep unverified social accounts, dates, benefits and leadership claims off the site. A festival season alone never establishes a local booking.
- Preserve the round crest and transparent favicon corners, wine masthead, gold-framed photo stage, hanging lamps and the paired **Kakatiya Kala Thoranam in Warangal** and **Gateway Arch in St. Louis**. Match the existing sepia landmark illustrations. See [artwork notes](originals/ARTWORK.md), `Ornaments.jsx` and `public/patterns/`.
- Use [base.css](src/styles/base.css) tokens. DM Sans is for body text and controls, Newsreader for display headings, Noto Serif Telugu for Telugu. Fonts are bundled locally. Use `--wine` for headings, `--forest` for primary actions, `--gold` for highlights, `--paper` and `--cream` for surfaces. Reuse `.wrap`, `.section`, `.button`, `.text-link` and `.icon-button`. Use named Lucide imports for controls and the custom SVGs in `OfficerIcon.jsx` for offices.
- Global styles load from [main.jsx](src/main.jsx). Use `stage.css` for the framed carousel and welcome art, `sections.css` for stories, events, membership and footer, `gallery.css` for thumbnails and dialogs. `Team.jsx` imports `team.css` directly. Check shared selectors before changing spacing or button styles.
- Keep the skip link, focus outlines on dark and light surfaces, current-section indication, reduced motion and touch-sized controls. The carousel starts paused. Preserve deliberate playback, stop-on-interaction behavior, arrow keys and horizontal swipes. The viewer should navigate the filtered collection. Reuse `Dialog` from [Dialogs.jsx](src/components/Dialogs.jsx) for modal work, including Escape, focus return and mobile fallback.

### Forms and admin

- Keep public registration on standalone, shareable pages. Make the next action explicit. Distinguish loading, no available event, unavailable service, duplicate submission, pending review and success. Preserve form input on correctable errors and move focus to Done after a successful submission.
- Use `portal.css` for forms and common admin controls, `directory.css` for navigation and members, `signups.css` for roster tables and editing. Keep visible labels, fieldsets, legends, autocomplete, mobile keyboards, `role="alert"` for errors and `role="status"` for progress. The two-column `.tags-form` collapses at 640px. Use `.wide` for full-width fields.
- Retain the signed-in name, sign-in email, role and portrait or fallback icon. Keep left navigation on desktop and the collapsible menu on small screens. Members and Membership approvals are separate pages. Signups contains RSVP and volunteer tabs. Contribution pledges has its own page and fund picker.
- Prefer searchable, sortable tables with expandable details. Spell out First Name and Last Name. Align empty cells and keep Clear filters and mobile sorting usable. The signup table switches to stacked rows below **760px of container width**. New cells need the right `data-label`, corresponding heading and empty-row column count. Test long names, Member IDs, emails and comments.

### Photos, portraits and the live roster

1. First identify the exact placement. In [photos.js](src/content/photos.js), `slides` and `gallery` are independent ordered ID lists. The carousel uses `general-body-meeting` while the Community gallery uses `community-meeting`. The festival story and carousel also use different Bathukamma photos. For a change to just one placement, check all references and create a separate ID if necessary.
2. Keep approved high-resolution originals in `originals/` with distinct filenames. Use stable lowercase letters, digits and hyphens for IDs. Supply title, descriptive alt, category, credit and a brief description for slides. Keep source, author and license links for outside work. Distinguish local TAGS photos from illustrations of traditions in India. Check consent before adding identifiable people.
3. After image source or manifest input changes, run `npm run images`. Review and commit the relevant originals, [media.json](src/content/media.json), `public/media/` variants and any intended favicon changes together. [images.mjs](scripts/images.mjs) also generates the crest, sharing image, lamps and landmarks. Avoid hand-editing generated files. Check `position`, `trim` and `fullWidthOnMobile` against the new crop. Use `Photo.jsx` for responsive sizing and loading priority.
4. Live events, active trustees and office assignments arrive through `GET /api/community`. The static event list is intentionally empty. Never repopulate an unavailable live roster with the founding list in `organization.js`. The public team shows trustees with portraits or initials first, then Executive Committee cards with role icons. Office titles and order also feed `saveOffices`. Coordinate changes with D1, tests and icons.
5. For current headshots follow the [portrait guide](src/portraits/README.md). The browser crops to a 320 × 320 JPEG of at most 100,000 bytes. D1 serves a versioned URL. Deactivating a trustee clears their office and hides the photo, while removing the photo clears its stored bytes. The [seed importer](scripts/import-portraits.mjs) fills only empty version-zero slots so an intentional removal survives a migration run.

## Public forms and data rules

| Page | API suffix under `/api/` | Key behavior |
| --- | --- | --- |
| `/membership` | `memberships` | New primary contact, current or next year, no Member ID field. |
| `/renew` | `renewals/lookup` then `renewals` | Private `?year=…#invite=…` link and short Member ID. |
| `/rsvp` | `rsvps` | One response per event. Count 1–100 including the respondent. Ask about bringing Bathukamma only for configured events. |
| `/volunteer` | `volunteers` | One assignment per person per group. Allow several open groups in one submission. |
| `/contribute` | `pledges` | Repeated pledges allowed for an event or the general fund. No money is collected here. |

These endpoints use POST. Public submissions return 202 on acceptance. Event forms support `?event=<id>`. If a linked event is unavailable, require a new choice before submission. Never silently redirect an event pledge to the general fund.

### Dates, duplicates and identity

- Use [events.js](src/content/events.js) and `stLouisDate()` for `America/Chicago` calendar days and years. Keep `YYYY-MM-DD` values intact through formatting. Use Unix seconds for session and review times. Check local midnight, daylight saving and year rollover. Public events are published, sorted earliest first and open through their local date. Admin events include drafts and past dates, grouped by year, newest first.
- **Duplicate detection uses OR.** A normalized email, phone **or** first-and-last-name pair is enough. [Migration 0020](database/migrations/0020_unique_registrations.sql) scopes the rule to pending or approved primary applications across years and plans, existing Member roles, one RSVP per event and one volunteer per group. A declined application alone allows reapplication. Verified renewals reuse the existing person and enforce the annual limit. Keep historical overlaps intact.
- **Automatic member attribution uses AND.** Manually entered first name, last name, email **and** phone must match one eligible card. Ambiguous public entries stay guests. An admin can choose a matching card, which the Worker rechecks. Keep [signupMembers.js](src/content/signupMembers.js) suggestions and `worker/members.js` consistent. A match grants no account access and discloses no stored profile to the submitter.
- **Autofill is a separate action.** See [MemberId.jsx](src/components/MemberId.jsx) and [autofill.js](worker/autofill.js). On participation forms the GET button sends a POST to `member-lookup`. A fresh browser needs two different matching details or the full private code. A single detail can match only the contact bound to the 30-minute autofill cookie. Recheck on submit. Keep Clear distinct from Forget this browser. Preserve legacy IDs and full codes. Never put a private code in a URL or return a mailing address on participation forms.
- Validate the entire `groupIds` selection and save it in one batch. A conflict in one group must leave zero new assignments. Preserve the older single `groupId` input and individual edits. Closing a group retains its existing roster. Count distinct volunteers separately from assignments.
- Pledges live in `contribution_pledges`. Received funds live in `contributions`. Reuse the request UUID on a retry and generate a fresh one for an intentional new pledge. Keep the mobile fallback in `pledgeRequestId`. Public general pledges have no event ID, admin uses `general` and D1 stores NULL.
- When editing a signup, change only that entry. Preserve shared contacts, rotate its `signupKey` and respect the event revision and signup version. Show current membership status beside linked IDs, even on past rosters. Volunteer and pledge affiliation is Volunteer for guests, Member for linked members, or BOD for linked trustees by role or normalized active roster name. Affiliation grants no privileges.

### Membership lifecycle

Use [membership.js](src/content/membership.js) for plan names, dues in integer USD cents, recipient and validation constants. Keep dues on the term so pricing changes preserve history.

1. **Apply.** Single Annual is $25 for one person. Family Annual is $50 for up to four including the primary applicant. Collect age in whole years (0–125) and gender for each person. Do not infer DOB. Mailing address is optional. Offer the current St. Louis year by default and next year as the other choice.
2. **Submit.** Save a pending application. Show a thank-you message. Issue no new card or portal privileges. Zelle is the default and requires a transaction reference. Cash at event accepts an optional event label and excludes a transaction reference. The label is independent of event registration.
3. **Review.** Guard the decision with `WHERE id=? AND status='pending'`. Take the reviewer from the authenticated session. Approval records `Amount Received`. Zelle verification is manual and does not automatically create a settled payment. Cash requires explicit receipt confirmation. The trigger settles the saved fee once, records who received it and allocates `CASH-YYYY-1001` onward per membership year. A decline stores `cancelled` and requires a visible, applicant-facing reason of at most 500 characters. Show the reviewer and decision time on decided records.
4. **Issue the ID.** On first approval, allocate `TAGS-YYYY-AB1000` using the application year, initials and approval order. The yearly sequence starts at 1000. Keep existing and legacy IDs stable. Approval, card issuance, any cash payment and notification jobs must roll back together if any step fails. The private replacement code is distinct from the printable ID.
5. **Renew.** Create a new pending term for the same verified contact. Keep prior records, address and ID. Require a later available year, current family information and fresh payment details. Reuse the ordinary review process. Reminders create no term. Recheck eligibility on send, lookup and submission. A link requires the Member ID and lasts 14 St. Louis calendar days including issue day, capped at the end of the selected year. Card replacement invalidates it. Renewal grants no autofill session.

### Directory and Excel

Compute [directoryRows](src/content/directory.js) over the complete data set before filtering, sorting or paginating. Exclude declines from Members. Show them under Membership approvals without an ID. Latest includes the newest approved record per person and pending applications. Keep the Member ID visible on expired terms and pending renewals. The ID cell reads Pending only for someone without an issued ID.

- Any approved life term or approved annual term for this year or later qualifies the person as active. Only their latest approval displays Active or Inactive. Earlier approvals stay Historical even if the filter hides the newest row. Pending stays Pending. Count distinct people separately from matching records.
- With 2026 approved and 2027 pending, 2026 remains the latest approval. Once 2027 is approved, 2026 becomes Historical. Both rows retain the same ID. Test the directory, signups and export together.
- Keep `isActiveTerm`, `worker/community.js` roster SQL and [reports.js](src/content/reports.js) aligned. The `membership_summary.is_active` accounting view also tests settled payments and uses different year rules. Substituting it here can mislabel an approved member.
- Keep [ExcelDownload.jsx](src/components/ExcelDownload.jsx) browser-only and lazy-loaded. Members exports **all** filtered matches in sort order, before paging. RSVP exports the selected event. Keep numeric attendance numeric, user text literal even when it begins with `=`, and edit keys, private codes and unrelated data out of workbooks.

## Access, privacy and side effects

### Authorization checks

Apply checks at the Worker on each request. Match the UI to those checks. Omit unauthorized data from the response. Membership, committee office, trustee status and a linked header portrait confer no portal access.

| Capability | Required access |
| --- | --- |
| View a private list | READ for that feature. Roster grants are independent. Without Events READ, roster readers get a limited published-event picker. |
| Review a pending application or retry due mail | Members WRITE. Preserve the write-only application-number flow. Admin-initiated renewal and code replacement require both Members READ and WRITE. |
| Create or edit an event | Events WRITE. Listing and editing from the dashboard also use READ. |
| Add or edit signups, send reminders, use Excel downloads | Admin or Super-Admin. Staff signup grants only provide reading tools. Downloads operate on already authorized browser data. |
| Assign or clear an office | Committee WRITE to assign or replace, DELETE to clear. Check each changed seat. Preserve atomic swaps, a shared revision and one office per active trustee. |
| Manage trustees | Trustees WRITE for adding or saving a photo, DELETE for removing a photo. Only Super-Admin can remove a trustee. |
| Manage staff | Admin can provision staff, link portraits, email temporary passwords and edit READ and WRITE. Hide the DELETE column for Admin and preserve existing DELETE grants on save. |
| Change DELETE grants, revoke all access, retire a sign-in, grant or remove Admin, permanently delete business records | Super-Admin only. Feature DELETE alone is insufficient. No dashboard action can grant Super-Admin. |

WRITE never implies READ. Check `allowed`, `accessFor`, route-specific role guards, dashboard projections and the rendered controls together. Validate revisions on edits. Keep saved grants through promotion and demotion, revoke sessions after access changes and retain historical reviewer references when a sign-in is retired.

### Sign-in and recovery

- Use the existing challenge flow for login, setup, reset and password changes. Preserve the 90-second, single-use challenge and operation binding. Keep HTTPS, same-origin checks and Secure, HttpOnly, SameSite=Strict cookies. Portal sessions expire after 30 minutes idle or eight hours total. Admin, challenge and autofill cookies are independent.
- Send temporary passwords directly to the sign-in inbox. They allow setup for 24 hours. Provider failure must leave the old credential intact. Require at least eight characters including a digit and punctuation or a symbol. Cap passwords at 128 UTF-8 bytes. Keep validation shared with `src/login.js`.
- Forgot-password responses must avoid disclosing eligibility. Reset links are single-use for 30 minutes. Keep reset tokens in the URL fragment and clear it when opening the page. Password changes invalidate sessions and outstanding links.
- **Super-Admin credentials are locked.** Preserve the UI, Worker, operator CLI and [migration 0021](database/migrations/0021_super_admin_password.sql) protections, including when both roles exist. No temporary setup, password change, reset email, reset token or key rotation for this role.
- Do not record real names with contact details, family data, payment references, login material, private links or cookies in test fixtures, screenshots, issues or commits. Use fictional contacts and redact traces.

### Email

Read [membership-email.js](worker/membership-email.js) alongside the queue triggers. Older migrations describe alerts that were later retired.

| Action | Expected recipients |
| --- | --- |
| Application or renewal submitted | Applicant acknowledgment and TAGS review alert |
| Approved | Member only, with ID and approval reason, plus the cash receipt when applicable |
| Declined | Applicant and TAGS receive the reason. Only the internal alert includes reviewer details. |
| Renewal reminder | The selected eligible member's saved address. Keep the preview and outgoing copy in [renewalReminder.js](src/content/renewalReminder.js). |

Queue registration and decision jobs transactionally. `ctx.waitUntil` starts delivery after commit. The production cron checks every five minutes. Preserve leases, stable retry keys, the 23-hour window and permanent failure handling. Missing configuration pauses delivery without extending that window. Distinguish provider acceptance from confirmed delivery. Reminders and sign-in emails use separate direct sends.

`npm run email:local` configures real delivery. Local Wrangler does not automatically run the production cron. Avoid sending queued mail, invitations, reminders or password resets while testing against real contacts. Keep secrets out of commands, frontend code and tickets.

### D1 and permanent deletion

- [database/migrations/](database/migrations/) is the schema history. `database/schema.sql` links only to `0001_schema.sql`. The standalone example exercises that base and must stay off live D1. Add the next zero-padded SQL migration after checking the directory. Keep applied migrations unchanged. Search for later `DROP TRIGGER` and replacement views before relying on an early definition.
- Use parameter binding, `db.batch`, constraints and guarded writes with `RETURNING` for changes that must succeed together. Check affected rows. Preserve 409 responses when a revision, status or target has changed. Test both a fresh database and an upgrade with representative older rows.
- For permanent deletion keep [PermanentDelete.jsx](src/components/PermanentDelete.jsx), Worker checks and [migration 0019](database/migrations/0019_permanent_deletion.sql) consistent. Show the exact target and impact, require typed `DELETE`, send `confirm: true` and verify the target again at write time.
- Only approved or declined terms are eligible. Removing the last approved term retires the card and autofill access while preserving signups as guests. Preserve other terms and shared contacts. Retired event and application numbers cannot be reused.
- Event removal checks both the event revision and signup version. It removes linked signups and groups, leaves general pledges intact and must refuse events with received donations. An individual signup delete targets only its current key. Verify these cases on disposable records.

## Verify the change

Iterate with focused tests. Run `npm test` and `npm run build` for application changes. Run `git diff --check` and review generated assets. There is no lint or browser-test script.

| Change | Checks from the repo root |
| --- | --- |
| Worker, D1, mail, authorization | `node --test tests/portal.test.mjs`. Its `setup()` applies all migrations to in-memory SQLite and exposes the real Worker through `call`. Use `login`, `browser`, `flush` and provider mocks. Check denied requests, omitted fields, stale writes, retries and rollback as well as success. |
| Forms, admin rendering, directory, reports | `node --test tests/registration.test.mjs tests/reports.test.mjs`. These include static React rendering and workbook assertions. Exercise interactions in a browser too. |
| Content, dates, gallery, portraits | `node --test tests/content.test.mjs tests/media.test.mjs tests/team.test.mjs`. Check generated widths, credits, crops and portrait fallbacks. |
| Local mail setup | `node --test tests/local-email.test.mjs` uses a temporary directory and dummy credentials. |

For UI changes, check desktop, narrow phones and short landscape layouts. Include mobile Chrome and Safari when available. Try keyboard navigation, zoom, reduced motion, loading, empty and error states. On the Vite dev URL open [tests/accessibility.html](tests/accessibility.html) at wide and narrow widths. Its axe report covers home, mobile navigation when visible, viewer and credits. Review flagged items manually and check changed forms and admin screens separately.

For route changes open the direct URL, refresh it and follow the in-site link. Check `dist/*.html` for the expected title, canonical and Open Graph URL. Try a stale event link and a browser without `crypto.randomUUID`. For permission changes exercise signed-out, read-only, write-only, Admin and Super-Admin paths. Use fictional data and report which checks were simulated.

## Release and handoff

1. Check branch, upstream, staged paths, active GitHub identity and destination before pushing. Use `git status -sb`, `git branch -vv`, `git diff --cached` and `gh auth status`. Keep local-only work local. A push to a feature branch does not run the production workflow. Avoid force pushes.
2. For schema changes test `npm run db:local` and check compatibility with the running Worker. For an authorized production migration verify binding `DB` targets `tags-org`, check `npx wrangler d1 migrations list DB --remote`, run `npm run db:remote` and check again **before** releasing dependent code. Both database scripts also import seed portraits.
3. [deploy.yml](.github/workflows/deploy.yml) runs on pushes to `main`, including documentation changes. It runs `npm ci`, tests, build and [deploy.mjs](scripts/deploy.mjs) to publish the `telanganastl` Worker and assets. The script generates a fresh `LOGIN_PRIVATE_JWK` per release and includes `RESEND_API_KEY` when supplied. Keep `LOCAL_LOGIN` out of production. Avoid a duplicate manual deploy.
4. For a production release, follow the Actions run for the exact commit. Verify HTTPS on `telanganastl.org` and `www.telanganastl.org`, the homepage, `/api/community` and affected links without submitting live records. A successful push alone does not establish deployment, migration or email delivery.
5. Update the relevant README and this guide when workflows change. In the handoff, state what changed, tests and limitations, branch and commit if pushed, and separate deployment and D1 status. Give the exact page or command for any follow-up.
