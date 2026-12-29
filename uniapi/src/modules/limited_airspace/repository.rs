use super::model::LimitedAirspaceRequest;
use sqlx::{PgPool, types::Json};
use uuid::Uuid;

#[derive(sqlx::FromRow)]
pub(super) struct Application {
    pub id: Uuid,
    pub applicant_id: Uuid,
    pub request: Json<LimitedAirspaceRequest>,
    pub approved: Option<bool>,
}

pub(super) async fn list(
    db: &PgPool,
    applicant: Option<Uuid>,
) -> Result<Vec<Application>, sqlx::Error> {
    sqlx::query_as(
        "SELECT id, applicant_id, request, approved FROM limited_airspace_application
         WHERE $1::uuid IS NULL OR applicant_id = $1
         ORDER BY submitted_at DESC",
    )
    .bind(applicant)
    .fetch_all(db)
    .await
}

pub(super) async fn insert(
    db: &PgPool,
    applicant: Uuid,
    request: LimitedAirspaceRequest,
) -> Result<(), sqlx::Error> {
    sqlx::query(
        "INSERT INTO limited_airspace_application (id, applicant_id, request) VALUES ($1, $2, $3)",
    )
    .bind(Uuid::from(ulid::Ulid::generate()))
    .bind(applicant)
    .bind(Json(request))
    .execute(db)
    .await?;
    Ok(())
}

pub(super) async fn review(
    db: &PgPool,
    id: Uuid,
    reviewer: Uuid,
    approved: bool,
) -> Result<bool, sqlx::Error> {
    let result = sqlx::query("UPDATE limited_airspace_application SET reviewer_id = $2, approved = $3 WHERE id = $1 AND approved IS NULL")
        .bind(id).bind(reviewer).bind(approved).execute(db).await?;
    Ok(result.rows_affected() == 1)
}
