use super::model::{Application, LimitedAirspaceRequest};
use crate::modules::user::{dto::UserDto, model::UserSummary};
use serde::{Deserialize, Serialize};
use ulid::Ulid;
use utoipa::ToSchema;

#[derive(Serialize, ToSchema)]
pub struct LimitedAirspaceApplicationDto {
    pub id: String,
    pub applicant: UserDto,
    pub request: LimitedAirspaceRequest,
    pub approved: Option<bool>,
}

impl LimitedAirspaceApplicationDto {
    pub fn from_entity(
        application: Application,
        applicant: UserSummary,
    ) -> Result<Self, sqlx::Error> {
        Ok(Self {
            id: Ulid::from(application.id).to_string(),
            applicant: UserDto::from_user_summary(applicant, false),
            approved: application.approved,
            request: application.into_request()?,
        })
    }
}

#[derive(Deserialize, ToSchema)]
pub struct LimitedAirspaceReviewRequest {
    pub approved: bool,
}
