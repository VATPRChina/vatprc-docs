use super::model::LimitedAirspaceRequest;
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

#[derive(Serialize, ToSchema)]
pub struct LimitedAirspaceApplicationDto {
    pub id: String,
    pub applicant_cid: String,
    pub request: LimitedAirspaceRequest,
    pub approved: Option<bool>,
}

#[derive(Deserialize, ToSchema)]
pub struct LimitedAirspaceReviewRequest {
    pub approved: bool,
}
