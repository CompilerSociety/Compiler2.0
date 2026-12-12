//! The bus schedule the app reads, and the checks applied to whatever the AI
//! pulls out of a picture. Nothing the AI returns is trusted: it is parsed,
//! cleaned and bounded here before it is stored or shown.

use chrono::{Duration, NaiveDate, Utc};
use serde::{Deserialize, Serialize};

const MAX_ROUTES: usize = 40;
const MAX_STOPS: usize = 60;
const MAX_TIMES: usize = 40;

// ── What the AI is asked to return ──────────────────────────────────────
#[derive(Debug, Default, Deserialize)]
pub struct RawSchedule {
    pub schedule_date: Option<String>,
    pub notice: Option<String>,
    #[serde(default)]
    pub routes: Vec<RawRoute>,
}

#[derive(Debug, Default, Deserialize)]
pub struct RawRoute {
    pub name: Option<String>,
    pub notice: Option<String>,
    #[serde(default)]
    pub from_uni: Vec<String>,
    #[serde(default)]
    pub stops: Vec<RawStop>,
}

#[derive(Debug, Default, Deserialize)]
pub struct RawStop {
    pub name: Option<String>,
    #[serde(default)]
    pub to_uni: Vec<String>,
    #[serde(default)]
    pub from_uni: Vec<String>,
}

// ── What the app receives (the shape the VTable My bus screen expects) ──
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Schedule {
    pub date: String,
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub notice: Option<String>,
    pub routes: Vec<Route>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Route {
    pub id: String,
    pub name: String,
    #[serde(skip_serializing_if = "Option::is_none", default)]
    pub notice: Option<String>,
    /// When the bus leaves the university.
    pub from_uni: Vec<String>,
    pub stops: Vec<Stop>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Stop {
    pub name: String,
    /// When the bus reaches this stop on the way to the university.
    pub to_uni: Vec<String>,
    /// Only when the way back differs from the route's own times.
    #[serde(skip_serializing_if = "Vec::is_empty", default)]
    pub from_uni: Vec<String>,
}

/// Today's date in Islamabad (UTC+5), which is what the schedule is about.
pub fn campus_today() -> NaiveDate {
    (Utc::now() + Duration::hours(5)).date_naive()
}

/// Accepts "6:45", "06:45", "6.45", "6:45 AM", "6:45pm", "18:05"; returns "HH:MM".
pub fn normalize_time(raw: &str) -> Option<String> {
    let lower = raw.trim().to_ascii_lowercase().replace('.', ":");
    let (digits, suffix) = if let Some(d) = lower.strip_suffix("am") {
        (d.trim(), Some(false))
    } else if let Some(d) = lower.strip_suffix("pm") {
        (d.trim(), Some(true))
    } else {
        (lower.as_str(), None)
    };
    let (h, m) = digits.split_once(':')?;
    if h.is_empty() || h.len() > 2 || m.len() != 2 {
        return None;
    }
    let mut hour: u32 = h.parse().ok()?;
    let minute: u32 = m.parse().ok()?;
    if minute > 59 {
        return None;
    }
    match suffix {
        Some(pm) => {
            if !(1..=12).contains(&hour) {
                return None;
            }
            hour %= 12;
            if pm {
                hour += 12;
            }
        }
        None => {
            if hour > 23 {
                return None;
            }
        }
    }
    Some(format!("{hour:02}:{minute:02}"))
}

fn clean_times(list: &[String]) -> Vec<String> {
    let mut times: Vec<String> = list.iter().filter_map(|t| normalize_time(t)).collect();
    times.sort();
    times.dedup();
    times.truncate(MAX_TIMES);
    times
}

/// Collapses whitespace and strips control characters; `None` if nothing is left
/// or it is longer than `max` characters.
fn clean_label(raw: &str, max: usize) -> Option<String> {
    let value = raw
        .chars()
        .filter(|c| !c.is_control() || c.is_whitespace())
        .collect::<String>()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
    let len = value.chars().count();
    if len == 0 || len > max { None } else { Some(value) }
}

fn clean_notice(raw: &Option<String>) -> Option<String> {
    raw.as_deref().and_then(|n| clean_label(n, 300))
}

fn slug(name: &str) -> String {
    let mut out = String::new();
    for c in name.to_lowercase().chars() {
        if c.is_ascii_alphanumeric() {
            out.push(c);
        } else if !out.ends_with('-') && !out.is_empty() {
            out.push('-');
        }
    }
    let out = out.trim_matches('-').to_string();
    if out.is_empty() { "route".into() } else { out.chars().take(60).collect() }
}

/// Turns the AI's answer into a schedule that is safe to store. Fails if no
/// usable route could be read, so a bad picture never replaces a good schedule.
pub fn normalize(raw: RawSchedule, today: NaiveDate) -> Result<Schedule, String> {
    // A date more than three days away is far more likely a misread than a plan.
    let date = raw
        .schedule_date
        .as_deref()
        .and_then(|d| NaiveDate::parse_from_str(d.trim(), "%Y-%m-%d").ok())
        .filter(|d| (*d - today).num_days().abs() <= 3)
        .unwrap_or(today);

    let mut routes: Vec<Route> = Vec::new();
    let mut used_ids: Vec<String> = Vec::new();

    for raw_route in raw.routes.iter().take(MAX_ROUTES) {
        let Some(name) = raw_route.name.as_deref().and_then(|n| clean_label(n, 80)) else {
            continue;
        };
        let from_uni = clean_times(&raw_route.from_uni);

        let mut stops: Vec<Stop> = Vec::new();
        for raw_stop in raw_route.stops.iter().take(MAX_STOPS) {
            let Some(stop_name) = raw_stop.name.as_deref().and_then(|n| clean_label(n, 80)) else {
                continue;
            };
            if stops.iter().any(|s| s.name.eq_ignore_ascii_case(&stop_name)) {
                continue;
            }
            let to_uni = clean_times(&raw_stop.to_uni);
            let stop_from = clean_times(&raw_stop.from_uni);
            // A stop with no time at all tells a student nothing.
            if to_uni.is_empty() && stop_from.is_empty() {
                continue;
            }
            stops.push(Stop { name: stop_name, to_uni, from_uni: stop_from });
        }
        if stops.is_empty() {
            continue;
        }

        let mut id = slug(&name);
        if used_ids.contains(&id) {
            let base = id.clone();
            let mut n = 2;
            while used_ids.contains(&id) {
                id = format!("{base}-{n}");
                n += 1;
            }
        }
        used_ids.push(id.clone());

        routes.push(Route { id, name, notice: clean_notice(&raw_route.notice), from_uni, stops });
    }

    if routes.is_empty() {
        return Err("no bus routes with times could be read from the picture".into());
    }
    Ok(Schedule { date: date.to_string(), notice: clean_notice(&raw.notice), routes })
}

/// Chooses which stored schedule to show. `dates` is newest-uploaded first, so
/// when a day was posted twice the later correction wins. Prefers today, then
/// the most recent past day, then the nearest upcoming day.
pub fn pick_schedule(dates: &[NaiveDate], today: NaiveDate) -> Option<usize> {
    if let Some(i) = dates.iter().position(|d| *d == today) {
        return Some(i);
    }
    let mut best: Option<usize> = None;
    for (i, d) in dates.iter().enumerate() {
        if *d < today && best.is_none_or(|b| *d > dates[b]) {
            best = Some(i);
        }
    }
    if best.is_some() {
        return best;
    }
    for (i, d) in dates.iter().enumerate() {
        if best.is_none_or(|b| *d < dates[b]) {
            best = Some(i);
        }
    }
    best
}

#[cfg(test)]
mod tests {
    use super::*;

    fn d(s: &str) -> NaiveDate {
        NaiveDate::parse_from_str(s, "%Y-%m-%d").unwrap()
    }

    #[test]
    fn times() {
        assert_eq!(normalize_time("6:45").as_deref(), Some("06:45"));
        assert_eq!(normalize_time("06.45").as_deref(), Some("06:45"));
        assert_eq!(normalize_time("6:45 AM").as_deref(), Some("06:45"));
        assert_eq!(normalize_time("3:30pm").as_deref(), Some("15:30"));
        assert_eq!(normalize_time("12:10 PM").as_deref(), Some("12:10"));
        assert_eq!(normalize_time("12:10 AM").as_deref(), Some("00:10"));
        assert_eq!(normalize_time("18:05").as_deref(), Some("18:05"));
        assert_eq!(normalize_time("24:00"), None);
        assert_eq!(normalize_time("7:60"), None);
        assert_eq!(normalize_time("13:00 PM"), None);
        assert_eq!(normalize_time("noon"), None);
        assert_eq!(normalize_time("7:5"), None);
        assert_eq!(normalize_time(""), None);
    }

    fn raw(json: &str) -> RawSchedule {
        serde_json::from_str(json).unwrap()
    }

    #[test]
    fn cleans_a_typical_schedule() {
        let s = normalize(
            raw(r#"{"schedule_date":"2026-12-14","notice":" Bus 3 is late today ","routes":[
              {"name":"Route 1 - Saddar","from_uni":["15:30","3:30 PM","17:30"],"stops":[
                {"name":"Saddar","to_uni":["7:10","06:40"]},
                {"name":"saddar","to_uni":["8:00"]},
                {"name":"Committee Chowk","to_uni":[]},
                {"name":"Faizabad","to_uni":["bad"],"from_uni":["16:05"]}
              ]},
              {"name":"","stops":[{"name":"X","to_uni":["7:00"]}]},
              {"name":"Empty route","stops":[]}
            ]}"#),
            d("2026-12-14"),
        )
        .unwrap();
        assert_eq!(s.date, "2026-12-14");
        assert_eq!(s.notice.as_deref(), Some("Bus 3 is late today"));
        assert_eq!(s.routes.len(), 1);
        let r = &s.routes[0];
        assert_eq!(r.id, "route-1-saddar");
        assert_eq!(r.from_uni, vec!["15:30", "17:30"]);
        assert_eq!(r.stops.len(), 2);
        assert_eq!(r.stops[0].to_uni, vec!["06:40", "07:10"]);
        assert_eq!(r.stops[1].name, "Faizabad");
        assert_eq!(r.stops[1].from_uni, vec!["16:05"]);
    }

    #[test]
    fn rejects_unreadable_pictures() {
        assert!(normalize(raw(r#"{"routes":[]}"#), d("2026-12-14")).is_err());
        assert!(normalize(raw(r#"{"routes":[{"name":"A","stops":[{"name":"B"}]}]}"#), d("2026-12-14")).is_err());
    }

    #[test]
    fn date_must_be_near_today() {
        let json = |date: &str| format!(
            r#"{{"schedule_date":"{date}","routes":[{{"name":"A","stops":[{{"name":"B","to_uni":["7:00"]}}]}}]}}"#
        );
        assert_eq!(normalize(raw(&json("2026-12-15")), d("2026-12-14")).unwrap().date, "2026-12-15");
        assert_eq!(normalize(raw(&json("2020-01-01")), d("2026-12-14")).unwrap().date, "2026-12-14");
        assert_eq!(normalize(raw(&json("garbage")), d("2026-12-14")).unwrap().date, "2026-12-14");
    }

    #[test]
    fn duplicate_route_names_get_distinct_ids() {
        let s = normalize(
            raw(r#"{"routes":[
              {"name":"Route 1","stops":[{"name":"A","to_uni":["7:00"]}]},
              {"name":"Route 1","stops":[{"name":"B","to_uni":["7:10"]}]}
            ]}"#),
            d("2026-12-14"),
        )
        .unwrap();
        assert_eq!(s.routes[0].id, "route-1");
        assert_eq!(s.routes[1].id, "route-1-2");
    }

    #[test]
    fn labels_are_bounded_and_cleaned() {
        assert_eq!(clean_label("  a \n  b\t c ", 20).as_deref(), Some("a b c"));
        assert_eq!(clean_label("x\u{0}y", 20).as_deref(), Some("xy"));
        assert_eq!(clean_label(&"z".repeat(81), 80), None);
        assert_eq!(clean_label("   ", 80), None);
    }

    #[test]
    fn serializes_in_the_shape_the_app_reads() {
        let s = normalize(
            raw(r#"{"routes":[{"name":"A","from_uni":["15:30"],"stops":[{"name":"B","to_uni":["7:00"]}]}]}"#),
            d("2026-12-14"),
        )
        .unwrap();
        let v = serde_json::to_value(&s).unwrap();
        assert_eq!(v["routes"][0]["stops"][0]["to_uni"][0], "07:00");
        assert!(v["routes"][0]["stops"][0].get("from_uni").is_none());
        assert!(v.get("notice").is_none());
    }

    #[test]
    fn picks_the_right_day() {
        let today = d("2026-12-14");
        // newest upload first
        assert_eq!(pick_schedule(&[d("2026-12-13"), d("2026-12-14"), d("2026-12-14")], today), Some(1));
        assert_eq!(pick_schedule(&[d("2026-12-10"), d("2026-12-12"), d("2026-12-15")], today), Some(1));
        assert_eq!(pick_schedule(&[d("2026-12-16"), d("2026-12-15")], today), Some(1));
        assert_eq!(pick_schedule(&[], today), None);
    }
}
