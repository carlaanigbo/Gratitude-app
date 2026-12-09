# Gratitude app

A Christian gratitude app: daily verse, shared gratitude feed, 24-hour prayer wall, private journal.
It is an installable web app (PWA) that runs on any phone. Store apps come later.

## How it fits together (all free)

| Part | Service | What it does |
|---|---|---|
| The app itself | GitHub Pages | Hosts these files at a free web address |
| Accounts and data | Supabase (free plan) | Sign-in, posts, hearts, prayers, journals, verses |
| Admin | Google Sheet + Apps Script | Delete posts, answer personal prayer requests, edit verses, daily archive |

## Files

- `index.html`, `styles.css`, `js/` – the app (no build step needed)
- `config.js` – the only file to edit: Supabase project URL and publishable (anon) key
- `supabase/setup.sql` – run once in Supabase > SQL Editor (tables, security rules, 366 daily verses)
- `admin/Code.gs` – paste into the admin Google Sheet's Apps Script
- `sw.js`, `manifest.webmanifest`, `icons/` – make the app installable and work offline

## Supabase settings

- Authentication > Sign In / Providers > Email: turn **Confirm email** off until a custom SMTP sender is set
  (Supabase's built-in email only sends to project team members). Password reset emails also need custom SMTP.
- Authentication > URL Configuration: set Site URL to the GitHub Pages address.

## Updating the app

Edit files on GitHub, then bump `VERSION` in `sw.js` so installed phones fetch the new version.

Scripture: World English Bible (public domain). Ambience sounds are generated live in the browser.
