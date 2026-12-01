//! Проверка имени хоста: DNS-резолв и один ICMP-запрос через системный `ping`.
//! Сеть используется только по явному действию пользователя; команда ничего не пишет.

use std::collections::BTreeSet;
use std::net::ToSocketAddrs;
use std::process::Command;
use std::time::Instant;

use serde::Serialize;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HostCheck {
    pub host: String,
    pub resolved: bool,
    pub addresses: Vec<String>,
    pub ping: bool,
    pub rtt_ms: Option<u128>,
    pub error_kind: Option<String>,
    pub error: Option<String>,
}

pub fn normalize_host(raw: &str) -> Result<String, String> {
    let host = raw.trim().trim_end_matches('.').to_ascii_lowercase();
    if host.is_empty() {
        return Err("имя хоста пустое".to_string());
    }
    if host.len() > 253 {
        return Err("имя хоста длиннее 253 символов".to_string());
    }
    if !host
        .chars()
        .all(|ch| ch.is_ascii_alphanumeric() || ch == '.' || ch == '-')
    {
        return Err("в имени хоста допустимы латиница, цифры, точка и дефис".to_string());
    }
    if host.starts_with('-') || host.starts_with('.') || host.ends_with('-') || host.ends_with('.') {
        return Err("имя хоста не может начинаться или заканчиваться точкой или дефисом".to_string());
    }
    for label in host.split('.') {
        if label.is_empty() {
            return Err("в имени хоста пустая часть между точками".to_string());
        }
        if label.len() > 63 {
            return Err("часть имени хоста длиннее 63 символов".to_string());
        }
        if label.starts_with('-') || label.ends_with('-') {
            return Err("часть имени хоста не может начинаться или заканчиваться дефисом".to_string());
        }
    }
    Ok(host)
}

fn resolve(host: &str) -> Vec<String> {
    let mut addresses = BTreeSet::new();
    if let Ok(iter) = (host, 0u16).to_socket_addrs() {
        for address in iter {
            if addresses.len() >= 5 {
                break;
            }
            addresses.insert(address.ip().to_string());
        }
    }
    addresses.into_iter().collect()
}

fn parse_rtt(text: &str) -> Option<u128> {
    let lower = text.to_lowercase();
    for marker in ["time=", "time<", "время=", "время<"] {
        if let Some(position) = lower.find(marker) {
            let rest = &text[position + marker.len()..];
            let digits: String = rest
                .chars()
                .take_while(|ch| ch.is_ascii_digit() || *ch == '.')
                .collect();
            if let Ok(value) = digits.parse::<f64>() {
                return Some(value.round() as u128);
            }
        }
    }
    None
}

fn ping_host(host: &str) -> (bool, Option<u128>, String) {
    let started = Instant::now();
    let output = {
        #[cfg(target_os = "windows")]
        {
            use std::os::windows::process::CommandExt;
            let mut command = Command::new("ping");
            command.args(["-n", "1", "-w", "1500", host]);
            command.creation_flags(0x08000000);
            command.output()
        }
        #[cfg(not(target_os = "windows"))]
        {
            Command::new("ping")
                .args(["-c", "1", "-W", "2", host])
                .output()
        }
    };

    match output {
        Ok(result) => {
            if result.status.success() {
                let text = String::from_utf8_lossy(&result.stdout);
                let rtt = parse_rtt(&text).or_else(|| Some(started.elapsed().as_millis()));
                (true, rtt, String::new())
            } else {
                (false, None, "хост не ответил на ping".to_string())
            }
        }
        Err(error) => (
            false,
            None,
            format!("не удалось запустить системный ping: {error}"),
        ),
    }
}

pub fn check_host(raw: &str) -> HostCheck {
    let host = match normalize_host(raw) {
        Ok(host) => host,
        Err(message) => {
            return HostCheck {
                host: raw.trim().to_string(),
                resolved: false,
                addresses: Vec::new(),
                ping: false,
                rtt_ms: None,
                error_kind: Some("invalid".to_string()),
                error: Some(message),
            }
        }
    };

    let addresses = resolve(&host);
    if addresses.is_empty() {
        return HostCheck {
            host,
            resolved: false,
            addresses,
            ping: false,
            rtt_ms: None,
            error_kind: Some("dns".to_string()),
            error: Some("не удалось разрешить имя".to_string()),
        };
    }

    let (ping, rtt_ms, message) = ping_host(&host);
    HostCheck {
        host,
        resolved: true,
        addresses,
        ping,
        rtt_ms,
        error_kind: if ping { None } else { Some("ping".to_string()) },
        error: if ping { None } else { Some(message) },
    }
}

#[cfg(test)]
mod tests {
    use super::{normalize_host, parse_rtt};

    #[test]
    fn normalizes_fqdn() {
        assert_eq!(
            normalize_host(" srv-pd-tst-dca.dixy.local. ").unwrap(),
            "srv-pd-tst-dca.dixy.local"
        );
        assert_eq!(normalize_host("SRV01").unwrap(), "srv01");
    }

    #[test]
    fn rejects_unsafe_hosts() {
        assert!(normalize_host("").is_err());
        assert!(normalize_host("host; rm -rf /").is_err());
        assert!(normalize_host("-f").is_err());
        assert!(normalize_host("host name").is_err());
        assert!(normalize_host("host/path").is_err());
        assert!(normalize_host("срв01").is_err());
        assert!(normalize_host(".host").is_err());
        assert!(normalize_host("host..local").is_err());
    }

    #[test]
    fn parses_rtt_from_localized_ping() {
        assert_eq!(parse_rtt("Reply from 10.0.0.1: time=4ms TTL=64"), Some(4));
        assert_eq!(parse_rtt("Ответ от 10.0.0.1: время=7мс TTL=64"), Some(7));
        assert_eq!(parse_rtt("Reply from 10.0.0.1: time<1ms TTL=64"), Some(1));
        assert_eq!(parse_rtt("нет времени"), None);
    }

    #[test]
    fn invalid_host_does_not_touch_network() {
        let result = super::check_host("host; rm -rf /");
        assert_eq!(result.error_kind.as_deref(), Some("invalid"));
        assert!(!result.resolved);
        assert!(!result.ping);
        assert!(result.addresses.is_empty());
    }
}
