# Trustee photos

Sign in at `/#admin` and open **Trustees**. Use only photos cleared for public display.

1. For an existing trustee, choose **Upload photo** or **Edit photo**. For a new trustee, enter their name and select **Add photo (optional)**.
2. Choose a JPG, PNG or WebP file up to 10 MB. Check the circular preview. For a rectangular image, move the slider to position the square crop.
3. Select **Save photo**. For a new trustee, choose **Use photo** and then **Add trustee**.
4. Open **Our Team** at `/#members` to check the result. The Executive Committee cards use office icons.

The browser sends only a 320 × 320 JPEG of up to 100 KB. D1 holds one image per trustee. No rebuild is needed for photo changes.

To display initials, use **Edit photo → Remove photo → Confirm removal**. Removing a trustee from the roster hides their photo and keeps it for reinstatement. To delete the stored image as well, remove the photo first.

## Original source files

This directory contains the original approved portraits for database setup. The [import script](../../scripts/import-portraits.mjs) matches each filename to a founding trustee ID. It skips previously uploaded or removed photos. The source files remain in Git and are separate from the images managed in D1.
