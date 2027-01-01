use super::{
    dto::{
        LimitedAirspaceApplicantDto, LimitedAirspaceApplicationDto, LimitedAirspaceReviewRequest,
    },
    model::LimitedAirspaceRequest,
};
use crate::{
    error::ApiError,
    modules::user::{middleware::CurrentUser, model::UserRole},
    services::Services,
};
use axum::{
    Json, Router,
    extract::{Path, State},
    http::StatusCode,
    routing::{get, put},
};
use ulid::Ulid;

#[derive(utoipa::OpenApi)]
#[openapi(paths(
    list_limited_airspace,
    submit_limited_airspace,
    review_limited_airspace
))]
pub(crate) struct ApiDoc;

pub fn build_limited_airspace_routes() -> Router<Services> {
    Router::new()
        .route(
            "/",
            get(list_limited_airspace).post(submit_limited_airspace),
        )
        .route("/{id}/review", put(review_limited_airspace))
}

#[utoipa::path(get,path="api/airspace/areas/limited/applications",tag="Limited Airspace",security(("oauth2"=[])),responses((status=200,body=Vec<LimitedAirspaceApplicationDto>)))]
async fn list_limited_airspace(
    State(services): State<Services>,
    user: CurrentUser,
) -> Result<Json<Vec<LimitedAirspaceApplicationDto>>, ApiError> {
    user.require_any_role(&[UserRole::AirspaceApplicant, UserRole::OperationDirector])?;
    let id = user.user_id.ok_or(ApiError::Unauthorized)?;
    let applicant = (!user.has_role(UserRole::OperationDirector)).then_some(id);
    let applications = services.limited_airspace().list(applicant).await?;
    let users = services
        .user()
        .get_users_bulk(applications.iter().map(|a| a.applicant_id))
        .await?;
    applications
        .into_iter()
        .map(|a| {
            Ok(LimitedAirspaceApplicationDto {
                id: Ulid::from(a.id).to_string(),
                applicant: LimitedAirspaceApplicantDto {
                    id: Ulid::from(a.applicant_id).to_string(),
                    cid: users
                        .get(&a.applicant_id)
                        .ok_or(ApiError::Internal)?
                        .cid
                        .clone(),
                },
                request: a.request,
                approved: a.approved,
            })
        })
        .collect::<Result<Vec<_>, _>>()
        .map(Json)
}

#[utoipa::path(post,path="api/airspace/areas/limited/applications",tag="Limited Airspace",security(("oauth2"=[])),request_body=LimitedAirspaceRequest,responses((status=204)))]
async fn submit_limited_airspace(
    State(services): State<Services>,
    user: CurrentUser,
    Json(request): Json<LimitedAirspaceRequest>,
) -> Result<StatusCode, ApiError> {
    user.require_role(UserRole::AirspaceApplicant)?;
    request
        .validate()
        .map_err(|(field, reason)| ApiError::BadRequest {
            field: field.into(),
            reason: reason.into(),
        })?;
    services
        .limited_airspace()
        .submit(user.user_id.ok_or(ApiError::Unauthorized)?, request)
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

#[utoipa::path(put,path="api/airspace/areas/limited/applications/{id}/review",tag="Limited Airspace",security(("oauth2"=[])),params(("id"=String,Path)),request_body=LimitedAirspaceReviewRequest,responses((status=204),(status=404,description="Application not found"),(status=409,description="Application already reviewed")))]
async fn review_limited_airspace(
    State(services): State<Services>,
    user: CurrentUser,
    Path(id): Path<String>,
    Json(request): Json<LimitedAirspaceReviewRequest>,
) -> Result<StatusCode, ApiError> {
    user.require_role(UserRole::OperationDirector)?;
    let application_id = id.parse::<Ulid>()?;
    match services
        .limited_airspace()
        .review(
            application_id.into(),
            user.user_id.ok_or(ApiError::Unauthorized)?,
            request.approved,
        )
        .await?
    {
        Some(true) => Ok(StatusCode::NO_CONTENT),
        Some(false) => Err(ApiError::LimitedAirspaceAlreadyReviewed),
        None => Err(ApiError::not_found("limited airspace application", id)),
    }
}
