# Christmas event coupon

A small web page that works as gift wrapping for an event coupon. The person who gets it:

1. enters their coupon code,
2. unwraps the present,
3. reads your message,
4. selects every date they could make,
5. picks between the remaining events, two cards at a time, until one is left,
6. gets a coupon for that event, which they can add to their calendar (.ics), print, or send back to you by email.

The code and their choice are kept in the browser, so opening the page again skips the code and shows the coupon.

## Coupons and codes

Each coupon is one JSON file in `coupons/`, and its file name is the code:
`coupons/mama.json` opens with the code `mama`.

- Codes may contain letters, digits and `-`. Name the file in lowercase: whatever the person types is turned into lowercase and spaces are dropped, so `MAMA` and `Mama` work too. Web hosts treat `MAMA.json` and `mama.json` as different files (your Mac doesn't), so an uppercase file name works locally but not online.
- To add a coupon, copy an existing file, rename it to the new code and edit it.
- To change a code, rename the file.
- There is no list of codes anywhere, so nobody can look up other people's codes. Use codes that are hard to guess (not just a name).

## Edit a coupon

| Field | Meaning |
|---|---|
| `to`, `from` | Names on the gift tag and the signature |
| `title`, `message` | Text shown after unwrapping |
| `couponNote` | Small print on the coupon |
| `replyTo` | Your email address. If set, a "Meine Wahl senden" button opens a prefilled email. Leave it empty to hide the button. |
| `language` | Locale for date formatting, e.g. `de-DE` or `en-GB` |
| `events[]` | `id`, `title`, `category`, `venue`, `address`, `description`, optional `image` (URL), `url`, and `dates`. `address` and `url` only go into the calendar file. |

Dates are `"2027-01-16"` or `"2027-01-16T19:00"`. Dates in the past are ignored.
The buttons and headings are in German, in `index.html` and `app.js`.

## Run it

The page loads the coupon files with `fetch`, so it needs a web server; opening `index.html` directly doesn't work.

```sh
python3 -m http.server 8000
# then open http://localhost:8000
```

To give it away, upload the folder to any static host (GitHub Pages, Netlify Drop, …) and send the link and the code.
Pick a host that doesn't list folder contents (GitHub Pages and Netlify don't), otherwise `coupons/` shows every code.

Before you send it, clear your own test runs: click "Von vorn beginnen" on the coupon page and "Anderen Code eingeben" on the present, or clear the site data.
