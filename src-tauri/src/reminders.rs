//! Reminder collection for the Rust-side scheduler (spec §8).
//!
//! The frontend still owns the module model shape, but runtime delivery belongs in the Rust core so
//! hidden/suspended WebViews cannot pause due notifications. Auto-renew subscriptions are also
//! rolled forward here so invoice dates advance even when the Subscriptions UI is closed.
//! Insurance premiums mirror the TS schedule in `src/modules/insurance/schedule.ts`.

use chrono::{DateTime, Days, Local, Months, NaiveDate, NaiveTime, SecondsFormat, TimeZone, Utc};
use serde_json::{json, Value};

use crate::i18n::{translate, Locale};

const TODOS_MODULE_ID: &str = "todos";
const SUBSCRIPTIONS_MODULE_ID: &str = "subscriptions";
const INSURANCE_MODULE_ID: &str = "insurance";
const DEFAULT_TODO_LEAD_MINUTES: f64 = 30.0;
const DEFAULT_SUBSCRIPTION_LEAD_DAYS: f64 = 3.0;
const DEFAULT_INSURANCE_LEAD_DAYS: f64 = 7.0;
/// Same guard as the TS schedule's `MAX_OCCURRENCES` (a corrupt year count can't loop forever).
const MAX_PREMIUM_OCCURRENCES: u32 = 1_200;
const DEFAULT_CURRENCY: &str = "CNY";
const MINUTE_MS: f64 = 60_000.0;
const DAY_MS: f64 = 86_400_000.0;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Reminder {
    pub key: String,
    pub module_id: String,
    pub item_id: String,
    pub title: String,
    pub body: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ReminderTick {
    pub reminders: Vec<Reminder>,
    /// Updated vault JSON when auto-renew subscriptions were rolled forward.
    pub vault: Option<Vec<u8>>,
}

/// Collect due reminders and roll auto-renew `nextDueDate` values that have been reached.
pub fn process_reminders(vault: &[u8], now: DateTime<Utc>, locale: Locale) -> ReminderTick {
    let Ok(mut root) = serde_json::from_slice::<Value>(vault) else {
        return ReminderTick {
            reminders: Vec::new(),
            vault: None,
        };
    };

    let mut reminders = Vec::new();
    reminders.extend(collect_todo_reminders(&root, now, locale));
    let rolled = renew_due_auto_subscriptions(&mut root, now, locale, &mut reminders);
    reminders.extend(collect_manual_subscription_reminders(&root, now, locale));
    reminders.extend(collect_insurance_premium_reminders(&root, now, locale));

    ReminderTick {
        reminders,
        vault: rolled.then(|| serde_json::to_vec(&root).unwrap_or_else(|_| vault.to_vec())),
    }
}

fn collect_todo_reminders(root: &Value, now: DateTime<Utc>, locale: Locale) -> Vec<Reminder> {
    if !module_enabled(root, TODOS_MODULE_ID) {
        return Vec::new();
    }

    module_items(root, TODOS_MODULE_ID)
        .into_iter()
        .filter_map(|item| {
            if item.get("done").and_then(Value::as_bool).unwrap_or(false) {
                return None;
            }
            let due_raw = item.get("dueAt")?.as_str()?;
            let due = parse_rfc3339(due_raw)?;
            let lead = item
                .get("notifyLeadMinutes")
                .and_then(Value::as_f64)
                .filter(|value| value.is_finite() && *value >= 0.0)
                .unwrap_or_else(|| {
                    module_number_setting(root, TODOS_MODULE_ID, "defaultLeadMinutes")
                        .unwrap_or(DEFAULT_TODO_LEAD_MINUTES)
                });
            if !inside_lead_window(now, due, lead * MINUTE_MS) {
                return None;
            }

            let id = item.get("id")?.as_str()?;
            let title = item.get("title")?.as_str()?.trim();
            Some(Reminder {
                // Include the due instant so a reschedule can notify again once.
                key: format!("{TODOS_MODULE_ID}:{id}:due:{due_raw}"),
                module_id: TODOS_MODULE_ID.to_string(),
                item_id: id.to_string(),
                title: translate(locale, "native.reminder.todoDue", &[("title", title)]),
                body: Some(format_todo_body(item, due, locale)),
            })
        })
        .collect()
}

/// Auto-renew: when the invoice day is reached, emit a renewal reminder and advance `nextDueDate`.
fn renew_due_auto_subscriptions(
    root: &mut Value,
    now: DateTime<Utc>,
    locale: Locale,
    reminders: &mut Vec<Reminder>,
) -> bool {
    if !module_enabled(root, SUBSCRIPTIONS_MODULE_ID) {
        return false;
    }

    let Some(items) = root
        .pointer_mut(&format!("/modules/{SUBSCRIPTIONS_MODULE_ID}"))
        .and_then(Value::as_array_mut)
    else {
        return false;
    };

    let mut changed = false;
    let updated_at = now.to_rfc3339_opts(SecondsFormat::Millis, true);

    for item in items.iter_mut() {
        if !item
            .get("autoRenew")
            .and_then(Value::as_bool)
            .unwrap_or(false)
        {
            continue;
        }
        let Some(due_raw) = item
            .get("nextDueDate")
            .and_then(Value::as_str)
            .map(str::to_string)
        else {
            continue;
        };
        let Some(due) = parse_rfc3339(&due_raw) else {
            continue;
        };
        if !invoice_day_reached(now, due) {
            continue;
        }

        let Some(id) = item.get("id").and_then(Value::as_str).map(str::to_string) else {
            continue;
        };
        let service = item
            .get("service")
            .and_then(Value::as_str)
            .unwrap_or("")
            .trim()
            .to_string();

        reminders.push(Reminder {
            key: format!("{SUBSCRIPTIONS_MODULE_ID}:{id}:due:{due_raw}"),
            module_id: SUBSCRIPTIONS_MODULE_ID.to_string(),
            item_id: id,
            title: translate(
                locale,
                "native.reminder.subscriptionRenewed",
                &[("service", &service)],
            ),
            body: Some(format_subscription_body(item, due, locale)),
        });

        let cycle = item
            .get("cycle")
            .and_then(Value::as_str)
            .unwrap_or("monthly");
        let custom_days = item
            .get("customIntervalDays")
            .and_then(Value::as_i64)
            .filter(|days| *days > 0);
        if let Some(next) = next_auto_invoice_date(due, now, cycle, custom_days) {
            if next != due_raw {
                item["nextDueDate"] = json!(next);
                item["updatedAt"] = json!(updated_at);
                changed = true;
            }
        }
    }

    changed
}

fn collect_manual_subscription_reminders(
    root: &Value,
    now: DateTime<Utc>,
    locale: Locale,
) -> Vec<Reminder> {
    if !module_enabled(root, SUBSCRIPTIONS_MODULE_ID) {
        return Vec::new();
    }

    module_items(root, SUBSCRIPTIONS_MODULE_ID)
        .into_iter()
        .filter_map(|item| {
            if item
                .get("autoRenew")
                .and_then(Value::as_bool)
                .unwrap_or(false)
            {
                return None;
            }
            let due_raw = item.get("nextDueDate")?.as_str()?;
            let due = parse_rfc3339(due_raw)?;
            let lead = item
                .get("notifyLeadDays")
                .and_then(Value::as_f64)
                .filter(|value| value.is_finite() && *value >= 0.0)
                .unwrap_or_else(|| {
                    module_number_setting(root, SUBSCRIPTIONS_MODULE_ID, "defaultLeadDays")
                        .unwrap_or(DEFAULT_SUBSCRIPTION_LEAD_DAYS)
                });
            if !inside_lead_window(now, due, lead * DAY_MS) {
                return None;
            }

            let id = item.get("id")?.as_str()?;
            let service = item.get("service")?.as_str()?.trim();
            Some(Reminder {
                key: format!("{SUBSCRIPTIONS_MODULE_ID}:{id}:due:{due_raw}"),
                module_id: SUBSCRIPTIONS_MODULE_ID.to_string(),
                item_id: id.to_string(),
                title: translate(
                    locale,
                    "native.reminder.subscriptionDue",
                    &[("service", service)],
                ),
                body: Some(format_subscription_body(item, due, locale)),
            })
        })
        .collect()
}

/// One reminder per policy for its next premium, once that day is within the lead days.
fn collect_insurance_premium_reminders(
    root: &Value,
    now: DateTime<Utc>,
    locale: Locale,
) -> Vec<Reminder> {
    if !module_enabled(root, INSURANCE_MODULE_ID) {
        return Vec::new();
    }

    let today = local_calendar_day(now);
    let lead_days = module_number_setting(root, INSURANCE_MODULE_ID, "defaultLeadDays")
        .unwrap_or(DEFAULT_INSURANCE_LEAD_DAYS) as u64;
    let birth_dates = root.pointer(&format!(
        "/settings/modules/{INSURANCE_MODULE_ID}/birthDates"
    ));

    module_items(root, INSURANCE_MODULE_ID)
        .into_iter()
        .filter_map(|policy| {
            if !still_paying(policy, today, birth_dates) {
                return None;
            }
            let due = premium_dates(policy, today)
                .into_iter()
                .find(|date| *date >= today)?;
            if today.checked_add_days(Days::new(lead_days))? < due {
                return None;
            }

            let id = policy.get("id")?.as_str()?;
            let name = policy.get("name")?.as_str()?.trim();
            let due_day = due.format("%Y-%m-%d").to_string();
            Some(Reminder {
                // One key per premium day, so each year's (or month's) premium notifies once.
                key: format!("{INSURANCE_MODULE_ID}:{id}:premium:{due_day}"),
                module_id: INSURANCE_MODULE_ID.to_string(),
                item_id: id.to_string(),
                title: translate(locale, premium_title_key(policy), &[("name", name)]),
                body: Some(format_insurance_body(policy, &due_day, locale)),
            })
        })
        .collect()
}

/// How the policy renews (TS `RenewalMode`): `none` for a fixed schedule, `manual` or `auto`.
fn renewal_mode(policy: &Value) -> &str {
    match policy.get("renewal").and_then(Value::as_str) {
        Some(mode @ ("manual" | "auto")) => mode,
        _ => "none",
    }
}

fn premium_title_key(policy: &Value) -> &'static str {
    match renewal_mode(policy) {
        "manual" => "native.reminder.insuranceRenewalDue",
        "auto" => "native.reminder.insuranceAutoRenewal",
        _ => "native.reminder.insurancePremiumDue",
    }
}

/// Every premium day of the policy, ignoring status, cut off at `paymentsStoppedOn`; a renewing
/// policy's runs through its next premium on or after `today` (TS `paymentDates`).
fn premium_dates(policy: &Value, today: NaiveDate) -> Vec<NaiveDate> {
    let Some(start) = policy
        .get("firstPaymentDate")
        .and_then(Value::as_str)
        .and_then(parse_calendar_day)
    else {
        return Vec::new();
    };
    let years = policy
        .get("paymentYears")
        .and_then(Value::as_f64)
        .unwrap_or(0.0)
        .floor()
        .max(0.0) as u32;
    let renewing = renewal_mode(policy) != "none";
    let (count, months_per_step) = match policy.get("paymentFrequency").and_then(Value::as_str) {
        Some("monthly") if renewing => (MAX_PREMIUM_OCCURRENCES, 1),
        _ if renewing => (MAX_PREMIUM_OCCURRENCES, 12),
        Some("single") => (1, 12),
        Some("monthly") => (years.saturating_mul(12), 1),
        _ => (years, 12),
    };
    let stopped_on = policy
        .get("paymentsStoppedOn")
        .and_then(Value::as_str)
        .and_then(parse_calendar_day);

    // Each date steps from the first one (not the previous), so a 31st clamps per month only.
    let mut dates: Vec<NaiveDate> = Vec::new();
    for index in 0..count.min(MAX_PREMIUM_OCCURRENCES) {
        let Some(date) = start.checked_add_months(Months::new(index * months_per_step)) else {
            break;
        };
        if stopped_on.is_some_and(|stop| date >= stop) {
            break;
        }
        dates.push(date);
        if renewing && date >= today {
            break;
        }
    }
    dates
}

/// Stored as `active` and cover not run out before today (TS `paymentProgress`'s `stillPaying`).
/// A renewing policy has no set end: once it stops renewing, no premium is left to remind about.
fn still_paying(policy: &Value, today: NaiveDate, birth_dates: Option<&Value>) -> bool {
    if policy.get("status").and_then(Value::as_str) != Some("active") {
        return false;
    }
    if renewal_mode(policy) != "none" {
        return true;
    }
    let birth_date = policy
        .get("insured")
        .and_then(Value::as_str)
        .and_then(|insured| birth_dates?.get(insured.trim())?.as_str())
        .and_then(parse_calendar_day);
    policy
        .get("coverageUntil")
        .and_then(|until| resolve_policy_time(until, birth_date))
        .is_none_or(|until| until >= today)
}

/// A `{ date, age }` point as a day: the date if set, else the insured's birthday plus the age
/// (TS `resolvePolicyTime`).
fn resolve_policy_time(time: &Value, birth_date: Option<NaiveDate>) -> Option<NaiveDate> {
    if let Some(date) = time
        .get("date")
        .and_then(Value::as_str)
        .and_then(parse_calendar_day)
    {
        return Some(date);
    }
    let age = time.get("age").and_then(Value::as_u64)?;
    birth_date?.checked_add_months(Months::new(u32::try_from(age.checked_mul(12)?).ok()?))
}

/// A strict `YYYY-MM-DD` form value (TS `parseDateInput`).
fn parse_calendar_day(value: &str) -> Option<NaiveDate> {
    let trimmed = value.trim();
    let shaped = trimmed.len() == 10
        && trimmed
            .bytes()
            .enumerate()
            .all(|(index, byte)| matches!(index, 4 | 7) == (byte == b'-'));
    shaped
        .then(|| NaiveDate::parse_from_str(trimmed, "%Y-%m-%d").ok())
        .flatten()
}

fn module_items<'a>(root: &'a Value, module_id: &str) -> Vec<&'a Value> {
    root.pointer(&format!("/modules/{module_id}"))
        .and_then(Value::as_array)
        .map(|items| items.iter().collect())
        .unwrap_or_default()
}

fn module_enabled(root: &Value, module_id: &str) -> bool {
    root.pointer(&format!("/settings/modules/{module_id}/enabled"))
        .and_then(Value::as_bool)
        .unwrap_or(false)
}

fn module_number_setting(root: &Value, module_id: &str, key: &str) -> Option<f64> {
    root.pointer(&format!("/settings/modules/{module_id}/{key}"))
        .and_then(Value::as_f64)
        .filter(|value| value.is_finite() && *value >= 0.0)
}

fn parse_rfc3339(value: &str) -> Option<DateTime<Utc>> {
    DateTime::parse_from_rfc3339(value)
        .ok()
        .map(|date| date.with_timezone(&Utc))
}

fn inside_lead_window(now: DateTime<Utc>, due: DateTime<Utc>, lead_ms: f64) -> bool {
    now.timestamp_millis() >= due.timestamp_millis() - lead_ms.round() as i64
}

fn local_calendar_day(value: DateTime<Utc>) -> NaiveDate {
    value.with_timezone(&Local).date_naive()
}

fn invoice_day_reached(now: DateTime<Utc>, due: DateTime<Utc>) -> bool {
    local_calendar_day(now) >= local_calendar_day(due)
}

fn next_auto_invoice_date(
    due: DateTime<Utc>,
    now: DateTime<Utc>,
    cycle: &str,
    custom_days: Option<i64>,
) -> Option<String> {
    let start = local_calendar_day(due);
    let today = local_calendar_day(now);
    for periods in 1u32..=1_200 {
        let advanced = add_billing_cycles(start, cycle, custom_days, periods)?;
        if advanced <= start {
            return None;
        }
        if advanced > today {
            return Some(local_end_of_day_iso(advanced));
        }
    }
    None
}

fn add_billing_cycles(
    start: NaiveDate,
    cycle: &str,
    custom_days: Option<i64>,
    periods: u32,
) -> Option<NaiveDate> {
    match cycle {
        "weekly" => start.checked_add_days(Days::new(7 * u64::from(periods))),
        "monthly" => start.checked_add_months(Months::new(periods)),
        "yearly" => start.checked_add_months(Months::new(periods.saturating_mul(12))),
        "custom" => {
            let days = custom_days.filter(|value| *value > 0)?;
            start.checked_add_days(Days::new(
                days.checked_mul(i64::from(periods))?.try_into().ok()?,
            ))
        }
        _ => None,
    }
}

fn local_end_of_day_iso(date: NaiveDate) -> String {
    let naive = date.and_time(NaiveTime::from_hms_opt(23, 59, 59).unwrap());
    let local = Local
        .from_local_datetime(&naive)
        .single()
        .or_else(|| Local.from_local_datetime(&naive).earliest())
        .unwrap_or_else(|| Local.from_utc_datetime(&naive));
    local
        .with_timezone(&Utc)
        .to_rfc3339_opts(SecondsFormat::Millis, true)
}

fn format_due_datetime(due: DateTime<Utc>) -> String {
    due.with_timezone(&Local)
        .format("%Y-%m-%d %H:%M")
        .to_string()
}

fn format_due_date(due: DateTime<Utc>) -> String {
    due.with_timezone(&Local).format("%Y-%m-%d").to_string()
}

fn format_todo_body(item: &Value, due: DateTime<Utc>, locale: Locale) -> String {
    let mut parts = vec![translate(
        locale,
        "todos.due",
        &[("date", &format_due_datetime(due))],
    )];
    if let Some(priority) = item.get("priority").and_then(Value::as_str) {
        if priority != "normal" {
            let label = translate(locale, &format!("todos.priority.{priority}"), &[]);
            parts.push(translate(
                locale,
                "todos.priorityLabel",
                &[("priority", &label)],
            ));
        }
    }
    if let Some(category) = item.get("category").and_then(Value::as_str) {
        if !category.trim().is_empty() {
            parts.push(category.trim().to_string());
        }
    }
    parts.join(" - ")
}

/// `CUR 12.34` from an item's `currency` and the given amount field.
fn format_money(item: &Value, amount_field: &str) -> String {
    let amount = item
        .get(amount_field)
        .and_then(Value::as_f64)
        .unwrap_or(0.0);
    let currency = item
        .get("currency")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .unwrap_or(DEFAULT_CURRENCY)
        .to_uppercase();
    format!("{currency} {amount:.2}")
}

fn format_subscription_body(item: &Value, due: DateTime<Utc>, locale: Locale) -> String {
    let renew_key = if item
        .get("autoRenew")
        .and_then(Value::as_bool)
        .unwrap_or(false)
    {
        "subscriptions.autoRenewLower"
    } else {
        "subscriptions.manualRenewalLower"
    };
    format!(
        "{} - {} - {}",
        translate(locale, "todos.due", &[("date", &format_due_date(due))]),
        format_money(item, "amount"),
        translate(locale, renew_key, &[])
    )
}

fn format_insurance_body(policy: &Value, due_day: &str, locale: Locale) -> String {
    let mut parts = vec![
        translate(locale, "todos.due", &[("date", due_day)]),
        format_money(policy, "premium"),
    ];
    let text_of = |field: &str| {
        policy
            .get(field)
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|text| !text.is_empty())
    };
    for field in ["insured", "company"] {
        if let Some(text) = text_of(field) {
            parts.push(text.to_string());
        }
    }
    // An auto-debit only needs money on the right card, so name it.
    if renewal_mode(policy) == "auto" {
        if let Some(account) = text_of("paymentAccount") {
            parts.push(translate(
                locale,
                "native.reminder.insuranceDebitAccount",
                &[("account", account)],
            ));
        }
    }
    parts.join(" - ")
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::TimeZone;

    fn now() -> DateTime<Utc> {
        Utc.with_ymd_and_hms(2026, 7, 12, 11, 8, 0).unwrap()
    }

    #[test]
    fn collects_due_todo_with_zero_lead_after_local_wall_clock_due_time() {
        let due = Utc.with_ymd_and_hms(2026, 7, 12, 11, 5, 0).unwrap();
        let vault = format!(
            r#"{{
              "settings":{{"modules":{{"todos":{{"enabled":true}}}}}},
              "modules":{{"todos":[{{
                "id":"todo-1",
                "title":"Take break",
                "done":false,
                "dueAt":"{}",
                "notifyLeadMinutes":0,
                "priority":"normal",
                "category":"Personal"
              }}]}}
            }}"#,
            due.to_rfc3339()
        );

        let reminders = process_reminders(vault.as_bytes(), now(), Locale::En).reminders;

        assert_eq!(reminders.len(), 1);
        assert_eq!(
            reminders[0].key,
            format!("todos:todo-1:due:{}", due.to_rfc3339())
        );
        assert_eq!(reminders[0].module_id, "todos");
        assert_eq!(reminders[0].item_id, "todo-1");
        assert_eq!(reminders[0].title, "Todo due: Take break");
    }

    #[test]
    fn skips_todos_before_lead_window_and_when_module_is_disabled() {
        let due = Utc.with_ymd_and_hms(2026, 7, 12, 11, 9, 0).unwrap();
        let vault = format!(
            r#"{{
              "settings":{{"modules":{{"todos":{{"enabled":true}}}}}},
              "modules":{{"todos":[{{
                "id":"todo-1",
                "title":"Soon",
                "done":false,
                "dueAt":"{}",
                "notifyLeadMinutes":0,
                "priority":"normal",
                "category":"Personal"
              }}]}}
            }}"#,
            due.to_rfc3339()
        );
        assert!(process_reminders(vault.as_bytes(), now(), Locale::En)
            .reminders
            .is_empty());

        let disabled = vault.replace(r#""enabled":true"#, r#""enabled":false"#);
        assert!(process_reminders(disabled.as_bytes(), now(), Locale::En)
            .reminders
            .is_empty());
    }

    #[test]
    fn renews_auto_subscription_on_invoice_day_and_rolls_next_due() {
        let due = Local
            .with_ymd_and_hms(2026, 7, 12, 23, 59, 59)
            .single()
            .unwrap()
            .with_timezone(&Utc);
        let due_raw = due.to_rfc3339_opts(SecondsFormat::Millis, true);
        let vault = format!(
            r#"{{
              "settings":{{"modules":{{"subscriptions":{{"enabled":true}}}}}},
              "modules":{{"subscriptions":[{{
                "id":"sub-1",
                "service":"YouTube",
                "nextDueDate":"{due_raw}",
                "notifyLeadDays":3,
                "amount":9.5,
                "currency":"usd",
                "autoRenew":true,
                "cycle":"monthly",
                "customIntervalDays":null,
                "updatedAt":"2026-06-12T00:00:00.000Z"
              }}]}}
            }}"#
        );

        let tick = process_reminders(vault.as_bytes(), now(), Locale::En);

        assert_eq!(tick.reminders.len(), 1);
        assert_eq!(
            tick.reminders[0].title,
            "Your subscription on YouTube has been automatically renewed. Expect invoice to come"
        );
        assert_eq!(
            tick.reminders[0].key,
            format!("subscriptions:sub-1:due:{due_raw}")
        );

        let updated = serde_json::from_slice::<Value>(tick.vault.as_ref().unwrap()).unwrap();
        let next = updated["modules"]["subscriptions"][0]["nextDueDate"]
            .as_str()
            .unwrap();
        let next_due = parse_rfc3339(next).unwrap();
        assert!(local_calendar_day(next_due) > local_calendar_day(now()));
        assert_eq!(
            local_calendar_day(next_due),
            NaiveDate::from_ymd_opt(2026, 8, 12).unwrap()
        );
    }

    #[test]
    fn collects_manual_subscriptions_with_default_lead_days() {
        let due = Utc.with_ymd_and_hms(2026, 7, 13, 11, 8, 0).unwrap();
        let vault = format!(
            r#"{{
              "settings":{{"modules":{{"subscriptions":{{"enabled":true,"defaultLeadDays":1}}}}}},
              "modules":{{"subscriptions":[{{
                "id":"sub-1",
                "service":"Hosting",
                "nextDueDate":"{}",
                "notifyLeadDays":-1,
                "amount":9.5,
                "currency":"usd",
                "autoRenew":false
              }}]}}
            }}"#,
            due.to_rfc3339()
        );

        let reminders = process_reminders(vault.as_bytes(), now(), Locale::En).reminders;

        assert_eq!(reminders.len(), 1);
        assert_eq!(
            reminders[0].key,
            format!("subscriptions:sub-1:due:{}", due.to_rfc3339())
        );
        assert_eq!(reminders[0].module_id, "subscriptions");
        assert_eq!(reminders[0].item_id, "sub-1");
        assert_eq!(reminders[0].title, "Subscription due: Hosting");
    }

    #[test]
    fn skips_future_auto_subscriptions_until_invoice_day() {
        let due = Local
            .with_ymd_and_hms(2026, 7, 20, 23, 59, 59)
            .single()
            .unwrap()
            .with_timezone(&Utc);
        let vault = format!(
            r#"{{
              "settings":{{"modules":{{"subscriptions":{{"enabled":true}}}}}},
              "modules":{{"subscriptions":[{{
                "id":"sub-1",
                "service":"YouTube",
                "nextDueDate":"{}",
                "autoRenew":true,
                "cycle":"monthly",
                "customIntervalDays":null
              }}]}}
            }}"#,
            due.to_rfc3339_opts(SecondsFormat::Millis, true)
        );

        let tick = process_reminders(vault.as_bytes(), now(), Locale::En);
        assert!(tick.reminders.is_empty());
        assert!(tick.vault.is_none());
    }

    #[test]
    fn ignores_a_vault_that_is_not_valid_json() {
        let tick = process_reminders(b"{ not json", now(), Locale::En);
        assert!(tick.reminders.is_empty());
        assert!(tick.vault.is_none());
    }

    #[test]
    fn skips_done_todos_and_inherits_the_module_lead_setting() {
        let due = Utc.with_ymd_and_hms(2026, 7, 12, 11, 13, 0).unwrap();
        let vault = format!(
            r#"{{
              "settings":{{"modules":{{"todos":{{"enabled":true,"defaultLeadMinutes":10}}}}}},
              "modules":{{"todos":[
                {{"id":"done-1","title":"Already done","done":true,"dueAt":"{due_raw}","priority":"normal","category":"Personal"}},
                {{"id":"todo-2","title":"Inherits lead","done":false,"dueAt":"{due_raw}","priority":"high","category":"  Work  "}},
                {{"id":"todo-3","title":"Bare","done":false,"dueAt":"{due_raw}"}}
              ]}}
            }}"#,
            due_raw = due.to_rfc3339()
        );

        let tick = process_reminders(vault.as_bytes(), now(), Locale::En);

        // The done todo is skipped; the other two inherit defaultLeadMinutes (10).
        assert_eq!(tick.reminders.len(), 2);
        assert_eq!(tick.reminders[0].item_id, "todo-2");
        assert_eq!(tick.reminders[1].item_id, "todo-3");

        let high = tick.reminders[0].body.as_deref().unwrap();
        assert!(high.contains("High priority"), "{high}");
        assert!(high.ends_with("Work"), "{high}");

        let bare = tick.reminders[1].body.as_deref().unwrap();
        assert!(bare.starts_with("Due "), "{bare}");
        assert!(!bare.contains("priority"), "{bare}");
    }

    #[test]
    fn stays_quiet_for_a_manual_subscription_outside_its_lead_window() {
        let due = Utc.with_ymd_and_hms(2026, 7, 30, 11, 8, 0).unwrap();
        let vault = format!(
            r#"{{
              "settings":{{"modules":{{"subscriptions":{{"enabled":true}}}}}},
              "modules":{{"subscriptions":[{{
                "id":"sub-1",
                "service":"Hosting",
                "nextDueDate":"{}",
                "notifyLeadDays":3,
                "amount":9.5,
                "currency":"usd",
                "autoRenew":false
              }}]}}
            }}"#,
            due.to_rfc3339()
        );

        let tick = process_reminders(vault.as_bytes(), now(), Locale::En);
        assert!(tick.reminders.is_empty());
        assert!(tick.vault.is_none());
    }

    #[test]
    fn skips_subscriptions_entirely_when_the_module_is_disabled() {
        let due = Local
            .with_ymd_and_hms(2026, 7, 12, 23, 59, 59)
            .single()
            .unwrap()
            .with_timezone(&Utc);
        let vault = format!(
            r#"{{
              "settings":{{"modules":{{"subscriptions":{{"enabled":false}}}}}},
              "modules":{{"subscriptions":[{{
                "id":"sub-1",
                "service":"YouTube",
                "nextDueDate":"{}",
                "autoRenew":true,
                "cycle":"monthly",
                "customIntervalDays":null
              }}]}}
            }}"#,
            due.to_rfc3339_opts(SecondsFormat::Millis, true)
        );

        let tick = process_reminders(vault.as_bytes(), now(), Locale::En);
        assert!(tick.reminders.is_empty());
        assert!(tick.vault.is_none());
    }

    #[test]
    fn skips_auto_subscriptions_missing_an_id_or_a_usable_due_date() {
        let due_raw = Local
            .with_ymd_and_hms(2026, 7, 6, 23, 59, 59)
            .single()
            .unwrap()
            .with_timezone(&Utc)
            .to_rfc3339_opts(SecondsFormat::Millis, true);
        let vault = format!(
            r#"{{
              "settings":{{"modules":{{"subscriptions":{{"enabled":true}}}}}},
              "modules":{{"subscriptions":[
                {{"id":"no-date","service":"A","autoRenew":true,"cycle":"monthly"}},
                {{"id":"bad-date","service":"B","nextDueDate":"whenever","autoRenew":true,"cycle":"monthly"}},
                {{"service":"C","nextDueDate":"{due_raw}","autoRenew":true,"cycle":"monthly"}}
              ]}}
            }}"#
        );

        let tick = process_reminders(vault.as_bytes(), now(), Locale::En);
        assert!(tick.reminders.is_empty());
        assert!(tick.vault.is_none());
    }

    #[test]
    fn notifies_without_rolling_when_the_cycle_cannot_advance() {
        let due_raw = Local
            .with_ymd_and_hms(2026, 7, 6, 23, 59, 59)
            .single()
            .unwrap()
            .with_timezone(&Utc)
            .to_rfc3339_opts(SecondsFormat::Millis, true);
        let vault = format!(
            r#"{{
              "settings":{{"modules":{{"subscriptions":{{"enabled":true}}}}}},
              "modules":{{"subscriptions":[
                {{"id":"custom-none","service":"A","nextDueDate":"{due_raw}","autoRenew":true,"cycle":"custom","customIntervalDays":null}},
                {{"id":"unknown","service":"B","nextDueDate":"{due_raw}","autoRenew":true,"cycle":"fortnightly"}}
              ]}}
            }}"#
        );

        let tick = process_reminders(vault.as_bytes(), now(), Locale::En);

        // Both are due, so both notify — but neither cycle can compute a next date,
        // so the vault must not be rewritten.
        assert_eq!(tick.reminders.len(), 2);
        assert!(tick.vault.is_none());
    }

    #[test]
    fn rolls_yearly_custom_and_multi_period_weekly_cycles() {
        let old = Local
            .with_ymd_and_hms(2026, 6, 14, 23, 59, 59)
            .single()
            .unwrap()
            .with_timezone(&Utc)
            .to_rfc3339_opts(SecondsFormat::Millis, true);
        let recent = Local
            .with_ymd_and_hms(2026, 7, 6, 23, 59, 59)
            .single()
            .unwrap()
            .with_timezone(&Utc)
            .to_rfc3339_opts(SecondsFormat::Millis, true);
        let vault = format!(
            r#"{{
              "settings":{{"modules":{{"subscriptions":{{"enabled":true}}}}}},
              "modules":{{"subscriptions":[
                {{"id":"yearly","service":"Domain","nextDueDate":"{recent}","autoRenew":true,"cycle":"yearly","customIntervalDays":null}},
                {{"id":"custom","service":"Box","nextDueDate":"{recent}","autoRenew":true,"cycle":"custom","customIntervalDays":10}},
                {{"id":"weekly","service":"Wash","nextDueDate":"{old}","autoRenew":true,"cycle":"weekly","customIntervalDays":null}}
              ]}}
            }}"#
        );

        let tick = process_reminders(vault.as_bytes(), now(), Locale::En);
        assert_eq!(tick.reminders.len(), 3);

        let updated = serde_json::from_slice::<Value>(tick.vault.as_ref().unwrap()).unwrap();
        let day_of = |index: usize| {
            let raw = updated["modules"]["subscriptions"][index]["nextDueDate"]
                .as_str()
                .unwrap();
            local_calendar_day(parse_rfc3339(raw).unwrap())
        };

        assert_eq!(day_of(0), NaiveDate::from_ymd_opt(2027, 7, 6).unwrap());
        assert_eq!(day_of(1), NaiveDate::from_ymd_opt(2026, 7, 16).unwrap());
        // Weekly from 06-14 needs five hops to clear today (07-12).
        assert_eq!(day_of(2), NaiveDate::from_ymd_opt(2026, 7, 19).unwrap());
    }

    #[test]
    fn reminder_text_follows_the_requested_locale() {
        let due = Utc.with_ymd_and_hms(2026, 7, 12, 11, 5, 0).unwrap();
        let vault = format!(
            r#"{{
              "settings":{{"modules":{{"todos":{{"enabled":true}}}}}},
              "modules":{{"todos":[{{
                "id":"todo-1","title":"喝水","done":false,"dueAt":"{}",
                "notifyLeadMinutes":0,"priority":"high","category":"Personal"
              }}]}}
            }}"#,
            due.to_rfc3339()
        );

        let reminders = process_reminders(vault.as_bytes(), now(), Locale::ZhCn).reminders;

        assert_eq!(reminders[0].title, "待办到期：喝水");
        assert!(reminders[0].body.as_deref().unwrap().contains("高优先级"));
    }

    fn local_today() -> NaiveDate {
        local_calendar_day(now())
    }

    fn day(offset_days: i64) -> String {
        (local_today() + chrono::Duration::days(offset_days))
            .format("%Y-%m-%d")
            .to_string()
    }

    fn years_before(date: &str, years: u32) -> String {
        parse_calendar_day(date)
            .unwrap()
            .checked_sub_months(Months::new(years * 12))
            .unwrap()
            .format("%Y-%m-%d")
            .to_string()
    }

    /// An active yearly policy, with `overrides` merged over the defaults.
    fn policy(id: &str, overrides: Value) -> Value {
        let mut policy = json!({
            "id": id,
            "name": "Health Plus",
            "company": "Ping An",
            "status": "active",
            "insured": "Alice",
            "premium": 3600,
            "currency": "cny",
            "paymentFrequency": "yearly",
            "paymentYears": 10,
            "firstPaymentDate": years_before(&day(5), 2),
            "paymentsStoppedOn": "",
            "coverageUntil": { "date": null, "age": null }
        });
        for (key, value) in overrides.as_object().unwrap() {
            policy[key] = value.clone();
        }
        policy
    }

    fn insurance_vault(settings: Value, policies: Vec<Value>) -> Vec<u8> {
        serde_json::to_vec(&json!({
            "settings": { "modules": { "insurance": settings } },
            "modules": { "insurance": policies }
        }))
        .unwrap()
    }

    fn insurance_reminders(settings: Value, policies: Vec<Value>, locale: Locale) -> Vec<Reminder> {
        process_reminders(&insurance_vault(settings, policies), now(), locale).reminders
    }

    #[test]
    fn reminds_of_the_next_premium_within_the_default_lead_days() {
        let reminders = insurance_reminders(
            json!({ "enabled": true }),
            vec![policy("pol-1", json!({}))],
            Locale::En,
        );

        assert_eq!(reminders.len(), 1);
        assert_eq!(
            reminders[0].key,
            format!("insurance:pol-1:premium:{}", day(5))
        );
        assert_eq!(reminders[0].module_id, "insurance");
        assert_eq!(reminders[0].item_id, "pol-1");
        assert_eq!(reminders[0].title, "Insurance premium due: Health Plus");
        assert_eq!(
            reminders[0].body.as_deref().unwrap(),
            format!("Due {} - CNY 3600.00 - Alice - Ping An", day(5))
        );

        let zh = insurance_reminders(
            json!({ "enabled": true }),
            vec![policy("pol-1", json!({ "insured": " ", "company": "" }))],
            Locale::ZhCn,
        );
        assert_eq!(zh[0].title, "保费即将到期：Health Plus");
        assert!(zh[0].body.as_deref().unwrap().ends_with("CNY 3600.00"));
    }

    #[test]
    fn premium_lead_days_follow_the_module_setting() {
        let later = policy(
            "pol-1",
            json!({ "firstPaymentDate": years_before(&day(10), 1) }),
        );

        assert!(
            insurance_reminders(json!({ "enabled": true }), vec![later.clone()], Locale::En)
                .is_empty()
        );
        assert_eq!(
            insurance_reminders(
                json!({ "enabled": true, "defaultLeadDays": 10 }),
                vec![later.clone()],
                Locale::En
            )
            .len(),
            1
        );
        // A premium due today is still inside a zero-day lead.
        let today = policy(
            "pol-2",
            json!({ "firstPaymentDate": years_before(&day(0), 3) }),
        );
        assert_eq!(
            insurance_reminders(
                json!({ "enabled": true, "defaultLeadDays": 0 }),
                vec![today, later],
                Locale::En
            )
            .len(),
            1
        );
    }

    #[test]
    fn skips_insurance_when_the_module_is_disabled() {
        assert!(insurance_reminders(
            json!({ "enabled": false }),
            vec![policy("pol-1", json!({}))],
            Locale::En
        )
        .is_empty());
    }

    #[test]
    fn skips_policies_that_no_longer_pay_premiums() {
        let birthday_61_years_ago = years_before(&day(-1), 61);
        let policies = vec![
            policy("paid-up", json!({ "status": "paidUp" })),
            policy("claimed", json!({ "status": "claimed" })),
            policy(
                "cover-ended",
                json!({ "coverageUntil": { "date": day(-1), "age": null } }),
            ),
            policy(
                "aged-out",
                json!({ "coverageUntil": { "date": null, "age": 60 } }),
            ),
            policy("stopped", json!({ "paymentsStoppedOn": day(5) })),
            policy("all-paid", json!({ "paymentYears": 2 })),
            policy("no-start", json!({ "firstPaymentDate": "" })),
            policy("bad-start", json!({ "firstPaymentDate": "2026-7-1" })),
        ];

        let reminders = insurance_reminders(
            json!({ "enabled": true, "birthDates": { "Alice": birthday_61_years_ago } }),
            policies,
            Locale::En,
        );

        assert!(reminders.is_empty(), "{reminders:?}");
    }

    #[test]
    fn keeps_reminding_while_cover_lasts_or_cannot_be_placed() {
        let policies = vec![
            policy(
                "cover-today",
                json!({ "coverageUntil": { "date": day(0), "age": null } }),
            ),
            // An age without the insured's birthday can't end the cover yet.
            policy(
                "age-unknown",
                json!({ "insured": "Bob", "coverageUntil": { "date": null, "age": 60 } }),
            ),
            policy(
                "age-ahead",
                json!({ "insured": " Alice ", "coverageUntil": { "date": null, "age": 80 } }),
            ),
            policy("stopped-later", json!({ "paymentsStoppedOn": day(6) })),
        ];

        let reminders = insurance_reminders(
            json!({ "enabled": true, "birthDates": { "Alice": years_before(&day(0), 40) } }),
            policies,
            Locale::En,
        );

        let ids: Vec<_> = reminders.iter().map(|r| r.item_id.as_str()).collect();
        assert_eq!(
            ids,
            ["cover-today", "age-unknown", "age-ahead", "stopped-later"]
        );
    }

    #[test]
    fn premium_dates_match_the_frontend_schedule() {
        let dates = |overrides: Value| -> Vec<String> {
            premium_dates(&policy("pol", overrides), local_today())
                .iter()
                .map(|date| date.format("%Y-%m-%d").to_string())
                .collect()
        };

        // Monthly steps from the first day, so the 31st clamps per month and comes back.
        let monthly = dates(json!({
            "paymentFrequency": "monthly", "paymentYears": 1, "firstPaymentDate": "2026-01-31"
        }));
        assert_eq!(monthly.len(), 12);
        assert_eq!(&monthly[..3], ["2026-01-31", "2026-02-28", "2026-03-31"]);

        assert_eq!(
            dates(
                json!({ "paymentFrequency": "single", "paymentYears": 5, "firstPaymentDate": "2020-02-29" })
            ),
            ["2020-02-29"]
        );
        assert_eq!(
            dates(
                json!({ "paymentYears": 3.9, "firstPaymentDate": "2020-02-29", "paymentsStoppedOn": "2022-02-28" })
            ),
            ["2020-02-29", "2021-02-28"]
        );
        assert!(dates(json!({ "paymentYears": -2 })).is_empty());
        assert_eq!(
            dates(json!({ "paymentFrequency": "monthly", "paymentYears": 500 })).len(),
            MAX_PREMIUM_OCCURRENCES as usize
        );
    }

    #[test]
    fn renewing_policies_remind_every_period_with_renewal_wording() {
        // Bought ten years ago on a one-year term: renewal ignores paymentYears and coverageUntil.
        let renewing = |id: &str, mode: &str| {
            policy(
                id,
                json!({
                    "renewal": mode,
                    "paymentYears": 1,
                    "firstPaymentDate": years_before(&day(5), 10),
                    "coverageUntil": { "date": years_before(&day(5), 9), "age": null },
                    "paymentAccount": " 招行 1234 "
                }),
            )
        };
        let reminders = insurance_reminders(
            json!({ "enabled": true }),
            vec![renewing("manual", "manual"), renewing("auto", "auto")],
            Locale::ZhCn,
        );

        assert_eq!(reminders.len(), 2);
        assert_eq!(
            reminders[0].key,
            format!("insurance:manual:premium:{}", day(5))
        );
        assert_eq!(reminders[0].title, "续保缴费即将到期：Health Plus");
        assert!(!reminders[0].body.as_deref().unwrap().contains("招行"));
        assert_eq!(reminders[1].title, "即将自动扣费续保：Health Plus");
        assert!(reminders[1]
            .body
            .as_deref()
            .unwrap()
            .ends_with("扣费账户：招行 1234"));

        let stopped = policy(
            "stopped",
            json!({ "renewal": "auto", "paymentsStoppedOn": day(1) }),
        );
        let ended = policy(
            "ended",
            json!({ "renewal": "manual", "status": "surrendered" }),
        );
        assert!(
            insurance_reminders(json!({ "enabled": true }), vec![stopped, ended], Locale::En)
                .is_empty()
        );
    }

    #[test]
    fn renewing_premium_dates_run_through_the_next_one() {
        let dates = |overrides: Value| -> Vec<String> {
            premium_dates(
                &policy("pol", overrides),
                NaiveDate::from_ymd_opt(2026, 3, 1).unwrap(),
            )
            .iter()
            .map(|date| date.format("%Y-%m-%d").to_string())
            .collect()
        };

        assert_eq!(
            dates(
                json!({ "renewal": "auto", "paymentYears": 1, "firstPaymentDate": "2024-03-01" })
            ),
            ["2024-03-01", "2025-03-01", "2026-03-01"]
        );
        assert_eq!(
            dates(json!({
                "renewal": "manual", "paymentFrequency": "monthly", "firstPaymentDate": "2025-12-15"
            })),
            ["2025-12-15", "2026-01-15", "2026-02-15", "2026-03-15"]
        );
        // A lump sum makes no sense for renewing cover: it renews yearly.
        assert_eq!(
            dates(
                json!({ "renewal": "auto", "paymentFrequency": "single", "firstPaymentDate": "2025-06-01" })
            ),
            ["2025-06-01", "2026-06-01"]
        );
        assert_eq!(
            dates(json!({
                "renewal": "auto", "firstPaymentDate": "2023-03-01", "paymentsStoppedOn": "2025-01-01"
            })),
            ["2023-03-01", "2024-03-01"]
        );
        assert_eq!(renewal_mode(&json!({ "renewal": "weekly" })), "none");
    }

    #[test]
    fn parses_only_strict_calendar_days() {
        assert_eq!(
            parse_calendar_day(" 2026-07-01 "),
            NaiveDate::from_ymd_opt(2026, 7, 1)
        );
        for bad in ["2026-7-01", "2026-02-30", "20260-7-01", "2026/07/01", ""] {
            assert_eq!(parse_calendar_day(bad), None, "{bad}");
        }
    }
}
