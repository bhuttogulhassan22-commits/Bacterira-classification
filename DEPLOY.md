# Deploy guide (GitHub + Cloudflare Pages, Apps Script backend)

Follow the steps in order. The same pattern as Qabooliyat Education and Qabooliyat Notes.

## 1. Front end on GitHub
1. Create a new public repo, for example `bacteria-classifier`.
2. Upload every file in this folder (index.html, admin.html, app.js, core.js, gen.js, robots.txt, sitemap.xml, .gitignore, DEPLOY.md).
3. Do NOT upload `backend/Code.gs`, and do not put any key or password in any file.

## 2. Cloudflare Pages
1. Cloudflare dashboard > Workers & Pages > Create > Pages > Connect to Git. Pick the repo.
2. Build command: leave EMPTY. Build output directory: `/` (root). No framework preset.
3. Project name `bacteria-classifier` gives https://bacteria-classifier.pages.dev
4. If you choose another name, change the URL in `index.html` (canonical link), `sitemap.xml` and `robots.txt` to match. A mismatch here causes the same Search Console trouble as before.

## 3. Results backend (Apps Script)
1. Create a Google Sheet. Copy its ID from the URL (the long part between `/d/` and `/edit`).
2. Go to script.google.com > New project (a NEW project, not the Qabooliyat one).
3. Paste the whole of `backend/Code.gs` into it. Save.
4. Project Settings > Script properties, add:
   - `SHEET_ID` = the Sheet ID
   - `ADMIN_KEY` = a long random string (at least 20 characters). Keep it private.
5. Deploy > New deployment (first time only) > type Web app.
   - Execute as: Me
   - Who has access: Anyone
6. Copy the Web app URL (ends with `/exec`).
7. Paste it into `app.js` (`API_URL`) and into `admin.html` (`API_URL`). Commit. Cloudflare redeploys automatically.
8. Later changes to Code.gs: Deploy > Manage deployments > Edit > New version. Do not create a new deployment, or the URL changes.

## 4. Test
1. Open https://bacteria-classifier.pages.dev, press Classify. The status line should say "Counts saved".
2. Open https://bacteria-classifier.pages.dev/admin.html, enter the admin key, press Load results.
3. Check the Sheet. A new row should appear with no image in it.

## 5. Search Console (learn from the Qabooliyat steps)
1. Add a URL-prefix property for https://bacteria-classifier.pages.dev/ (not a Domain property, because pages.dev DNS cannot be edited).
2. Verify with the HTML tag, placed inside `<head>` of index.html, and confirm with Ctrl+U on the live site.
3. Submit `sitemap.xml`. Request indexing for the homepage.

## Notes
- Results saved are counts only. There is no login and no personal data.
- The admin page is hidden from search by `noindex` and `robots.txt`, but that is not security. The key is what protects it.
- Accuracy numbers in the sheet are only for the built-in synthetic sample. Do not report them as real-slide accuracy.
