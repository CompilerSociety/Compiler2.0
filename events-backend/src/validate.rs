//! Input checks shared by the API and the command line.

use crate::error::{AppError, AppResult};

pub const MAX_POSTER_BYTES: usize = 5 * 1024 * 1024;

pub fn normalize_email(raw: &str) -> String {
    raw.trim().to_lowercase()
}

pub fn valid_email(email: &str) -> bool {
    if email.len() > 190 || email.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return false;
    }
    match email.split_once('@') {
        Some((local, domain)) => {
            !local.is_empty()
                && domain.contains('.')
                && !domain.starts_with('.')
                && !domain.ends_with('.')
                && !domain.contains('@')
        }
        None => false,
    }
}

pub fn check_password_strength(password: &str) -> AppResult<()> {
    if password.chars().count() < 12 {
        return Err(AppError::BadRequest("Password must be at least 12 characters.".into()));
    }
    if password.len() > 200 {
        return Err(AppError::BadRequest("Password is too long.".into()));
    }
    Ok(())
}

/// Trims, then enforces a length range in characters.
pub fn text(field: &str, raw: &str, min: usize, max: usize) -> AppResult<String> {
    let value = raw.trim().to_string();
    let len = value.chars().count();
    if len < min {
        return Err(AppError::BadRequest(if min <= 1 {
            format!("{field} is required.")
        } else {
            format!("{field} must be at least {min} characters.")
        }));
    }
    if len > max {
        return Err(AppError::BadRequest(format!("{field} must be at most {max} characters.")));
    }
    if value.chars().any(|c| c.is_control() && c != '\n' && c != '\r' && c != '\t') {
        return Err(AppError::BadRequest(format!("{field} contains invalid characters.")));
    }
    Ok(value)
}

pub fn optional_http_url(field: &str, raw: Option<&str>) -> AppResult<Option<String>> {
    let Some(raw) = raw.map(str::trim).filter(|s| !s.is_empty()) else {
        return Ok(None);
    };
    let lower = raw.to_ascii_lowercase();
    let ok = (lower.starts_with("https://") || lower.starts_with("http://"))
        && raw.len() <= 500
        && !raw.chars().any(|c| c.is_whitespace() || c.is_control());
    if !ok {
        return Err(AppError::BadRequest(format!("{field} must be a http(s) link.")));
    }
    Ok(Some(raw.to_string()))
}

/// Identifies an image by its first bytes (never by the client's claim).
/// Returns the file extension to store it under.
pub fn sniff_image(bytes: &[u8]) -> Option<&'static str> {
    if bytes.len() >= 8 && bytes.starts_with(&[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A]) {
        Some("png")
    } else if bytes.len() >= 3 && bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        Some("jpg")
    } else if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        Some("webp")
    } else {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn emails() {
        assert_eq!(normalize_email("  Gdsc@Nu.EDU.pk "), "gdsc@nu.edu.pk");
        assert!(valid_email("gdsc@nu.edu.pk"));
        assert!(!valid_email("gdsc@"));
        assert!(!valid_email("@nu.edu.pk"));
        assert!(!valid_email("a b@nu.edu.pk"));
        assert!(!valid_email("a@@nu.edu.pk"));
        assert!(!valid_email("a@nu"));
    }

    #[test]
    fn passwords() {
        assert!(check_password_strength("short").is_err());
        assert!(check_password_strength("long-enough-pass").is_ok());
    }

    #[test]
    fn text_ranges() {
        assert!(text("Title", "  ", 3, 10).is_err());
        assert!(text("Title", "ab", 3, 10).is_err());
        assert_eq!(text("Title", "  Hack Night ", 3, 20).unwrap(), "Hack Night");
        assert!(text("Title", "a very long title indeed", 3, 10).is_err());
        assert!(text("Title", "bad\u{0}char", 1, 20).is_err());
    }

    #[test]
    fn urls() {
        assert_eq!(optional_http_url("Link", None).unwrap(), None);
        assert_eq!(optional_http_url("Link", Some("  ")).unwrap(), None);
        assert!(optional_http_url("Link", Some("https://forms.gle/x")).unwrap().is_some());
        assert!(optional_http_url("Link", Some("javascript:alert(1)")).is_err());
        assert!(optional_http_url("Link", Some("https://a b.com")).is_err());
    }

    #[test]
    fn images() {
        assert_eq!(sniff_image(&[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A, 0]), Some("png"));
        assert_eq!(sniff_image(&[0xFF, 0xD8, 0xFF, 0xE0]), Some("jpg"));
        assert_eq!(sniff_image(b"RIFF\0\0\0\0WEBPVP8 "), Some("webp"));
        assert_eq!(sniff_image(b"<svg xmlns='http://www.w3.org/2000/svg'/>"), None);
        assert_eq!(sniff_image(b"GIF89a"), None);
    }
}
