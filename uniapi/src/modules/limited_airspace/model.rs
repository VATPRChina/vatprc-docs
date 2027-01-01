use crate::modules::navdata::model::GeoPoint;
use crate::utils::geo::valid_coordinates;
use chrono::{DateTime, Utc};
use geo::{Area, LineString, Polygon};
use serde::{Deserialize, Serialize};
use sqlx::postgres::types::{PgPoint, PgPolygon};
use ulid::Ulid;
use utoipa::ToSchema;
use uuid::Uuid;

#[derive(Serialize, Deserialize, ToSchema, sqlx::Type)]
#[sqlx(type_name = "text", rename_all = "kebab-case")]
#[serde(rename_all = "kebab-case")]
pub enum LimitedAirspaceType {
    Restricted,
    Danger,
    Prohibited,
}

#[derive(Serialize, Deserialize, ToSchema)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum LimitedAirspaceBoundary {
    Circle { center: GeoPoint, radius_nm: f64 },
    Polygon { points: Vec<GeoPoint> },
}

#[derive(Serialize, Deserialize, ToSchema)]
pub struct LimitedAirspaceRequest {
    pub start: DateTime<Utc>,
    pub end: DateTime<Utc>,
    pub kind: LimitedAirspaceType,
    pub lower_ft: i32,
    pub upper_ft: i32,
    pub label: String,
    pub remarks: Option<String>,
    pub boundary: LimitedAirspaceBoundary,
}

impl LimitedAirspaceRequest {
    pub fn validate(&self) -> Result<(), (&'static str, &'static str)> {
        if self.start >= self.end || self.end <= Utc::now() {
            return Err(("end", "must be after start and in the future"));
        }
        if self.lower_ft < 0 || self.upper_ft <= self.lower_ft {
            return Err(("altitude", "expected 0 <= lower < upper"));
        }
        if self.label.trim().is_empty() {
            return Err(("label", "required"));
        }
        let valid = match &self.boundary {
            LimitedAirspaceBoundary::Circle { center, radius_nm } => {
                valid_coordinates(*center.latitude, *center.longitude)
                    && *radius_nm > 0.0
                    && radius_nm.is_finite()
            }
            LimitedAirspaceBoundary::Polygon { points } => {
                let ring =
                    LineString::from_iter(points.iter().map(|p| (*p.longitude, *p.latitude)));
                points.len() >= 4
                    && ring.is_closed()
                    && points
                        .iter()
                        .all(|p| valid_coordinates(*p.latitude, *p.longitude))
                    && Polygon::new(ring, vec![]).unsigned_area() > 0.0
            }
        };
        if !valid {
            return Err((
                "boundary",
                "expected WGS-84 coordinates and a positive radius or a closed polygon with nonzero area",
            ));
        }
        Ok(())
    }
}

#[derive(sqlx::FromRow)]
pub struct Application {
    pub id: Uuid,
    pub applicant_id: Uuid,
    pub starts_at: DateTime<Utc>,
    pub ends_at: DateTime<Utc>,
    pub kind: LimitedAirspaceType,
    pub lower_ft: i32,
    pub upper_ft: i32,
    pub label: String,
    pub remarks: Option<String>,
    pub center: Option<PgPoint>,
    pub radius_nm: Option<f64>,
    pub polygon: Option<PgPolygon>,
    pub approved: Option<bool>,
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

impl Application {
    pub fn new(applicant_id: Uuid, request: LimitedAirspaceRequest) -> Self {
        let (center, radius_nm, polygon) = match request.boundary {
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
        Self {
            id: Ulid::generate().into(),
            applicant_id,
            starts_at: request.start,
            ends_at: request.end,
            kind: request.kind,
            lower_ft: request.lower_ft,
            upper_ft: request.upper_ft,
            label: request.label,
            remarks: request.remarks,
            center,
            radius_nm,
            polygon,
            approved: None,
        }
    }

    pub fn into_request(self) -> Result<LimitedAirspaceRequest, sqlx::Error> {
        let boundary = match (self.center, self.radius_nm, self.polygon) {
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
        Ok(LimitedAirspaceRequest {
            start: self.starts_at,
            end: self.ends_at,
            kind: self.kind,
            lower_ft: self.lower_ft,
            upper_ft: self.upper_ft,
            label: self.label,
            remarks: self.remarks,
            boundary,
        })
    }
}
