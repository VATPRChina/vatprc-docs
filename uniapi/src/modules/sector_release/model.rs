use std::sync::LazyLock;

use regex::Regex;
use sha2::{Digest, Sha256};

#[derive(sqlx::FromRow)]
pub struct SectorRelease {
    #[sqlx(flatten)]
    pub config: SectorReleaseConfig,
    pub size: i64,
    pub sha256: String,
}

#[derive(sqlx::FromRow)]
pub struct SectorReleaseConfig {
    pub client: String,
    pub version: String,
    pub minimum_version: Option<String>,
    pub minimum_launcher_version: Option<String>,
    pub test_key_hash: Option<Vec<u8>>,
}

pub fn valid_client(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 32
        && value
            .bytes()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-')
}

pub fn valid_version(value: &str) -> bool {
    static PATTERN: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r"^[1-9][0-9]{3}(?:\.(0|[1-9][0-9]*))?(?:-test\.([1-9][0-9]*|0))?$").unwrap()
    });
    let Some(parts) = PATTERN.captures(value) else {
        return false;
    };
    match (parts.get(1), parts.get(2)) {
        (None, Some(_)) => return false,
        (Some(revision), None) if revision.as_str() == "0" => return false,
        _ => {}
    }
    parts
        .iter()
        .skip(1)
        .flatten()
        .all(|part| part.as_str().parse::<i32>().is_ok())
}

pub fn valid_launcher_version(value: &str) -> bool {
    let components: Vec<_> = value.split('.').collect();
    (2..=4).contains(&components.len())
        && components
            .iter()
            .all(|part| part.bytes().all(|c| c.is_ascii_digit()) && part.parse::<i32>().is_ok())
}

pub fn test_key_hash(key: &str) -> Vec<u8> {
    Sha256::digest(key.as_bytes()).to_vec()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_canonical_launcher_versions_only() {
        for version in ["2612", "2612.1", "2612.0-test.1", "2612.1-test.3"] {
            assert!(valid_version(version), "{version}");
        }
        for version in [
            "2612.0",
            "2612-test.1",
            "2612.01",
            "2612.1-test.01",
            "2612.2147483648",
            "../2612",
            "2612.1.zip",
            "vatSys_Sector_Beta_2612_261129",
            "2612\n",
        ] {
            assert!(!valid_version(version), "{version}");
        }
    }
}
