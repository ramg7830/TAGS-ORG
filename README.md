# TAGS St. Louis

A React 19 and Vite 6 site with a Cloudflare Worker and D1 database for the Telangana Association of Greater St. Louis. This folder contains its own source, dependency lockfile, artwork, photos and generated web assets. It can be moved into an empty repository without the older site.

## Run locally

Use Node 24 inside `TAGS-ORG`. Start a fresh local checkout with the following commands.

```sh
npm ci
npm run db:local
npm run admin -- --local create admin@example.org
npm run dev
```

Open the URL Wrangler prints. Use **Admin login** in the footer or open `/#admin`. The admin command prints the path of a private file containing a generated key. Keep this key in a password manager and remove the file after importing it. Local and remote databases have independent keys. Never commit either key.

`npm run dev` applies outstanding local migrations, builds the frontend and serves both the website and API through Wrangler. For live React edits, also run `npm run dev:ui` in a second terminal. It proxies API calls to the Worker on port 8787. Use localhost or 127.0.0.1 for secure cookies. Production uses HTTPS.

See the [database and API guide](database/README.md) for endpoint behavior, admin management and remote migrations.

| Command | Purpose |
| --- | --- |
| `npm test` | Test the site, API, authorization and database rules on an in-memory database. |
| `npm run images` | Regenerate the local responsive images and media manifest after changing source files. |
| `npm run build` | Produce the static website in `dist/`. |
| `npm run preview` | Preview static assets only. Use npm run dev for the full application. |

## Passwords and account recovery

- **First sign-in** — Use the setup link, sign-in email and temporary password from the TAGS welcome email. Choose and confirm a personal password before opening the dashboard. The temporary password expires after 24 hours.
- **Change password** — Admins and staff can select **Change password** beside the Administration heading. Enter your current password or existing sign-in key, then choose and confirm the new password.
- **Forgot password?** — Request a link from the sign-in page. Eligible accounts receive a single-use link valid for 30 minutes. Use this option if a temporary password has expired.

The Super-Admin keeps the existing password or sign-in key. Nobody can change it through the dashboard, setup, a recovery link or the operator rotation command. Forgot password sends no email for this role. Keep the credential in a password manager.

New passwords must have at least 8 characters, including a number and a special character such as `!`, `@` or `#`. Spaces are allowed but do not count as special characters. The maximum is 128 UTF-8 bytes. Password changes sign the account out on all devices and invalidate previous reset links. Sign in again with the new password.

## Login request privacy

Existing sign-in keys continue to work. On each sign-in, the browser obtains a 90-second challenge and encrypts the password with Web Crypto before submitting `email` and `encryptedKey`. A captured request cannot be reused after the Worker consumes its challenge. The browser still handles the original input, and HTTPS remains required. Treat session cookies, sign-in keys and browser traces as sensitive.

Run `npm run dev` for the local database migration and preview, or restart an already migrated preview with `npm start`. These commands enable an in-memory key for local use only. If a page was open during an upgrade, reload it before signing in. An older tab can still submit the previous request format, which the updated Worker rejects.

## Staff sign-ins and permissions

Only a Super-Admin can remove trustees or permanently delete memberships, events and signups. In **User access**, an **Admin** can add staff, manage READ and WRITE, link portraits and send temporary passwords. A **Super-Admin** can also change DELETE permissions, revoke all access, delete sign-ins and grant or remove the Admin role. Staff cannot open this tab.

Migration 0016 assigns Super-Admin to the verified `tags.stl@gmail.com` sign-in. On a new database, use that email with the administrator creation command to provision it. Other addresses receive Admin. The dashboard cannot grant Super-Admin.

Under **Admin login → User access → Add user**, verify the person’s name and email, select permissions and choose **Create user and email temporary password**. TAGS sends the temporary password and setup link directly to the user’s sign-in address through Resend. Admins see the email acceptance status only. Staff use the same login page as administrators.

Password emails require `RESEND_API_KEY` in the running Worker. A configured local preview also sends real emails, with links to the local Worker at `http://localhost:8787`. A missing secret, rejection or timeout leaves the account unchanged. Provider acceptance does not confirm inbox delivery. If the message never arrives, verify the address and use **Email temporary password**. Passwords cannot be retrieved from the dashboard.

Choose **Trustee profile** when adding staff to fill in their name and use their existing photo in the header. With **Match by full name**, an exact match to an active trustee links the sign-in automatically. For existing staff, choose **User access → Header photo** and select **Save photo link** to correct the match or switch to the profile icon. The shared TAGS admin keeps its icon. A missing photo also shows the icon.

Select permissions separately for each feature. Selecting all three gives full access to that feature’s existing tools. A blank row grants nothing. WRITE does not imply READ. Public registration, volunteering, RSVP and contribution forms remain available without a staff sign-in.

| Feature | READ | WRITE | DELETE |
| --- | --- | --- | --- |
| Members | Applications, contact information, payment references and email status | Approve or decline by application number and retry queued mail. Renewals and replacement autofill codes also require READ. | Super-Admin only. Approved or declined terms |
| Events | All events, including drafts | Create events. Editing from the list also requires READ. | Super-Admin only. Events and linked signups |
| Event RSVPs, Volunteers, Contributions | Each list has a separate grant. Contributions includes general pledges. | Admin and Super-Admin only. Add or edit individual entries | Super-Admin only. Individual signups |
| Executives Committee | View current roles | Assign or replace an officer | Clear an assignment |
| Trustees | View trustees | Add a trustee. Updating photos from the list also needs access to that list. | Remove photos. Only a Super-Admin can remove a trustee. |

Use **Edit access** to update staff permissions. A Super-Admin can choose **Grant Admin** on a staff account. **Remove Admin** restores the saved staff permissions. With no saved permissions the user loses access. Role changes end active sessions.

To suspend a staff sign-in, a Super-Admin can clear all boxes and choose **Revoke access**. **Delete user** retires the sign-in and password, releases the login email for a new invitation and preserves historical records.

**Email temporary password** sends a new temporary password to the saved sign-in address. Once delivery is accepted and the update succeeds, the old password, sessions and reset links stop working.

## Excel reports

Admins and Super-Admins can select **Download Excel** in **Members** or **Signups → RSVPs**. Members exports all matching rows across pages in the current sort order, including pending applications. Select **All years** to include previous terms. The RSVP report covers the selected event and includes attendee counts, contact details, membership status and comments. Both downloads are generated locally in the browser. Keep these files private.

## Managing signups

RSVPs, volunteer signups and contribution pledges show **Active** or **Inactive** next to each linked Member ID. An approved lifetime term or an approved annual term for the current St. Louis year or later makes the member active, even for signups made in a previous year. Guests have no Member ID or status badge.

Open **Signups** in the sidebar for **RSVPs** and **Volunteers**, then select the event. For pledges, open **Contribution pledges** in the sidebar and choose an event or **TAGS general fund**. Admins and Super-Admins can add entries for published, draft and past events. Select **Edit** in a row to change the contact, comments, attendee details, volunteer group or pledged amount. An edit applies to the selected signup only. Enter a full name, email or phone to see matching membership contacts. Choose **Use member** to fill the contact fields. A unique match on first name, last name, email and phone links automatically. If multiple Member IDs match all four fields, choose the intended ID. The form previews the link and the save confirmation shows the Member ID. Contacts without a match are saved as guests.

**Affiliation** appears on volunteer signups and contribution pledges, including general fund pledges. A signup without a linked Member ID shows **Volunteer**. A linked member shows **Member** or **BOD**. TAGS shows **BOD** when the member has the Trustee role or their full name matches an active trustee, ignoring capitalization and extra spaces. The public trustee list has no Member IDs, so members who share a trustee’s full name can also match.

Guests and members can RSVP once per event and volunteer once per group. A matching email, phone number or first and last name pair counts as a repeat within that event or group. Select several groups at signup to create one entry per group. If any group conflicts, no new entries are saved. Select just the new groups and try again. Closed groups stay visible on existing entries.

Guests and members can pledge any number of times for the same event. Choose **Make another contribution** on the receipt for a fresh pledge. Pledges record intent only. No money is collected.

## Permanent deletion

Only Super-Admins can use these controls, regardless of staff DELETE grants. Review the target and the records listed in the dialog, type `DELETE`, then choose **Permanently delete**. This cannot be undone.

- Expand an approved term in **Members** or a declined application in **Membership approvals**. Deletion removes that application, family details, payments, receipts and queued email history. It leaves other terms intact. Deleting the last approved term retires the Member ID and autofill access and keeps existing signups as guest entries. Pending applications still require a decision.
- Use **Delete signup** in **Signups** to remove one RSVP or volunteer signup. Use **Delete pledge** in **Contribution pledges** to remove one event or general fund pledge.
- Use **Delete event** in **Events** to remove the event, its groups and all linked signups. The dialog lists the affected counts. Events with recorded donations must remain on file and can be unpublished. General fund pledges are independent.

## Member ID and public forms

| Form | Shareable link |
| --- | --- |
| Membership | [telanganastl.org/membership](https://telanganastl.org/membership) |
| Volunteer with us | [telanganastl.org/volunteer](https://telanganastl.org/volunteer) |
| Event RSVP | [telanganastl.org/rsvp](https://telanganastl.org/rsvp) |
| Make a contribution | [telanganastl.org/contribute](https://telanganastl.org/contribute) |

To share a form with a specific event selected, copy its RSVP, Volunteer or Contribute link under Upcoming events. The link includes the event number in `?event=…`.

Choose **Family Annual** for up to four people including the applicant, or **Single Annual** for the applicant alone. The membership year defaults to the current calendar year in St. Louis. You can also choose next year. Enter age in whole years and choose a gender for everyone included. Use 0 for infants under one. Family details appear in admin review.

Family Annual costs $50 and Single Annual costs $25. Choose **Zelle** (the default) to send dues to `tags.stl@gmail.com` and enter the transaction ID. Choose **Cash at event** to pay a TAGS representative in person. You can select or type the event name, or leave it blank. Cash applications require no transaction ID.

Open the optional address section to include a mailing address. After submission, the applicant sees a thank-you message. The first approval assigns a Member ID such as `TAGS-2027-AR1000` for Anu Rao. The year comes from the application. Numbers begin at 1000 for each year and follow approval order. Renewals keep the same ID.

New members use **Membership registration** at `/membership`. Each primary applicant must have a unique email, phone number and first and last name combination across pending and approved applications for all years. A declined application alone does not prevent reapplying.

Returning members open the personal `/renew` link in their reminder and enter the Member ID from their approval email. The link is valid for 14 St. Louis calendar days including the day it was sent, or until the selected year closes. If the link is missing or expired, request a new reminder.

The renewal form loads the primary contact and previous plan and selects the year from the reminder. Confirm the plan, enter current ages, gender and family details, and provide new payment information. Contact TAGS for any corrections to the saved contact details. A submission appears as **Renewal** under **Membership approvals**. The usual payment checks, approval or decline, notifications and cash receipts apply. Approval keeps the same Member ID.

Enter contact details directly on the new membership application. On RSVP, volunteer and contribution forms, enter your Member ID, registered phone or email, then select **GET**. After a successful lookup, one detail works for 30 minutes in the same browser. Otherwise, confirm one other detail. For shared email and phone combinations, use your Member ID with either contact detail. Existing full codes still work. **Clear** resets the form. **Forget this browser** ends autofill on shared devices. The Zelle transaction ID and event-specific answers must be entered for each new submission.

Members can skip **GET** and enter their first name, last name, email and phone directly. When all four details match one membership contact, TAGS saves the short Member ID with the submission. Admins see it under **Signups** or **Contribution pledges**. Other entries are saved as guests.

An administrator can replace a lost code from **Members → expand the approved term → Replace autofill code** after verifying the person. Share the replacement privately. The previous full code immediately stops working. The short ID stays the same.

## Managing memberships

Use the left navigation in Admin to open **Members** (`/#admin/members`) or **Membership approvals** (`/#admin/approvals`). On small screens, open the menu above the page. The number beside approvals counts applications awaiting review.

Members defaults to **Latest**, showing each member’s most recent approved membership year and any applications still awaiting review. Expand a row to see that application’s contact, family, payment, submission and review details. Choose **All years** or a specific year to see earlier terms. Search by name, ID, email or phone, combine status, year and type filters, and select a column heading to reverse its sort order.

**Record status** distinguishes membership years in the directory and Excel report. Only the latest approved record shows **Active** or **Inactive**, based on the member’s approved coverage. Earlier approvals show **Historical** even when you filter to a single past year. Applications awaiting review show **Pending** and leave the last approval in place. The heading counts each person once and shows the number of records when someone has multiple matching years. Select **Historical** to see earlier records across all years.

The directory and Excel report keep the original Member ID visible for expired terms and renewals awaiting approval. The Member ID column shows **Pending** only for an applicant awaiting first approval who has no ID yet.

To email one member, expand their latest approved annual term and choose **Send renewal reminder**. Admins and Super-Admins can select an available renewal year, check the recipient and preview the message before choosing **Send email**. This does not create a renewal or change membership status. A later pending application or lifetime membership prevents reminders. Identical retries use the same Resend idempotency key. A changed recipient, message or personal link creates a new send request. A configured local preview sends real email with a localhost link.

To renew any time, expand an approved annual term and choose **Renew membership**. Select an available later year (this year or next), check ages and family members, choose the plan and enter fresh payment details. Pending and approved terms already on file for that contact are excluded. Submit the renewal, then verify payment under **Membership approvals**. Approval keeps the existing Member ID and earlier records intact.

## Membership email setup

New applications queue a receipt for the applicant and a review alert for `tags.stl@gmail.com`.

In **Membership approvals**, verify the Zelle payment, select **Approve**, check the fee and applicant, then select **Confirm approval**. This records **Amount Received** in the expanded **Members** row. Only the member receives the approval email, which includes the Member ID and approval reason. The reviewer stays on file. Zelle approval leaves payment bookkeeping separate.

For **Cash at event**, the person collecting the full fee should open **Membership approvals**, verify the applicant, event and amount, then choose **Approve → Confirm Cash Received & Approve**. Staff who can only write must also select the payment method. This records one settled payment with the approving account and time. The expanded **Members** row shows the amount, receipt number, recipient and St. Louis time. The member receives the cash receipt and Member ID together in one approval email. Receipt numbers start at `CASH-2027-1001` for the 2027 membership year. Declining an application records no payment.

To decline a pending application, choose **Decline**, enter a reason of up to 500 characters, and choose **Confirm decline**. Both the applicant and TAGS receive the reason. Include only information you want the applicant to read. The TAGS alert also identifies the reviewing account, the member and the decision time. View the reviewer, reason and decision date under **Membership approvals → Declined applications**. Expand a row for contact, payment and review details.

1. Add `telanganastl.org` in [Resend Domains](https://resend.com/domains). Publish the sending records Resend supplies in Cloudflare DNS and wait for verification. Keep existing inbound mail routing intact. The sender is `TAGS Membership <membership@telanganastl.org>`. Replies go to the TAGS Gmail inbox.
2. Create a [Resend API key](https://resend.com/api-keys) with sending access limited to that domain. Save it as the `RESEND_API_KEY` repository secret in [GitHub Actions](https://github.com/ramg7830/TAGS-ORG/settings/secrets/actions). Keep keys out of source files and the frontend.
3. Apply migrations through 0021 using `npm run db:remote` before publishing. The deployment from `main` installs the key as a Worker secret. If you add or rotate it after release, rerun the deployment. Without a key, the dashboard shows a warning and the Worker leaves mail queued.
4. Open **Admin → Membership approvals** and refresh to check pending application emails. “Accepted by email provider” means the provider accepted the request. Use [Resend logs](https://resend.com/emails) to check delivery or bounces for approval and decline emails. Check failed notifications manually.

Local previews use a separate database and never inherit GitHub Actions secrets. `npm test` simulates delivery without contacting Resend. The [database guide](database/README.md) describes retries and expiration. Check [Resend limits](https://resend.com/pricing) before a large registration drive. Registration uses two emails, approval uses one and decline uses two.

### Sending real email from localhost

By default, local registrations queue notifications without sending. For live testing, run `npm run email:local` in a terminal in this repository. Enter a dedicated sending-only Resend key at the hidden prompt. This creates a private, Git-ignored `.dev.vars` file. If the file already exists, set `RESEND_API_KEY` there manually. Restart Wrangler with `npm start` and refresh **Admin → Members**. New applications and approvals now send real mail from this preview.

Use **Send queued emails** on a membership to process its due notifications. This can send real messages to the member and TAGS. The action skips previously accepted mail and respects the retry window. Local Wrangler does not run the scheduled retry automatically. Never paste keys into chat, commits or command arguments.

## Before publication

- **Team.** Confirm the names of the 13 founding trustees, the six Executive Committee roles and permission to publish headshots.
- **Membership.** Forms save registrations, RSVPs, volunteer selections and pledges. Configure membership emails above. Payment verification and follow-up for other forms are manual.
- **Events.** No upcoming date was confirmed during review. Keep the list empty until TAGS approves an announcement. A festival’s usual season or statehood anniversary is not a local event booking.
- **Contact and public links.** The [existing site](https://tagsstl.org/) listed `tags.stl@gmail.com` in both its contact area and footer. Confirm that someone still monitors the inbox. The social destinations on the existing site also appeared on the [Telugu Association of Saint Louis website](https://stltelugu.org/). Add profiles only after confirming they belong to TAGS.
- **Images.** Verify permission to use the crest and the two supplied community photos, including any needed participant consent. Check the third-party credits and usage terms below. Review Telugu spelling and caption context with a TAGS representative.
- **Domain.** The canonical URL and social previews use `https://telanganastl.org/`.

## Edit content

Admins publish events, trustees and officer assignments from the dashboard. Other site content comes from [src/content](src/content).

| What to change | Where and how |
| --- | --- |
| Organization, contact and social links | [organization.js](src/content/organization.js) holds the identity, welcome text, email, location and `socials`. Add verified entries as `{ name, url }`. Also update the no-script email and metadata in [index.html](index.html). |
| Team | Use **Admin → Trustees** to add a trustee. Only a Super-Admin can remove a trustee, which opens any office the person holds. Re-adding the same name restores the previous photo if one remains. Use **Executives Committee** to assign offices. |
| Profile photos | Under **Trustees**, select **Upload photo** or **Edit photo**. Choose a JPG, PNG or WebP file up to 10 MB, adjust the crop and select **Save photo**. For a new trustee, select **Use photo** and then **Add trustee**. See the [portrait guide](src/portraits/README.md). |
| Membership | Set plan names, fees in cents and the Zelle recipient in [membership.js](src/content/membership.js). Set the description, email subject and benefits in [organization.js](src/content/organization.js). |
| Events | Use Admin → Events. Save as a draft or publish to open the forms. Dates use St. Louis time. An event stays open until the end of its date. Removing a group hides it from new signups and retains previous volunteers. |
| Festivals, Telugu labels and culture | [traditions.js](src/content/traditions.js) pairs each story with a photo ID. Keep the `legacyId` values for old festival bookmarks. |
| Carousel, gallery and attribution | [photos.js](src/content/photos.js) defines the photos and the two ordered lists `slides` and `gallery`. Reorder IDs, or remove an ID from one list without changing the other. Gallery filters follow the categories in gallery order. |
| Links, icons and appearance | The main links are in [Header.jsx](src/components/Header.jsx). Components use named Lucide icons. Replace a decorative icon with an SVG under `public/` using an empty alt attribute. Patterns live in [public/patterns](public/patterns). Color variables and font declarations are in [base.css](src/styles/base.css). |

### Add or replace a photograph

1. Keep a high-quality original in [originals](originals). Use a new filename when replacing a photo so the old original remains available.
2. Add or update an entry in [photos.js](src/content/photos.js). Use a unique lowercase ID with letters, digits and hyphens, the exact `file` name, a short `title`, descriptive `alt`, `category`, and `credit.author`. For outside work include its `source`, `license` and `licenseUrl` inside `credit`. Check permission before including identifiable people. Leave the location out if unknown.
3. For a slide, include a brief `description` and add its ID to `slides`. For the gallery, add it to `gallery`. The optional CSS `position` controls the focal point when a photo is cropped. The `trim` on the current lunch photo removes its existing blurred sidebars. Remove that field if replacing the source.
4. Run `npm run images`, `npm test` and `npm run build`. Review the crop on a phone and a wide display. Keep the generated [media manifest](src/content/media.json) and [web assets](public/media) with the source. The image script removes obsolete size variants listed in its prior manifest and never deletes originals.

To retire a photo everywhere, remove every reference to its ID and its record before regenerating. The credits dialog includes every record in `photos`. Keep private or unapproved materials out of the project and repository.

### Update the logo or ornaments

Replace `originals/tags-logo.jpg` with the approved square crest and run `npm run images`. This generates the header and footer logo, PNG favicon and JPEG social image. The same command creates small and large WebP versions of the skyline illustration and the lamp. See [artwork sources and generation prompts](originals/ARTWORK.md).

## Images and references

- The original crest is the supplied `tags-logo.jpg`. The park and meal images match the old [park photo](https://tagsstl.org/images/community3.jpg) and [meal photo](https://tagsstl.org/images/community2.jpg). Those historic URLs may change if the domain is replaced. No specific TAGS event or date is claimed for either photo.
- The Bathukamma, Bonalu and General Body Meeting slides use supplied TAGS community photos. The festival and performance photos from Wikimedia Commons illustrate traditions in India. The food image illustrates a dish. They are not records of local TAGS events. [Photo data](src/content/photos.js) records the source file page, author and [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) link for each Commons image. The viewer and **Photo credits** display these credits. Web variants are resized, compressed and cropped for display, and carry the same stated license. Keep the credits with the images.
- Review the individual file pages before publication, especially the [Telangana Department of Language and Culture collection](https://commons.wikimedia.org/wiki/File:Oggu_Artists_Performance_at_Hyderabad_Mahankali_Bonalu_(28.07.2018)_01.jpg). Its pages include a permission notice alongside the Creative Commons terms and a Wikimedia permission record. Confirm intended use or substitute cleared TAGS photographs. Font and icon licenses are in [public/licenses](public/licenses).
- The [TAGS site](https://tagsstl.org/) informed content and identity. The [Global Telangana Association](https://www.globaltelangana.org/) inspired the framed stage and the [Telugu Association of Saint Louis](https://stltelugu.org/) informed navigation. No other association’s branding is used.
- Cultural references include Telangana Tourism’s [festivals](https://www.tourism.telangana.gov.in/page/festivals-and-fairs), [performing arts](https://www.tourism.telangana.gov.in/experience/culture-history) and [food](https://www.tourism.telangana.gov.in/experience/gastronomy), the [state profile](https://www.telangana.gov.in/about/state-profile/) and [Kamareddy’s description of sarva pindi](https://kamareddy.telangana.gov.in/culinary-delight/sarva-pindi/).

## Cloudflare Workers Static Assets

The [deployment workflow](.github/workflows/deploy.yml) runs on pushes to `main`. GitHub Actions installs locked dependencies with Node 24, runs the tests and builds the site. Only after those steps succeed does Wrangler publish the static site. This workflow leaves the database schema untouched.

Store `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` in [Actions repository secrets](https://github.com/ramg7830/TAGS-ORG/settings/secrets/actions). Only the deployment step receives these values. Check [deployment runs](https://github.com/ramg7830/TAGS-ORG/actions/workflows/deploy.yml) for results.

For manual deployment, use Node 24 and run `npm ci` from the project root. Sign in with `npx wrangler login` using the Cloudflare account that manages telanganastl.org. Run `npm run deploy` to test, build and publish the site. To check a build locally without publishing, run `npm run build && node scripts/deploy.mjs --dry-run`.

[wrangler.jsonc](wrangler.jsonc) serves static assets from `dist/` and handles API requests on [telanganastl.org](https://telanganastl.org/) and [www.telanganastl.org](https://www.telanganastl.org/). Cloudflare manages DNS and HTTPS for both custom domains. The site uses the root domain for search and sharing. After deployment check the homepage, gallery, team and [sharing image](https://telanganastl.org/media/tags-social.jpg).

## Worker and D1 deployment

Before releasing login privacy, apply migration 0015 and use the deployment workflow or `npm run deploy`. The [deployment script](scripts/deploy.mjs) generates a fresh RSA encryption key for each release and uploads `LOGIN_PRIVATE_JWK` as a Worker secret alongside the code. Never set `LOCAL_LOGIN` in production. No manual GitHub secret is needed for this key. The Worker rejects login attempts if its encryption secret is missing. An in-flight login across a release may need a retry.

The same Worker serves the static site and `/api/*`. The D1 binding in `wrangler.jsonc` points to `tags-org`. The site deploys from `main` only. Before merging database changes, review and apply backward-compatible migrations with `npm run db:remote`. The deployment workflow does not run schema migrations. Confirm an administrator has been provisioned before publishing. No real registrations or credentials belong in the repository.
