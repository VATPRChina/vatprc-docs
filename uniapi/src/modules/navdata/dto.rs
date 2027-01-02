use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

#[derive(Deserialize, utoipa::ToSchema)]
pub struct PreferredRouteSaveRequest {
    pub departure: String,
    pub arrival: String,
    pub raw_route: String,
    pub cruising_level_restriction: LevelRestrictionType,
    #[serde(default)]
    pub allowed_altitudes: Vec<i32>,
    pub minimal_altitude: i32,
    pub remarks: String,
    pub valid_from: Option<DateTime<Utc>>,
    pub valid_until: Option<DateTime<Utc>>,
}

#[derive(Deserialize, Serialize, utoipa::ToSchema)]
#[serde(rename_all = "kebab-case")]
pub enum LevelRestrictionType {
    StandardEven,
    StandardOdd,
    Standard,
    FlightLevelEven,
    FlightLevelOdd,
    FlightLevel,
}

#[derive(Deserialize, utoipa::IntoParams)]
#[into_params(parameter_in = Query)]
pub struct PreferredRouteQuery {
    pub departure: String,
    pub arrival: String,
}

#[derive(Serialize, utoipa::ToSchema)]
pub struct PreferredRouteDto {
    pub id: String,
    pub departure: String,
    pub arrival: String,
    pub raw_route: String,
    pub cruising_level_restriction: LevelRestrictionType,
    pub allowed_altitudes: Vec<i32>,
    pub minimal_altitude: i32,
    pub remarks: String,
    pub valid_from: Option<DateTime<Utc>>,
    pub valid_until: Option<DateTime<Utc>>,
}

impl From<super::model::PreferredRoute> for PreferredRouteDto {
    fn from(route: super::model::PreferredRoute) -> Self {
        use super::model::CruiseAltitudeType;
        Self {
            id: route.name,
            departure: route.departure,
            arrival: route.arrival,
            raw_route: route.raw_route,
            cruising_level_restriction: match route.cruising_level_restriction {
                CruiseAltitudeType::StandardEven => LevelRestrictionType::StandardEven,
                CruiseAltitudeType::StandardOdd => LevelRestrictionType::StandardOdd,
                CruiseAltitudeType::Standard => LevelRestrictionType::Standard,
                CruiseAltitudeType::FlightLevelEven => LevelRestrictionType::FlightLevelEven,
                CruiseAltitudeType::FlightLevelOdd => LevelRestrictionType::FlightLevelOdd,
            },
            allowed_altitudes: route.allowed_altitudes,
            minimal_altitude: route.minimal_altitude,
            remarks: route.remarks,
            valid_from: route.valid_from,
            valid_until: route.valid_until,
        }
    }
}
