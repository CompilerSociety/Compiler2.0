use lettre::{
    AsyncSmtpTransport, AsyncTransport, Message, Tokio1Executor,
    message::header::ContentType,
    transport::smtp::authentication::Credentials,
};

use crate::{
    config::{Config, SmtpConfig},
    error::{AppError, AppResult},
};

pub struct Mailer {
    smtp: Option<(AsyncSmtpTransport<Tokio1Executor>, String)>,
    dev_log_otp: bool,
}

impl Mailer {
    pub fn new(cfg: &Config) -> Result<Self, String> {
        let smtp = match &cfg.smtp {
            None => None,
            Some(s) => Some((build_transport(s)?, s.from.clone())),
        };
        Ok(Mailer { smtp, dev_log_otp: cfg.dev_log_otp })
    }

    pub async fn send_login_code(&self, to: &str, society: &str, code: &str, minutes: i64) -> AppResult<()> {
        let Some((transport, from)) = &self.smtp else {
            // Only reachable with DEV_LOG_OTP=true (Config refuses to start otherwise).
            if self.dev_log_otp {
                tracing::warn!("DEV_LOG_OTP: login code for {to} is {code}");
                return Ok(());
            }
            return Err(AppError::internal("no mail transport configured"));
        };

        let body = format!(
            "Hi {society},\n\nYour VTable events portal login code is:\n\n    {code}\n\n\
             It expires in {minutes} minutes. If you did not try to sign in, ignore this email \
             and tell the Compiler Society team.\n"
        );
        let message = Message::builder()
            .from(from.parse().map_err(|e| AppError::internal(format!("SMTP_FROM: {e}")))?)
            .to(to.parse().map_err(|e| AppError::internal(format!("recipient: {e}")))?)
            .subject("Your VTable events portal login code")
            .header(ContentType::TEXT_PLAIN)
            .body(body)
            .map_err(AppError::internal)?;
        transport
            .send(message)
            .await
            .map_err(|e| AppError::internal(format!("smtp send: {e}")))?;
        Ok(())
    }
}

fn build_transport(s: &SmtpConfig) -> Result<AsyncSmtpTransport<Tokio1Executor>, String> {
    let creds = Credentials::new(s.username.clone(), s.password.clone());
    // 465 is implicit TLS; everything else (587, 25) upgrades with STARTTLS.
    let builder = if s.port == 465 {
        AsyncSmtpTransport::<Tokio1Executor>::relay(&s.host)
    } else {
        AsyncSmtpTransport::<Tokio1Executor>::starttls_relay(&s.host)
    }
    .map_err(|e| format!("SMTP_HOST: {e}"))?;
    Ok(builder.port(s.port).credentials(creds).build())
}
