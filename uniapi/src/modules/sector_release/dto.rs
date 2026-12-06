use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

use crate::error::ApiError;

use super::model::{
    SectorRelease, test_key_hash, valid_client, valid_identifier, valid_launcher_version,
    valid_version,
};

#[derive(Serialize, ToSchema)]
pub struct SectorReleaseDto {
    pub version: String,
    pub size: i64,
    pub sha256: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub minimum_version: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub minimum_launcher_version: Option<String>,
}

impl From<SectorRelease> for SectorReleaseDto {
    fn from(release: SectorRelease) -> Self {
        Self {
            version: release.version,
            size: release.size,
            sha256: release.sha256,
            minimum_version: release.minimum_version,
            minimum_launcher_version: release.minimum_launcher_version,
        }
    }
}

#[derive(Serialize, ToSchema)]
pub struct SectorReleaseList {
    pub releases: Vec<SectorReleaseDto>,
    pub invalid_test_keys: Vec<String>,
}

#[derive(Serialize, ToSchema)]
pub struct SectorDownloadUrl {
    pub url: String,
}

#[derive(Deserialize, ToSchema)]
pub struct SectorReleaseSaveRequest {
    /// Canonical launcher version such as 2612.1 or 2612.1-test.3.
    pub version: String,
    /// ZIP filename stem under navdata/<client>/. Defaults to the version.
    pub identifier: Option<String>,
    /// ZIP size in bytes.
    #[schema(minimum = 1)]
    pub size: i64,
    /// 64-character hexadecimal SHA-256 of the ZIP.
    pub sha256: String,
    pub minimum_version: Option<String>,
    pub minimum_launcher_version: Option<String>,
    /// Required for beta releases. Supply a high-entropy key using letters, digits, underscores or hyphens.
    pub test_key: Option<String>,
}

impl SectorReleaseSaveRequest {
    pub(super) fn into_release(self, client: String) -> Result<SectorRelease, ApiError> {
        validate_client(&client)?;
        validate_version(&self.version)?;
        let identifier = self.identifier.unwrap_or_else(|| self.version.clone());
        if !valid_identifier(&identifier) {
            return Err(ApiError::bad_request(
                "identifier",
                "expected a ZIP filename stem",
            ));
        }
        if self.size <= 0 {
            return Err(ApiError::bad_request(
                "size",
                "expected a positive byte count",
            ));
        }
        if self.sha256.len() != 64 || !self.sha256.bytes().all(|b| b.is_ascii_hexdigit()) {
            return Err(ApiError::bad_request(
                "sha256",
                "expected 64 hexadecimal digits",
            ));
        }
        if self
            .minimum_version
            .as_deref()
            .is_some_and(|version| !valid_version(version))
        {
            return Err(ApiError::bad_request(
                "minimum_version",
                "expected a canonical sector version",
            ));
        }
        if self
            .minimum_launcher_version
            .as_deref()
            .is_some_and(|version| !valid_launcher_version(version))
        {
            return Err(ApiError::bad_request(
                "minimum_launcher_version",
                "expected a numeric launcher version",
            ));
        }
        let test_key_hash = match (self.version.contains("-test."), self.test_key) {
            (false, None) => None,
            (true, Some(key))
                if !key.is_empty()
                    && key.len() <= 128
                    && key
                        .bytes()
                        .all(|b| b.is_ascii_alphanumeric() || b"_-".contains(&b)) =>
            {
                Some(test_key_hash(&key))
            }
            _ => {
                return Err(ApiError::bad_request(
                    "test_key",
                    "test versions require a valid key; stable versions must omit it",
                ));
            }
        };
        Ok(SectorRelease {
            client,
            version: self.version,
            identifier,
            size: self.size,
            sha256: self.sha256.to_ascii_lowercase(),
            minimum_version: self.minimum_version,
            minimum_launcher_version: self.minimum_launcher_version,
            test_key_hash,
        })
    }
}

pub(super) fn validate_client(client: &str) -> Result<(), ApiError> {
    if !valid_client(client) {
        return Err(ApiError::bad_request(
            "client",
            "expected a lowercase radar client identifier",
        ));
    }
    Ok(())
}

pub(super) fn validate_version(version: &str) -> Result<(), ApiError> {
    if !valid_version(version) {
        return Err(ApiError::bad_request(
            "version",
            "expected a canonical sector version",
        ));
    }
    Ok(())
}
