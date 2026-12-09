use axum::body::Bytes;
use axum::extract::{Multipart, multipart::MultipartError};
use axum::http::StatusCode;
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

use crate::error::ApiError;

use super::model::{
    SectorRelease, SectorReleaseConfig, test_key_hash, valid_launcher_version, valid_version,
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
            version: release.config.version,
            size: release.size,
            sha256: release.sha256,
            minimum_version: release.config.minimum_version,
            minimum_launcher_version: release.config.minimum_launcher_version,
        }
    }
}

#[derive(Serialize, ToSchema)]
pub struct SectorReleaseList {
    pub releases: Vec<SectorReleaseDto>,
}

#[derive(Serialize, ToSchema)]
pub struct SectorDownloadUrl {
    pub url: String,
}

#[derive(Deserialize, ToSchema)]
pub struct SectorReleaseSaveRequest {
    /// Canonical launcher version such as 2612.1 or 2612.1-beta.
    pub version: String,
    pub minimum_version: Option<String>,
    pub minimum_launcher_version: Option<String>,
    /// Required for beta releases. Supply a high-entropy key using letters, digits, underscores or hyphens.
    pub test_key: Option<String>,
}

pub(super) const MAX_ARCHIVE_BYTES: usize = 64 * 1024 * 1024;

#[derive(ToSchema)]
pub struct SectorReleaseUpload {
    #[serde(flatten)]
    pub metadata: SectorReleaseSaveRequest,
    /// Release ZIP, up to 64 MiB.
    #[schema(value_type = String, format = Binary)]
    pub archive: Bytes,
}

impl SectorReleaseUpload {
    pub(super) async fn from_multipart(mut multipart: Multipart) -> Result<Self, ApiError> {
        let (mut version, mut minimum_version, mut minimum_launcher_version, mut test_key) =
            (None, None, None, None);
        let mut archive = None;
        while let Some(field) = multipart.next_field().await.map_err(multipart_error)? {
            let name = field.name().unwrap_or_default().to_owned();
            let value = match name.as_str() {
                "version" => &mut version,
                "minimum_version" => &mut minimum_version,
                "minimum_launcher_version" => &mut minimum_launcher_version,
                "test_key" => &mut test_key,
                "archive" if archive.is_none() => {
                    let bytes = field.bytes().await.map_err(multipart_error)?;
                    if bytes.len() > MAX_ARCHIVE_BYTES {
                        return Err(ApiError::SectorArchiveTooLarge);
                    }
                    archive = Some(bytes);
                    continue;
                }
                "archive" => return Err(ApiError::bad_request(name, "duplicate field")),
                _ => return Err(ApiError::bad_request(name, "unexpected field")),
            };
            if value.is_some() {
                return Err(ApiError::bad_request(name, "duplicate field"));
            }
            *value = Some(field.text().await.map_err(multipart_error)?);
        }
        Ok(Self {
            metadata: SectorReleaseSaveRequest {
                version: version.ok_or_else(|| ApiError::bad_request("version", "required"))?,
                minimum_version,
                minimum_launcher_version,
                test_key,
            },
            archive: archive.ok_or_else(|| ApiError::bad_request("archive", "ZIP is required"))?,
        })
    }
}

fn multipart_error(error: MultipartError) -> ApiError {
    if error.status() == StatusCode::PAYLOAD_TOO_LARGE {
        ApiError::SectorArchiveTooLarge
    } else {
        ApiError::bad_request("multipart", "invalid form data")
    }
}

impl SectorReleaseSaveRequest {
    pub(super) fn into_config(self, client: String) -> Result<SectorReleaseConfig, ApiError> {
        validate_client(&client)?;
        validate_version(&self.version)?;
        if self
            .minimum_version
            .as_deref()
            .is_some_and(|version| !valid_version(version))
        {
            return Err(ApiError::bad_request(
                "minimum_version",
                "expected AIRAC.VERSION or AIRAC.VERSION-beta",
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
        let test_key_hash = match (self.version.ends_with("-beta"), self.test_key) {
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
        Ok(SectorReleaseConfig {
            client,
            version: self.version,
            minimum_version: self.minimum_version,
            minimum_launcher_version: self.minimum_launcher_version,
            test_key_hash,
        })
    }
}

pub(super) fn validate_client(client: &str) -> Result<(), ApiError> {
    if client != "vatsys" {
        return Err(ApiError::bad_request("client", "expected vatsys"));
    }
    Ok(())
}

pub(super) fn validate_version(version: &str) -> Result<(), ApiError> {
    if !valid_version(version) {
        return Err(ApiError::bad_request(
            "version",
            "expected AIRAC.VERSION or AIRAC.VERSION-beta",
        ));
    }
    Ok(())
}
