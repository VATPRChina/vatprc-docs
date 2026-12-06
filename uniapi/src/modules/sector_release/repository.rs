use sqlx::PgPool;

use super::model::SectorRelease;

#[derive(Clone)]
pub(super) struct SectorReleaseRepository(pub(super) PgPool);

impl SectorReleaseRepository {
    pub(super) async fn list(&self, client: &str) -> Result<Vec<SectorRelease>, sqlx::Error> {
        sqlx::query_as("SELECT * FROM sector_release WHERE client = $1 ORDER BY version")
            .bind(client)
            .fetch_all(&self.0)
            .await
    }

    pub(super) async fn find(
        &self,
        client: &str,
        version: &str,
    ) -> Result<Option<SectorRelease>, sqlx::Error> {
        sqlx::query_as("SELECT * FROM sector_release WHERE client = $1 AND version = $2")
            .bind(client)
            .bind(version)
            .fetch_optional(&self.0)
            .await
    }

    pub(super) async fn create(&self, release: &SectorRelease) -> Result<(), sqlx::Error> {
        sqlx::query(
            "INSERT INTO sector_release
             (client, version, size, sha256, minimum_version, minimum_launcher_version, test_key_hash)
             VALUES ($1, $2, $3, $4, $5, $6, $7)",
        )
        .bind(&release.config.client)
        .bind(&release.config.version)
        .bind(release.size)
        .bind(&release.sha256)
        .bind(&release.config.minimum_version)
        .bind(&release.config.minimum_launcher_version)
        .bind(&release.config.test_key_hash)
        .execute(&self.0)
        .await?;
        Ok(())
    }

    pub(super) async fn update(&self, release: &SectorRelease) -> Result<bool, sqlx::Error> {
        let result = sqlx::query(
            "UPDATE sector_release
             SET size = $3, sha256 = $4, minimum_version = $5,
                 minimum_launcher_version = $6, test_key_hash = $7
             WHERE client = $1 AND version = $2",
        )
        .bind(&release.config.client)
        .bind(&release.config.version)
        .bind(release.size)
        .bind(&release.sha256)
        .bind(&release.config.minimum_version)
        .bind(&release.config.minimum_launcher_version)
        .bind(&release.config.test_key_hash)
        .execute(&self.0)
        .await?;
        Ok(result.rows_affected() != 0)
    }

    pub(super) async fn delete(&self, client: &str, version: &str) -> Result<bool, sqlx::Error> {
        let result = sqlx::query("DELETE FROM sector_release WHERE client = $1 AND version = $2")
            .bind(client)
            .bind(version)
            .execute(&self.0)
            .await?;
        Ok(result.rows_affected() != 0)
    }
}
