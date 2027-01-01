use super::model::LimitedAirspaceRequest;
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

#[derive(Serialize, ToSchema)]
pub struct LimitedAirspaceApplicantDto {
    pub id: String,
    pub cid: String,
}

#[derive(Serialize, ToSchema)]
pub struct LimitedAirspaceApplicationDto {
    pub id: String,
    pub applicant: LimitedAirspaceApplicantDto,
    pub request: LimitedAirspaceRequest,
    pub approved: Option<bool>,
}

#[derive(Deserialize, ToSchema)]
pub struct LimitedAirspaceReviewRequest {
    pub approved: bool,
}
