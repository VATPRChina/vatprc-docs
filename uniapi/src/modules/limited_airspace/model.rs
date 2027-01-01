use crate::modules::navdata::model::GeoPoint;
use chrono::{DateTime, Utc};
use geo::{Area, LineString, Polygon};
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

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

fn valid_point(point: &GeoPoint) -> bool {
    (-90.0..=90.0).contains(&*point.latitude) && (-180.0..=180.0).contains(&*point.longitude)
}

pub struct Application {
    pub id: uuid::Uuid,
    pub applicant_id: uuid::Uuid,
    pub request: LimitedAirspaceRequest,
    pub approved: Option<bool>,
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
                valid_point(center) && *radius_nm > 0.0 && radius_nm.is_finite()
            }
            LimitedAirspaceBoundary::Polygon { points } => {
                let ring =
                    LineString::from_iter(points.iter().map(|p| (*p.longitude, *p.latitude)));
                points.len() >= 4
                    && ring.is_closed()
                    && points.iter().all(valid_point)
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
