# AWS deployment

Everything for running the Rust backend (`../events-backend`: society events
and the WhatsApp → Gemini bus schedule) on AWS lives in this folder.

The backend is one container image (see `../events-backend/Dockerfile`) plus a
MySQL database. This folder is empty of infrastructure code for now; the notes
below list what has to be decided and set up.

## What the backend needs from AWS

| Need | Suggested AWS service | Notes |
|---|---|---|
| Run the container | App Runner (simplest), ECS Fargate, or one EC2 instance | App Runner gives a public HTTPS address with no extra setup. The WhatsApp webhook needs that HTTPS address. |
| Image registry | ECR | `docker build` in `events-backend`, then push the image to ECR. |
| MySQL 8 database | RDS for MySQL (or Aurora MySQL) | Keep it private. Let only the backend reach it. Start with the smallest size. |
| Secrets | Secrets Manager or SSM Parameter Store | `DATABASE_URL`, `SMTP_PASSWORD`, `GEMINI_API_KEY`, `WHATSAPP_APP_SECRET`, `WHATSAPP_ACCESS_TOKEN`, `BUS_ADMIN_TOKEN`. Never bake these into the image. |
| Email the login codes | SES (SMTP) | Fill `SMTP_HOST`, `SMTP_PORT=587`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM`. A new SES account is in sandbox mode: it can only email addresses you have verified, so request production access before real societies sign in. |
| Poster images | See "Posters" below | Needs a decision. |
| Own domain and HTTPS | Route 53 + ACM (or the App Runner custom domain) | For example `api.vtable.site`. Set `PUBLIC_BASE_URL` to it. |
| Logs and alarms | CloudWatch | The backend logs to stdout. |

## Posters need a decision

The backend currently saves uploaded posters to a folder on its own disk
(`UPLOAD_DIR`). On App Runner and Fargate that disk is wiped whenever the
service redeploys or restarts, so posters would disappear.

Pick one:

1. **Store posters in S3.** The right fix for containers. It needs a small code change in the backend (upload to a bucket, serve through CloudFront or the bucket). Not built yet.
2. **Run on one EC2 instance with an EBS disk.** Works with the code as it is, but you manage the server yourself.
3. **ECS Fargate with an EFS volume.** Works with the code as it is, more setup than App Runner.

The bus feature does not store pictures, so it is not affected.

## Settings to set in AWS

The full list with explanations is in `../events-backend/.env.example`. At
minimum:

- `DATABASE_URL` (RDS; add `?ssl-mode=REQUIRED`)
- `PUBLIC_BASE_URL`, `PORTAL_ORIGINS`
- `SMTP_*` (SES)
- `GEMINI_API_KEY`
- `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_ALLOWED_SENDERS`
- `BUS_ADMIN_TOKEN` (32+ characters)

Leave `DEV_LOG_OTP` unset in AWS.

## After it is live

1. Create the first society account from the command line (a one-off task or a shell on the instance): `vtable-events-api create-society --name "..." --email "..."`.
2. Add the webhook in Meta: `https://<your API>/webhooks/whatsapp` (steps in `../events-backend/README.md`).
3. Set `BUS_API` in `../web/js/mobile.js` to `https://<your API>/api/bus` so VTable's My bus screen reads it.
4. Check `https://<your API>/api/health`; it answers `{"ok": true}` when the database is reachable.

## Open questions

- Which compute option: App Runner, Fargate or EC2?
- Which AWS region? A region near Pakistan (for example Mumbai `ap-south-1` or UAE `me-central-1`) keeps delays low.
- Posters: S3 (needs a code change) or a persistent disk?
- Will the events portal website be hosted on AWS too (S3 + CloudFront) or elsewhere?
