# VTable events and bus API

Backend for two VTable features, deployed separately from the VTable site:

- **Societies event portal.** Societies sign in to a separately deployed portal and post their events; VTable reads the public list.
- **Bus schedule.** The daily timetable arrives as a picture on WhatsApp, Gemini reads it, and VTable's My bus screen shows the result (see [Bus schedule](#bus-schedule)).

- Rust (axum + sqlx), MySQL 8 (MariaDB 10.6+ also works)
- Its own database, separate from VTable's MongoDB
- Schema is created and upgraded automatically on start (`migrations/`)

## How sign-in works

Society accounts are created by the Compiler Society team from the command
line. There is no sign-up endpoint.

1. `POST /api/auth/login` with the society email and password.
2. If they are right, a 6-digit code is emailed to the society address.
3. `POST /api/auth/verify` with that code returns a session token.
4. The portal sends `Authorization: Bearer <token>` on every signed-in call.

Protections:

- Passwords are hashed with Argon2id. Codes and session tokens are stored only as SHA-256 hashes.
- Five wrong passwords lock the account for 15 minutes.
- A code expires after 10 minutes, allows 5 tries, and works once. Asking for a new code replaces the old one, at most once a minute.
- Unknown emails get the same answer, in about the same time, as wrong passwords.
- Sessions last 12 hours. Resetting a password or deactivating a society signs it out everywhere.
- Every event query is scoped to the signed-in society.
- Posters are checked by their bytes (PNG, JPEG or WebP only, 5 MB max) and saved under random names.
- Signed-in endpoints only accept browser calls from `PORTAL_ORIGINS`.

## Run it locally

You need Rust and a MySQL server.

```powershell
copy .env.example .env      # then edit DATABASE_URL; set DEV_LOG_OTP=true for local use
cargo run -- create-society --name "Compiler Society" --email cs@example.com
cargo run                   # serves on BIND_ADDR (default 0.0.0.0:8080)
```

With `DEV_LOG_OTP=true`, login codes are printed to the log instead of
emailed. The server refuses to start without SMTP settings unless this is set.
Never set it in production.

With Docker, `docker compose up --build` starts MySQL and the API together.

## Admin commands

```powershell
vtable-events-api create-society --name "GDSC" --email gdsc@example.com
vtable-events-api reset-password --email gdsc@example.com
vtable-events-api deactivate --email gdsc@example.com
vtable-events-api activate --email gdsc@example.com
vtable-events-api list-societies
```

`create-society` and `reset-password` print a generated password. To choose
one instead, put it in an environment variable and pass its name with
`--password-env NAME`, so it never appears in your shell history. Passwords
need at least 12 characters.

## API

Times are RFC 3339. Send them with an offset (for example
`2026-12-20T18:00:00+05:00`). Responses are in UTC (`...Z`).

Errors look like `{"error": {"code": "bad_request", "message": "..."}}`.
The message is safe to show to the user.

### Public (no sign-in, any origin)

| Method | Path | Notes |
|---|---|---|
| GET | `/api/health` | `{"ok": true}` when the database answers |
| GET | `/api/events?limit=50&society_id=` | Upcoming and in-progress events, soonest first. `limit` is 1–100. Cancelled events are included with `status: "cancelled"`. |
| GET | `/api/events/{id}` | One event |
| GET | `/posters/{file}` | Poster images (links come in `poster_url`) |

An event looks like this:

```json
{
  "id": "6f0c…",
  "title": "Hack Night",
  "description": "Bring a laptop.",
  "venue": "Auditorium",
  "starts_at": "2026-12-20T13:00:00.000Z",
  "ends_at": "2026-12-20T17:00:00.000Z",
  "registration_url": "https://forms.gle/…",
  "poster_url": "https://events-api.example.com/posters/1b2c….webp",
  "status": "published",
  "society": { "id": "…", "name": "Compiler Society" },
  "created_at": "…",
  "updated_at": "…"
}
```

An event without `ends_at` stays in the public list until 3 hours after it starts.

### Sign-in

| Method | Path | Body | Returns |
|---|---|---|---|
| POST | `/api/auth/login` | `{"email", "password"}` | `{"challenge_id", "email_hint", "expires_in_seconds"}` |
| POST | `/api/auth/verify` | `{"challenge_id", "code"}` | `{"token", "expires_at", "society"}` |
| POST | `/api/auth/logout` | — | `{"ok": true}` |
| GET | `/api/me` | — | `{"society"}` |

### Society events (signed in)

| Method | Path | Body |
|---|---|---|
| GET | `/api/society/events` | — (all of the society's events, newest first) |
| POST | `/api/society/events` | event fields, below |
| GET | `/api/society/events/{id}` | — |
| PUT | `/api/society/events/{id}` | event fields (full replace) |
| DELETE | `/api/society/events/{id}` | — (also deletes the poster) |
| POST | `/api/society/events/{id}/poster` | `multipart/form-data`, image in field `poster` |
| DELETE | `/api/society/events/{id}/poster` | — |

Event fields:

| Field | Rules |
|---|---|
| `title` | required, 3–160 characters |
| `description` | optional, up to 4000 characters |
| `venue` | required, 2–160 characters |
| `starts_at` | required. When creating, it can't be more than an hour in the past. At most 2 years ahead. |
| `ends_at` | optional, after `starts_at`, within 14 days of it |
| `registration_url` | optional, `http(s)://` only |
| `status` | `published` (default) or `cancelled` |

A society can have at most 100 upcoming events.

## Bus schedule

The bus times change every day, so nobody types them in. Someone sends the
timetable picture to the WhatsApp number, and a few seconds later it is on VTable.

```
WhatsApp picture ─▶ POST /webhooks/whatsapp ─▶ download picture ─▶ Gemini reads it
                                                                        │
VTable My bus screen ◀── GET /api/bus ◀── MySQL ◀── checked and cleaned ◀┘
```

### What gets stored

Gemini's answer is never trusted. It is parsed, then each route, stop and time
is cleaned: times become 24-hour `HH:MM`, duplicates are dropped, names are
length-limited, and stops with no times are removed. If nothing usable is left,
the picture is rejected and the previous schedule stays up. A schedule whose
date is more than 3 days from today is treated as a misread and filed under today.

If a day's schedule is posted twice, the later one wins. `GET /api/bus` returns
today's schedule, or the latest earlier one if today's has not arrived yet (the
app then shows its "schedule is for another day" warning). Old schedules are
deleted after 60 days.

### `GET /api/bus` (public, any origin)

```json
{
  "date": "2026-12-14",
  "updated_at": "2026-12-14T02:31:07.000Z",
  "notice": "Route 3 is running late",
  "routes": [{
    "id": "route-1-saddar",
    "name": "Route 1 - Saddar",
    "notice": null,
    "from_uni": ["15:30", "17:30"],
    "stops": [{ "name": "Committee Chowk", "to_uni": ["06:58", "07:58"] }]
  }]
}
```

This is exactly what VTable's `BUS_API` placeholder in `web/js/mobile.js`
expects. Set it to this URL (`.../api/bus`) when the API is live. With no
schedule yet it returns `"routes": []`, which the app shows as "coming soon".
`to_uni` is when the bus reaches a stop on the way to uni; `from_uni` on a route
is when it leaves uni. A stop only gets its own `from_uni` if the picture gave
that stop a separate return time.

### Connecting WhatsApp (when you are ready)

1. In Meta for Developers, create an app and add the **WhatsApp** product.
2. Under WhatsApp → Configuration, set the webhook URL to
   `https://<your API>/webhooks/whatsapp`, and the verify token to the same
   string as `WHATSAPP_VERIFY_TOKEN`. Subscribe to the **messages** field.
3. Copy the app secret (App settings → Basic) into `WHATSAPP_APP_SECRET`.
4. Create a permanent access token for a system user and put it in `WHATSAPP_ACCESS_TOKEN`.
5. Put the phone numbers allowed to post (digits only, with country code) in `WHATSAPP_ALLOWED_SENDERS`.
6. Put a Gemini key in `GEMINI_API_KEY`.

The Cloud API cannot join WhatsApp groups. Whoever posts the schedule sends the
picture straight to the business number (a photo, or a photo sent as a file).

Protections: every webhook call must carry a valid Meta signature; pictures
from numbers that are not on the allow list are ignored; each WhatsApp message
is processed once even if Meta redelivers it; at most 30 pictures are read per
hour; downloads are size-limited and only taken from Meta's own domains; the
Gemini key travels in a header and never appears in logs.

### Admin endpoints

Enabled only when `BUS_ADMIN_TOKEN` (32+ characters) is set. Send it as
`Authorization: Bearer <token>`.

| Method | Path | |
|---|---|---|
| POST | `/api/admin/bus/upload` | multipart, picture in field `image`. Same path as WhatsApp. Returns the cleaned schedule. |
| POST | `/api/admin/bus/schedule` | JSON schedule (`schedule_date`, `notice`, `routes[]`), for when a picture cannot be read. Same cleaning rules. |
| GET | `/api/admin/bus/ingests` | The last 50 pictures received and whether each worked. Sender numbers are shown as the last 4 digits only. |

```powershell
curl.exe -X POST https://<api>/api/admin/bus/upload -H "Authorization: Bearer $env:BUS_ADMIN_TOKEN" -F "image=@timetable.jpg"
```

## Deploying

The API is one binary plus a folder of posters.

- **Database:** any MySQL 8 server. Create an empty database and a user that can create tables in it, then put the connection string in `DATABASE_URL`. Add `?ssl-mode=REQUIRED` if the provider needs TLS.
- **Posters:** `UPLOAD_DIR` must be on a persistent disk. On hosts that wipe the filesystem on each deploy, attach a disk or volume and point `UPLOAD_DIR` at it.
- **Email:** any SMTP account that can send from the address in `SMTP_FROM`. For Gmail, use an app password.
- **URLs:** set `PUBLIC_BASE_URL` to the API's public address. Set `PORTAL_ORIGINS` to the portal's address, for example `https://events.vtable.site`.
- **Container:** the `Dockerfile` builds a small image that runs as a non-root user and serves on port 8080.
