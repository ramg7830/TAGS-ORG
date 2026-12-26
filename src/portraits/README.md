# Team portrait guide

Trustees use portraits. Executive Committee cards use role icons. Put approved, web-ready headshots in this folder. Use one file per person. The site shows initials in the gold frame until a portrait loads. To return to initials, move the image out of this folder and rebuild.

Use the filename below or replace the `.jpg` extension with `.jpeg`, `.png`, `.webp` or `.avif`. Keep the extension lowercase. A square photo around 320 × 320 pixels, with the face centered and room for the circular crop, works well.

| Name | Role | Example filename |
| --- | --- | --- |
| Sharath Rao | President | `sharath-rao.jpg` |
| Rakesh Mora | Vice President | `rakesh-mora.jpg` |
| Vinay Bele | Secretary | `vinay-bele.jpg` |
| Rameshwar Gudimalla | Treasurer | `rameshwar-gudimalla.jpg` |
| Sridhar Nadhikudi | Parliamentarian | `sridhar-nadhikudi.jpg` |
| Kavitha Palle | Cultural Committee Chair | `kavitha-palle.jpg` |
| Venkat Chintal | Founding Trustee | `venkat-chintal.jpg` |
| Srinivas Sade | Founding Trustee | `srinivas-sade.jpg` |
| Praveen Chinta | Founding Trustee | `praveen-chinta.jpg` |
| Praveen Singirikonda | Founding Trustee | `praveen-singirikonda.jpg` |
| Naveen Chepuri | Founding Trustee | `naveen-chepuri.jpg` |
| Nand K. Rai | Founding Trustee | `nand-rai.jpg` |
| Vinay Kanth Rao | Founding Trustee | `vinay-kantha-rao.jpg` |

Preview the result at the Our Team section (`#members`) on your local site. Run `npm test` to check for unassigned, duplicate and unreadable photos, then `npm run build` to refresh the static site. Vite picks up the files automatically. The gallery image script does not resize them.

Manage names in **Admin → Trustees**. The table above lists the original portraits. New trustees display initials. Removing someone hides their card, and re-adding the same name restores their original photo. Remove obsolete image files separately when needed. Only include images cleared for public use.
