use std::{io::Cursor, time::SystemTime};

use axum::body::Bytes;
use sha2::{Digest, Sha256};
use sqlx::PgPool;
use url::Url;
use zip::ZipArchive;

use crate::adapter::r2::R2SectorStorage;

use super::model::{SectorRelease, SectorReleaseConfig, test_key_hash};
use super::repository::SectorReleaseRepository;

#[derive(Debug, thiserror::Error)]
pub enum SectorReleaseError {
    #[error("sector release not found")]
    NotFound,
    #[error("sector archive {0} was not found")]
    ArchiveNotFound(String),
    #[error("sector archive is empty")]
    ArchiveEmpty,
    #[error("sector archive is not a valid ZIP")]
    InvalidArchive,
    #[error("a release already uses this version")]
    Conflict,
    #[error("sector archive storage is unavailable")]
    StorageUnavailable,
    #[error(transparent)]
    Database(sqlx::Error),
}

impl From<sqlx::Error> for SectorReleaseError {
    fn from(error: sqlx::Error) -> Self {
        if matches!(&error, sqlx::Error::Database(error) if error.is_unique_violation()) {
            Self::Conflict
        } else {
            Self::Database(error)
        }
    }
}

#[derive(Clone)]
pub struct SectorReleaseService {
    repository: SectorReleaseRepository,
    storage: Option<R2SectorStorage>,
}

impl SectorReleaseService {
    pub fn new(db: PgPool, storage: Option<R2SectorStorage>) -> Self {
        Self {
            repository: SectorReleaseRepository(db),
            storage,
        }
    }

    pub async fn list(
        &self,
        client: &str,
        keys: &[&str],
        is_engineer: bool,
    ) -> Result<Vec<SectorRelease>, sqlx::Error> {
        let releases = self.repository.list(client).await?;
        if is_engineer {
            return Ok(releases);
        }
        let hashes: Vec<_> = keys.iter().map(|key| test_key_hash(key)).collect();
        Ok(releases
            .into_iter()
            .filter(|release| {
                release
                    .config
                    .test_key_hash
                    .as_ref()
                    .is_none_or(|hash| hashes.contains(hash))
            })
            .collect())
    }

    pub async fn download(
        &self,
        client: &str,
        version: &str,
        keys: &[&str],
    ) -> Result<Url, SectorReleaseError> {
        let release = self
            .repository
            .find(client, version)
            .await?
            .filter(|release| {
                release
                    .config
                    .test_key_hash
                    .as_ref()
                    .is_none_or(|hash| keys.iter().any(|key| test_key_hash(key) == *hash))
            })
            .ok_or(SectorReleaseError::NotFound)?;
        let storage = self
            .storage
            .as_ref()
            .ok_or(SectorReleaseError::StorageUnavailable)?;
        storage
            .download_url(
                &release.config.client,
                &release.config.version,
                SystemTime::now(),
            )
            .map_err(|error| {
                tracing::error!(%error, "failed to sign sector download");
                SectorReleaseError::StorageUnavailable
            })
    }

    pub async fn create(
        &self,
        config: SectorReleaseConfig,
        archive: Bytes,
    ) -> Result<SectorRelease, SectorReleaseError> {
        let storage = self
            .storage
            .as_ref()
            .ok_or(SectorReleaseError::StorageUnavailable)?;
        let (size, sha256) = tokio::task::spawn_blocking({
            let archive = archive.clone();
            move || {
                if archive.is_empty()
                    || ZipArchive::new(Cursor::new(&archive))
                        .map_err(|_| SectorReleaseError::InvalidArchive)?
                        .is_empty()
                {
                    return Err(SectorReleaseError::ArchiveEmpty);
                }
                let sha256 = Sha256::digest(&archive)
                    .iter()
                    .map(|byte| format!("{byte:02x}"))
                    .collect();
                Ok((archive.len() as i64, sha256))
            }
        })
        .await
        .map_err(|error| {
            tracing::error!(%error, "failed to validate sector archive");
            SectorReleaseError::InvalidArchive
        })??;
        let release = SectorRelease {
            config,
            size,
            sha256,
        };

        // Reserve the version before writing its object and publish only after R2 accepts it.
        let mut transaction = self.repository.0.begin().await?;
        SectorReleaseRepository::create(&mut transaction, &release).await?;
        storage
            .upload(
                &release.config.client,
                &release.config.version,
                archive,
                &release.sha256,
            )
            .await
            .map_err(|error| {
                tracing::error!(%error, "failed to upload sector archive");
                SectorReleaseError::StorageUnavailable
            })?;
        transaction.commit().await?;
        Ok(release)
    }

    pub async fn update(
        &self,
        config: SectorReleaseConfig,
    ) -> Result<SectorRelease, SectorReleaseError> {
        let mut transaction = self.repository.0.begin().await?;
        if !SectorReleaseRepository::lock(&mut transaction, &config.client, &config.version).await?
        {
            return Err(SectorReleaseError::NotFound);
        }
        let release = self.read_archive(config).await?;
        SectorReleaseRepository::update(&mut transaction, &release).await?;
        transaction.commit().await?;
        Ok(release)
    }

    async fn read_archive(
        &self,
        config: SectorReleaseConfig,
    ) -> Result<SectorRelease, SectorReleaseError> {
        let storage = self
            .storage
            .as_ref()
            .ok_or(SectorReleaseError::StorageUnavailable)?;
        let (size, sha256) = storage
            .archive_metadata(&config.client, &config.version)
            .await
            .map_err(|error| {
                tracing::error!(%error, "failed to read sector archive");
                SectorReleaseError::StorageUnavailable
            })?
            .ok_or_else(|| {
                SectorReleaseError::ArchiveNotFound(format!(
                    "navdata/{}/{}.zip",
                    config.client, config.version
                ))
            })?;
        if size == 0 {
            return Err(SectorReleaseError::ArchiveEmpty);
        }
        Ok(SectorRelease {
            config,
            size,
            sha256,
        })
    }

    pub async fn delete(&self, client: &str, version: &str) -> Result<(), SectorReleaseError> {
        if !self.repository.delete(client, version).await? {
            return Err(SectorReleaseError::NotFound);
        }
        Ok(())
    }
}
