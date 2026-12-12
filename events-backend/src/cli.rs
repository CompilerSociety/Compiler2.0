//! Admin commands. Society accounts are created by the Compiler Society team
//! from this command line, never through the API.

use chrono::Utc;
use clap::{Parser, Subcommand};
use sqlx::MySqlPool;
use uuid::Uuid;

use crate::{auth, validate};

#[derive(Parser)]
#[command(name = "vtable-events-api", about = "VTable societies event portal backend")]
pub struct Cli {
    #[command(subcommand)]
    pub command: Option<Command>,
}

#[derive(Subcommand)]
pub enum Command {
    /// Run the HTTP API (the default).
    Serve,
    /// Create a society account. Prints a generated password if none is given.
    CreateSociety {
        #[arg(long)]
        name: String,
        #[arg(long)]
        email: String,
        /// Read the password from this environment variable instead of generating one.
        #[arg(long)]
        password_env: Option<String>,
    },
    /// Set a new password (generated unless --password-env is given) and sign the society out everywhere.
    ResetPassword {
        #[arg(long)]
        email: String,
        #[arg(long)]
        password_env: Option<String>,
    },
    /// Block a society from signing in and end its sessions. Its events stop being listed.
    Deactivate {
        #[arg(long)]
        email: String,
    },
    /// Allow a deactivated society to sign in again.
    Activate {
        #[arg(long)]
        email: String,
    },
    /// List society accounts.
    ListSocieties,
}

fn password_from(env_name: &Option<String>) -> Result<(String, bool), String> {
    match env_name {
        Some(name) => {
            let p = std::env::var(name).map_err(|_| format!("environment variable {name} is not set"))?;
            validate::check_password_strength(&p).map_err(|e| e.to_string())?;
            Ok((p, false))
        }
        None => Ok((auth::random_password(), true)),
    }
}

pub async fn run(db: &MySqlPool, command: Command) -> Result<(), String> {
    let now = Utc::now().naive_utc();
    match command {
        Command::Serve => unreachable!("handled by main"),
        Command::CreateSociety { name, email, password_env } => {
            let name = validate::text("Name", &name, 2, 120).map_err(|e| e.to_string())?;
            let email = validate::normalize_email(&email);
            if !validate::valid_email(&email) {
                return Err("that email address is not valid".into());
            }
            let (password, generated) = password_from(&password_env)?;
            let hash = auth::hash_password(password.clone()).await.map_err(|e| e.to_string())?;
            let id = Uuid::new_v4().to_string();
            let result = sqlx::query(
                "INSERT INTO societies (id, name, email, password_hash, active, failed_logins, created_at, updated_at) \
                 VALUES (?, ?, ?, ?, 1, 0, ?, ?)",
            )
            .bind(&id)
            .bind(&name)
            .bind(&email)
            .bind(&hash)
            .bind(now)
            .bind(now)
            .execute(db)
            .await;
            match result {
                Ok(_) => {}
                Err(sqlx::Error::Database(e)) if e.is_unique_violation() => {
                    return Err("a society with that name or email already exists".into());
                }
                Err(e) => return Err(e.to_string()),
            }
            println!("Created society \"{name}\" <{email}> (id {id}).");
            if generated {
                println!("Password: {password}");
                println!("Share it privately. It is not stored anywhere in readable form.");
            }
        }
        Command::ResetPassword { email, password_env } => {
            let email = validate::normalize_email(&email);
            let (password, generated) = password_from(&password_env)?;
            let hash = auth::hash_password(password.clone()).await.map_err(|e| e.to_string())?;
            let id = society_id(db, &email).await?;
            sqlx::query("UPDATE societies SET password_hash = ?, failed_logins = 0, locked_until = NULL, updated_at = ? WHERE id = ?")
                .bind(&hash)
                .bind(now)
                .bind(&id)
                .execute(db)
                .await
                .map_err(|e| e.to_string())?;
            end_sessions(db, &id).await?;
            println!("Password reset for {email}; existing sessions were signed out.");
            if generated {
                println!("New password: {password}");
            }
        }
        Command::Deactivate { email } => {
            let id = society_id(db, &validate::normalize_email(&email)).await?;
            set_active(db, &id, false).await?;
            end_sessions(db, &id).await?;
            println!("Deactivated {email}.");
        }
        Command::Activate { email } => {
            let id = society_id(db, &validate::normalize_email(&email)).await?;
            set_active(db, &id, true).await?;
            println!("Activated {email}.");
        }
        Command::ListSocieties => {
            let rows: Vec<(String, String, String, bool)> =
                sqlx::query_as("SELECT id, name, email, active FROM societies ORDER BY name")
                    .fetch_all(db)
                    .await
                    .map_err(|e| e.to_string())?;
            if rows.is_empty() {
                println!("No societies yet.");
            }
            for (id, name, email, active) in rows {
                println!("{id}  {:<9} {name} <{email}>", if active { "active" } else { "inactive" });
            }
        }
    }
    Ok(())
}

async fn society_id(db: &MySqlPool, email: &str) -> Result<String, String> {
    let row: Option<(String,)> = sqlx::query_as("SELECT id FROM societies WHERE email = ?")
        .bind(email)
        .fetch_optional(db)
        .await
        .map_err(|e| e.to_string())?;
    row.map(|(id,)| id).ok_or_else(|| format!("no society with email {email}"))
}

async fn set_active(db: &MySqlPool, id: &str, active: bool) -> Result<(), String> {
    sqlx::query("UPDATE societies SET active = ?, updated_at = ? WHERE id = ?")
        .bind(active)
        .bind(Utc::now().naive_utc())
        .bind(id)
        .execute(db)
        .await
        .map(|_| ())
        .map_err(|e| e.to_string())
}

async fn end_sessions(db: &MySqlPool, id: &str) -> Result<(), String> {
    sqlx::query("DELETE FROM sessions WHERE society_id = ?")
        .bind(id)
        .execute(db)
        .await
        .map(|_| ())
        .map_err(|e| e.to_string())
}
