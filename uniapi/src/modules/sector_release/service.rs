use std::time::SystemTime;

use sqlx::PgPool;
use url::Url;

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
    #[error("a release already uses this version or ZIP identifier")]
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
    pub(crate) fn new(db: PgPool, storage: Option<R2SectorStorage>) -> Self {
        Self {
            repository: SectorReleaseRepository(db),
            storage,
        }
    }

    pub async fn list(
        &self,
        client: &str,
        keys: &[&str],
    ) -> Result<(Vec<SectorRelease>, Vec<String>), sqlx::Error> {
        let releases = self.repository.list(client).await?;
        let keys: Vec<_> = keys.iter().map(|key| (*key, test_key_hash(key))).collect();
        let invalid = keys
            .iter()
            .filter(|(_, hash)| {
                !releases
                    .iter()
                    .any(|release| release.config.test_key_hash.as_ref() == Some(hash))
            })
            .map(|(key, _)| (*key).to_owned())
            .collect();
        let visible = releases
            .into_iter()
            .filter(|release| {
                release
                    .config
                    .test_key_hash
                    .as_ref()
                    .is_none_or(|hash| keys.iter().any(|(_, key)| key == hash))
            })
            .collect();
        Ok((visible, invalid))
    }

    pub async fn download(
        &self,
        client: &str,
        reference: &str,
        identifier: &str,
        keys: &[&str],
    ) -> Result<Url, SectorReleaseError> {
        let release = self
            .repository
            .find(client, reference, identifier)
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
                &release.config.identifier,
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
    ) -> Result<SectorRelease, SectorReleaseError> {
        let release = self.read_archive(config).await?;
        self.repository.create(&release).await?;
        Ok(release)
    }

    pub async fn update(
        &self,
        config: SectorReleaseConfig,
    ) -> Result<SectorRelease, SectorReleaseError> {
        let release = self.read_archive(config).await?;
        if !self.repository.update(&release).await? {
            return Err(SectorReleaseError::NotFound);
        }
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
            .archive_metadata(&config.client, &config.identifier)
            .await
            .map_err(|error| {
                tracing::error!(%error, "failed to read sector archive");
                SectorReleaseError::StorageUnavailable
            })?
            .ok_or_else(|| {
                SectorReleaseError::ArchiveNotFound(format!(
                    "navdata/{}/{}.zip",
                    config.client, config.identifier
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
