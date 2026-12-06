use std::time::SystemTime;

use sqlx::PgPool;
use url::Url;

use crate::adapter::r2::R2DownloadSigner;

use super::model::{SectorRelease, test_key_hash};
use super::repository::SectorReleaseRepository;

#[derive(Debug, thiserror::Error)]
pub enum SectorReleaseError {
    #[error("sector release not found")]
    NotFound,
    #[error("a release already uses this version or ZIP identifier")]
    Conflict,
    #[error("sector download signing is unavailable")]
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
    signer: Option<R2DownloadSigner>,
}

impl SectorReleaseService {
    pub(crate) fn new(db: PgPool, signer: Option<R2DownloadSigner>) -> Self {
        Self {
            repository: SectorReleaseRepository(db),
            signer,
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
                    .any(|release| release.test_key_hash.as_ref() == Some(hash))
            })
            .map(|(key, _)| (*key).to_owned())
            .collect();
        let visible = releases
            .into_iter()
            .filter(|release| {
                release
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
        version: &str,
        keys: &[&str],
    ) -> Result<Url, SectorReleaseError> {
        let release = self
            .repository
            .find(client, version)
            .await?
            .filter(|release| {
                release
                    .test_key_hash
                    .as_ref()
                    .is_none_or(|hash| keys.iter().any(|key| test_key_hash(key) == *hash))
            })
            .ok_or(SectorReleaseError::NotFound)?;
        let signer = self
            .signer
            .as_ref()
            .ok_or(SectorReleaseError::StorageUnavailable)?;
        signer
            .download_url(&release.client, &release.identifier, SystemTime::now())
            .map_err(|error| {
                tracing::error!(%error, "failed to sign sector download");
                SectorReleaseError::StorageUnavailable
            })
    }

    pub async fn create(
        &self,
        release: SectorRelease,
    ) -> Result<SectorRelease, SectorReleaseError> {
        self.repository.create(&release).await?;
        Ok(release)
    }

    pub async fn update(
        &self,
        release: SectorRelease,
    ) -> Result<SectorRelease, SectorReleaseError> {
        if !self.repository.update(&release).await? {
            return Err(SectorReleaseError::NotFound);
        }
        Ok(release)
    }

    pub async fn delete(&self, client: &str, version: &str) -> Result<(), SectorReleaseError> {
        if !self.repository.delete(client, version).await? {
            return Err(SectorReleaseError::NotFound);
        }
        Ok(())
    }
}
