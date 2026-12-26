# TAGS St. Louis

A standalone React 19 and Vite 6 site for the Telangana Association of Greater St. Louis. This folder contains its own source, dependency lockfile, artwork, photos and generated web assets. It can be moved into an empty repository without the older site.

## Run locally

Use Node.js 22.12 or newer and npm. Run these commands **inside `TAGS-ORG`**, where this README and package.json live.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. No accounts, credentials, environment variables, backend or database are required.

| Command | Purpose |
| --- | --- |
| `npm test` | Check event dates, contact links, photo references, source sizes, and generated files. |
| `npm run images` | Regenerate the local responsive images and media manifest after changing source files. |
| `npm run build` | Produce the static website in `dist/`. |
| `npm run preview` | Serve the most recent production build locally. |

## Before publication

- **Team.** Confirm the names of the 13 founding trustees, the six Executive Committee roles and permission to publish headshots.
- **Membership.** The prior site listed a $50 annual family rate and left life membership pricing pending. Rates and benefits are deliberately absent from this design. Confirm availability, dues, eligibility and benefits before adding them. The membership, volunteer, sponsorship and event links open email drafts. No registration, payment or message submission takes place on this site.
- **Events.** No upcoming date was confirmed during review. Keep the list empty until TAGS approves an announcement. A festival’s usual season or statehood anniversary is not a local event booking.
- **Contact and public links.** The [existing site](https://tagsstl.org/) listed `tags.stl@gmail.com` in both its contact area and footer. Confirm that someone still monitors the inbox. The social destinations on the existing site also appeared on the [Telugu Association of Saint Louis website](https://stltelugu.org/). Add profiles only after confirming they belong to TAGS.
- **Images.** Verify permission to use the crest and the two supplied community photos, including any needed participant consent. Check the third-party credits and usage terms below. Review Telugu spelling and caption context with a TAGS representative.
- **Domain.** The canonical URL and social previews use `https://telanganastl.org/`.

## Edit content

All visitor content comes from local modules under [src/content](src/content). Changes to text, photo order and confirmed events do not require image regeneration.

| What to change | Where and how |
| --- | --- |
| Organization, contact and social links | [organization.js](src/content/organization.js) holds the identity, welcome text, email, location and `socials`. Add verified entries as `{ name, url }`. Also update the no-script email and metadata in [index.html](index.html). |
| Team | Edit `committee` and `trustees` in [organization.js](src/content/organization.js). Each person has a unique ID, a name and, for an officer, a role. The Founding Trustees section lists Executive Committee members first, followed by the other trustees. Enter officers only in `committee` so each appears once in the trustee list. Committee cards use role icons. Use `name: null` only for a confirmed open position. An empty group is hidden. If both groups are empty, the section offers an email link. |
| Profile photos | Save a web-ready headshot in [src/portraits](src/portraits/) using the person’s ID as the filename. See the [portrait guide](src/portraits/README.md) for all 13 filenames. No edits to the layout or gallery are needed. |
| Membership | Set the description, email subject, optional approved `rate` text and `benefits` list in [organization.js](src/content/organization.js). Keep `rate: null` and `benefits: []` to hide them. |
| Events | Add approved records to [events.js](src/content/events.js). Each needs a unique `id`, a `title` and a valid `date` in `YYYY-MM-DD` format. Optional `time`, `venue` and `details` are public text. Include the time zone in the time label. Only dates on or after today in America/Chicago are listed, earliest first. |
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

For manual deployment, use Node 24 and run `npm ci` from the project root. Sign in with `npx wrangler login` using the Cloudflare account that manages telanganastl.org. Run `npm run deploy` to test, build and publish the site. To check a build locally without publishing, run `npm run build && npx wrangler deploy --dry-run`.

[wrangler.jsonc](wrangler.jsonc) serves only `dist/` on [telanganastl.org](https://telanganastl.org/) and [www.telanganastl.org](https://www.telanganastl.org/). Cloudflare manages DNS and HTTPS for both custom domains. The site uses the root domain for search and sharing. After deployment check the homepage, gallery, team and [sharing image](https://telanganastl.org/media/tags-social.jpg).

## Future API

[getSiteContent()](src/content/index.js) assembles the local records and resolves photo references before [App.jsx](src/App.jsx) renders. An API adapter can return the same object with `organization`, `committee`, `trustees`, `membership`, `events`, `festivals`, `culture`, `slides`, `gallery` and `images`. A team member’s optional `photo` URL takes precedence over the local portrait for their ID. Gallery and festival photos carry alt text, credits, `width`, `height`, `src` and `srcSet`. If the adapter becomes asynchronous, load and validate that response at the app boundary and add pending and error states. Keep credentials, private records, payment processing and any database connection on a server.

## Browser checks

With `npm run dev` running, open `/tests/accessibility.html` on the local server for a development-only axe scan. Reload it at a phone width to include the open navigation. This test page is excluded from production. Automated checks cannot establish full accessibility, particularly contrast over photos.

For a release review, use `npm run preview`. Verify the skip link, menu, in-page navigation, all five email destinations, the empty or populated event state, the culture accordion and the credits. Test the carousel with arrows, indicators, swipe and optional playback. It starts paused and pauses again when you navigate manually or leave it. Test every gallery filter, navigate inside the viewer, and press Escape to check that focus returns. Check small screens, 200% zoom, reduced motion, font fallbacks and photo captions over light areas.
