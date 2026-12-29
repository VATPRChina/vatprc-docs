use chrono::{DateTime, Utc};
use geo::{Area, LineString, Polygon};
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

#[derive(Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "kebab-case")]
pub enum LimitedAirspaceType {
    Restricted,
    Danger,
    Prohibited,
}

#[derive(Serialize, Deserialize, ToSchema)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum LimitedAirspaceBoundary {
    Circle {
        center: LimitedAirspacePoint,
        radius_nm: f64,
    },
    Polygon {
        points: Vec<LimitedAirspacePoint>,
    },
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

#[derive(Serialize, Deserialize, ToSchema, PartialEq)]
pub struct LimitedAirspacePoint {
    pub lat: f64,
    pub lon: f64,
}

impl LimitedAirspacePoint {
    fn valid(&self) -> bool {
        (-90.0..=90.0).contains(&self.lat) && (-180.0..=180.0).contains(&self.lon)
    }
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
                center.valid() && *radius_nm > 0.0 && radius_nm.is_finite()
            }
            LimitedAirspaceBoundary::Polygon { points } => {
                points.len() >= 4
                    && points.first() == points.last()
                    && points.iter().all(LimitedAirspacePoint::valid)
                    && Polygon::new(
                        LineString::from_iter(points.iter().map(|p| (p.lon, p.lat))),
                        vec![],
                    )
                    .unsigned_area()
                        > 0.0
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
