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

## Login request privacy

Existing sign-in keys continue to work. On each sign-in, the browser obtains a 90-second challenge and encrypts the key with Web Crypto before submitting `email` and `encryptedKey`. A captured request cannot be reused after the Worker consumes its challenge. The browser still handles the original input, and HTTPS remains required. Treat session cookies, sign-in keys and browser traces as sensitive.

Run `npm run dev` for the local database migration and preview, or restart an already migrated preview with `npm start`. These commands enable an in-memory key for local use only. If a page was open during an upgrade, reload it before signing in. An older tab can still submit the previous request format, which the updated Worker rejects.

## Staff sign-ins and permissions

Existing admins retain full access. Under **Admin login → User access → Add user**, verify the person’s name and email, select permissions and choose **Create sign-in and email key**. TAGS sends the key directly to the user’s sign-in address through Resend. Admins see the email acceptance status only. Staff use the same login page as administrators.

Key emails require `RESEND_API_KEY` in the running Worker. A configured local preview also sends real emails, with keys valid only in the preview. A missing secret, rejection or timeout leaves the account unchanged. Provider acceptance does not confirm inbox delivery. If the message never arrives, verify the address and use **Email replacement key**. Keys cannot be retrieved from the dashboard.

Choose **Trustee profile** when adding staff to fill in their name and use their existing photo in the header. With **Match by full name**, an exact match to an active trustee links the sign-in automatically. For existing staff, choose **User access → Header photo** and select **Save photo link** to correct the match or switch to the profile icon. The shared TAGS admin keeps its icon. A missing photo also shows the icon.

Select permissions separately for each feature. Selecting all three gives full access to that feature’s existing tools. A blank row grants nothing. WRITE does not imply READ. Public registration, volunteering, RSVP and contribution forms remain available without a staff sign-in.

| Feature | READ | WRITE | DELETE |
| --- | --- | --- | --- |
| Members | Applications, contact information, payment references and email status | Approve or decline by application number and retry queued mail. Replacing an autofill code also requires READ. | No deletion tool |
| Events | All events, including drafts | Create events. Editing from the list also requires READ. | No deletion tool |
| Event RSVPs, Volunteers, Contributions | Each list has a separate grant. Contributions includes general pledges. | Public forms only | No deletion tool |
| Executives Committee | View current roles | Assign or replace an officer | Clear an assignment |
| Trustees | View trustees | Add a trustee. Updating photos from the list also needs access to that list. | Remove photos or trustees. Removing an officer also needs committee DELETE. |

Only admins manage access. Use **Edit access** to update permissions. Clear all boxes and choose **Revoke access** to prevent further sign-ins. **Email replacement key** sends a new key to the saved sign-in address and invalidates the old key after the provider accepts the email. Changes revoke existing sessions. Rotate the key before restoring access if the previous key should no longer work.

## Member ID and public forms

Choose **Family Annual** for up to four people including the applicant, or **Single Annual** for the applicant alone. The membership year follows the current calendar year in St. Louis. Enter age in whole years and choose a gender for everyone included. Use 0 for infants under one. Family details appear in admin review. The registration issues one Member ID to the primary contact.

Send $50 for Family Annual or $25 for Single Annual via Zelle to `tags.stl@gmail.com`. Enter the Zelle transaction ID on the application. Open the optional address section to include a mailing address. The receipt shows the short Member ID. Copy it and keep it private. The ID supports autofill while the application is pending. Approval and payment verification are separate decisions.

Enter contact details directly on the membership application. On RSVP, volunteer and contribution forms, enter your Member ID, registered phone or email, then select **GET**. After registration or confirmation, one detail works for 30 minutes in the same browser. Otherwise, confirm one other detail. For shared email and phone combinations, use your Member ID with either contact detail. Existing full codes still work. **Clear** resets the form. **Forget this browser** ends autofill on shared devices. The transaction ID and event-specific answers must be entered for each new submission.

Members can skip **GET** and enter their first name, last name, email and phone directly. When all four details match one membership contact, TAGS saves the short Member ID with the submission. Admins see it under **Signups**. Other entries are saved as guests.

An administrator can replace a lost code from **Members → Approved → Replace autofill code** after verifying the person. Share the replacement privately. The previous full code immediately stops working. The short ID stays the same.

## Membership email setup

New applications queue a receipt for the applicant and a review alert for `tags.stl@gmail.com`.

After verifying the Zelle payment, select **Approve**, check the fee and applicant, then select **Confirm approval**. This records **Amount Received** under **Members → Approved**. Both the member confirmation and the alert to `tags.stl@gmail.com` include this reason. Earlier approvals stay unchanged. The approval does not create a payment transaction. The alert identifies the member and the reviewer’s account name, login email and approval time in St. Louis. Use individual staff accounts to distinguish reviewers.

To decline a pending application, choose **Decline**, enter a reason of up to 500 characters, and choose **Confirm decline**. Both the applicant and TAGS receive the reason. Include only information you want the applicant to read. The TAGS alert also identifies the reviewing account, the member and the decision time. View the saved reason under **Members → Declined**.

1. Add `telanganastl.org` in [Resend Domains](https://resend.com/domains). Publish the sending records Resend supplies in Cloudflare DNS and wait for verification. Keep existing inbound mail routing intact. The sender is `TAGS Membership <membership@telanganastl.org>`. Replies go to the TAGS Gmail inbox.
2. Create a [Resend API key](https://resend.com/api-keys) with sending access limited to that domain. Save it as the `RESEND_API_KEY` repository secret in [GitHub Actions](https://github.com/ramg7830/TAGS-ORG/settings/secrets/actions). Keep keys out of source files and the frontend.
3. Apply migrations through 0015 using `npm run db:remote` before publishing. The deployment from `main` installs the key as a Worker secret. If you add or rotate it after release, rerun the deployment. Without a key, the dashboard shows a warning and the Worker leaves mail queued.
4. Open **Admin → Members** and refresh to check each email. “Accepted by email provider” means the provider accepted the request. Use [Resend logs](https://resend.com/emails) to check delivery or bounces. Check failed notifications manually.

Local previews use a separate database and never inherit GitHub Actions secrets. `npm test` simulates delivery without contacting Resend. The [database guide](database/README.md) describes retries and expiration. Check [Resend limits](https://resend.com/pricing) before a large registration drive. Each registration uses two emails and each approval or decline uses two more.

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
| Team | Use **Admin → Trustees** to add or remove a trustee. Removal opens any office the person holds. Re-adding the same name restores the previous photo if one remains. Use **Executives Committee** to assign offices. |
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
