use super::model::{
    Application, LimitedAirspaceBoundary, LimitedAirspaceRequest, LimitedAirspaceType,
};
use crate::modules::navdata::model::GeoPoint;
use chrono::{DateTime, Utc};
use sqlx::{
    PgPool,
    postgres::types::{PgPoint, PgPolygon},
};
use uuid::Uuid;

#[derive(sqlx::FromRow)]
struct ApplicationRecord {
    id: Uuid,
    applicant_id: Uuid,
    starts_at: DateTime<Utc>,
    ends_at: DateTime<Utc>,
    kind: LimitedAirspaceType,
    lower_ft: i32,
    upper_ft: i32,
    label: String,
    remarks: Option<String>,
    center: Option<PgPoint>,
    radius_nm: Option<f64>,
    polygon: Option<PgPolygon>,
    approved: Option<bool>,
}

fn geo_point(point: PgPoint) -> Result<GeoPoint, sqlx::Error> {
    GeoPoint::new(point.y, point.x).map_err(|e| sqlx::Error::Decode(Box::new(e)))
}

fn pg_point(point: GeoPoint) -> PgPoint {
    PgPoint {
        x: *point.longitude,
        y: *point.latitude,
    }
}

impl TryFrom<ApplicationRecord> for Application {
    type Error = sqlx::Error;

    fn try_from(row: ApplicationRecord) -> Result<Self, Self::Error> {
        let boundary = match (row.center, row.radius_nm, row.polygon) {
            (Some(center), Some(radius_nm), None) => LimitedAirspaceBoundary::Circle {
                center: geo_point(center)?,
                radius_nm,
            },
            (None, None, Some(polygon)) => LimitedAirspaceBoundary::Polygon {
                points: polygon
                    .points
                    .into_iter()
                    .map(geo_point)
                    .collect::<Result<_, _>>()?,
            },
            _ => {
                return Err(sqlx::Error::Decode(
                    "invalid limited airspace boundary".into(),
                ));
            }
        };
        Ok(Self {
            id: row.id,
            applicant_id: row.applicant_id,
            approved: row.approved,
            request: LimitedAirspaceRequest {
                start: row.starts_at,
                end: row.ends_at,
                kind: row.kind,
                lower_ft: row.lower_ft,
                upper_ft: row.upper_ft,
                label: row.label,
                remarks: row.remarks,
                boundary,
            },
        })
    }
}

pub(super) async fn list(
    db: &PgPool,
    applicant: Option<Uuid>,
) -> Result<Vec<Application>, sqlx::Error> {
    sqlx::query_as::<_, ApplicationRecord>(
        "SELECT id, applicant_id, starts_at, ends_at, kind, lower_ft, upper_ft, label,
                remarks, center, radius_nm, polygon, approved
         FROM limited_airspace_application
         WHERE $1::uuid IS NULL OR applicant_id = $1
         ORDER BY submitted_at DESC",
    )
    .bind(applicant)
    .fetch_all(db)
    .await?
    .into_iter()
    .map(Application::try_from)
    .collect()
}

pub(super) async fn insert(
    db: &PgPool,
    applicant: Uuid,
    request: LimitedAirspaceRequest,
) -> Result<(), sqlx::Error> {
    let (center, radius, polygon) = match request.boundary {
        LimitedAirspaceBoundary::Circle { center, radius_nm } => {
            (Some(pg_point(center)), Some(radius_nm), None)
        }
        LimitedAirspaceBoundary::Polygon { points } => (
            None,
            None,
            Some(PgPolygon {
                points: points.into_iter().map(pg_point).collect(),
            }),
        ),
    };
    sqlx::query(
        "INSERT INTO limited_airspace_application
            (id, applicant_id, starts_at, ends_at, kind, lower_ft, upper_ft, label, remarks, center, radius_nm, polygon)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)",
    )
    .bind(Uuid::from(ulid::Ulid::generate()))
    .bind(applicant)
    .bind(request.start)
    .bind(request.end)
    .bind(request.kind)
    .bind(request.lower_ft)
    .bind(request.upper_ft)
    .bind(request.label)
    .bind(request.remarks)
    .bind(center)
    .bind(radius)
    .bind(polygon)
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
