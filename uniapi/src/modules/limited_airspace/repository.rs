use super::model::Application;
use sqlx::PgPool;
use uuid::Uuid;

pub(super) async fn list(
    db: &PgPool,
    applicant: Option<Uuid>,
) -> Result<Vec<Application>, sqlx::Error> {
    sqlx::query_as(
        "SELECT id, applicant_id, starts_at, ends_at, kind, lower_ft, upper_ft, label,
                remarks, center, radius_nm, polygon, approved
         FROM limited_airspace_application
         WHERE $1::uuid IS NULL OR applicant_id = $1
         ORDER BY submitted_at DESC",
    )
    .bind(applicant)
    .fetch_all(db)
    .await
}

pub(super) async fn insert(db: &PgPool, application: Application) -> Result<(), sqlx::Error> {
    sqlx::query(
        "INSERT INTO limited_airspace_application
            (id, applicant_id, starts_at, ends_at, kind, lower_ft, upper_ft, label, remarks, center, radius_nm, polygon)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)",
    )
    .bind(application.id)
    .bind(application.applicant_id)
    .bind(application.starts_at)
    .bind(application.ends_at)
    .bind(application.kind)
    .bind(application.lower_ft)
    .bind(application.upper_ft)
    .bind(application.label)
    .bind(application.remarks)
    .bind(application.center)
    .bind(application.radius_nm)
    .bind(application.polygon)
    .execute(db).await?;
    Ok(())
}

pub(super) async fn review(
    db: &PgPool,
    id: Uuid,
    reviewer: Uuid,
    approved: bool,
) -> Result<Option<bool>, sqlx::Error> {
    sqlx::query_scalar(
        "WITH reviewed AS (
            UPDATE limited_airspace_application SET reviewer_id = $2, approved = $3
            WHERE id = $1 AND approved IS NULL RETURNING id
         )
         SELECT EXISTS (SELECT FROM reviewed) FROM limited_airspace_application WHERE id = $1",
    )
    .bind(id)
    .bind(reviewer)
    .bind(approved)
    .fetch_optional(db)
    .await
}
