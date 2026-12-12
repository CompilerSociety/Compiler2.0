# VTable events API

Backend for the societies event portal. Societies sign in to a separately
deployed portal and post their events; VTable reads the public list.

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

## Deploying

The API is one binary plus a folder of posters.

- **Database:** any MySQL 8 server. Create an empty database and a user that can create tables in it, then put the connection string in `DATABASE_URL`. Add `?ssl-mode=REQUIRED` if the provider needs TLS.
- **Posters:** `UPLOAD_DIR` must be on a persistent disk. On hosts that wipe the filesystem on each deploy, attach a disk or volume and point `UPLOAD_DIR` at it.
- **Email:** any SMTP account that can send from the address in `SMTP_FROM`. For Gmail, use an app password.
- **URLs:** set `PUBLIC_BASE_URL` to the API's public address. Set `PORTAL_ORIGINS` to the portal's address, for example `https://events.vtable.site`.
- **Container:** the `Dockerfile` builds a small image that runs as a non-root user and serves on port 8080.
