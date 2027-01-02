use super::{dto::PreferredRouteQuery, service::LookupError};
use axum::extract::{Path, Query, State};
use axum::response::Response;
use axum::routing::get;
use axum::{Json, Router};

use crate::error::ApiError;
use crate::modules::navdata::dto::{PreferredRouteDto, PreferredRouteSaveRequest};
use crate::modules::user::middleware::CurrentUser;
use crate::modules::user::model::UserRole;
use crate::services::Services;

#[derive(utoipa::OpenApi)]
#[openapi(paths(
    list_preferred_routes,
    create_preferred_route,
    get_preferred_route,
    update_preferred_route
))]
pub(crate) struct ApiDoc;

pub fn build_preferred_route_routes() -> Router<Services> {
    Router::new()
        .route("/", get(list_preferred_routes).post(create_preferred_route))
        .route(
            "/{id}",
            get(get_preferred_route).put(update_preferred_route),
        )
}

#[utoipa::path(get, path = "api/navdata/preferred-routes", tag = "Navdata", security(("oauth2" = [])), params(PreferredRouteQuery),
    responses((status = 200, body = Vec<PreferredRouteDto>), (status = 429, body = crate::error::ProblemDetails)))]
async fn list_preferred_routes(
    State(services): State<Services>,
    current_user: CurrentUser,
    Query(query): Query<PreferredRouteQuery>,
) -> Result<Json<Vec<PreferredRouteDto>>, ApiError> {
    let user_id = current_user.user_id.ok_or(ApiError::Unauthorized)?;
    let departure = airport_code("departure", &query.departure)?;
    let arrival = airport_code("arrival", &query.arrival)?;
    let routes = services
        .preferred_routes()
        .search(
            user_id,
            current_user.has_role(UserRole::Volunteer),
            &departure,
            &arrival,
        )
        .await
        .map_err(|error| match error {
            LookupError::Limit => ApiError::PreferredRouteLimit,
            LookupError::Database(source) => ApiError::Database { source },
            LookupError::Routes(source) => {
                tracing::error!(%source, "preferred route lookup failed");
                ApiError::Internal
            }
        })?;
    Ok(Json(
        routes.into_iter().map(PreferredRouteDto::from).collect(),
    ))
}

fn airport_code(field: &str, value: &str) -> Result<String, ApiError> {
    let code = value.trim();
    if code.len() != 4 || !code.bytes().all(|b| b.is_ascii_alphabetic()) {
        return Err(ApiError::bad_request(
            field,
            "expected a four-letter ICAO code",
        ));
    }
    Ok(code.to_ascii_uppercase())
}

#[utoipa::path(get, path = "api/navdata/preferred-routes/{id}", tag = "Navdata", security(("oauth2" = [])), params(("id" = String, Path, description = "Preferred route ULID")), responses((status = 200, description = "Successful response", body = PreferredRouteDto)))]
async fn get_preferred_route(
    current_user: CurrentUser,
    Path(_id): Path<String>,
) -> Result<Response, ApiError> {
    current_user.require_role(UserRole::Volunteer)?;
    todo!()
}

#[utoipa::path(post, path = "api/navdata/preferred-routes", tag = "Navdata", security(("oauth2" = [])), request_body = PreferredRouteSaveRequest, responses((status = 200, description = "Successful response", body = PreferredRouteDto)))]
async fn create_preferred_route(
    current_user: CurrentUser,
    Json(_request): Json<PreferredRouteSaveRequest>,
) -> Result<Response, ApiError> {
    current_user.require_role(UserRole::EventCoordinator)?;
    todo!()
}

#[utoipa::path(put, path = "api/navdata/preferred-routes/{id}", tag = "Navdata", security(("oauth2" = [])), params(("id" = String, Path, description = "Preferred route ULID")), request_body = PreferredRouteSaveRequest, responses((status = 200, description = "Successful response", body = PreferredRouteDto)))]
async fn update_preferred_route(
    current_user: CurrentUser,
    Path(_id): Path<String>,
    Json(_request): Json<PreferredRouteSaveRequest>,
) -> Result<Response, ApiError> {
    current_user.require_role(UserRole::EventCoordinator)?;
    todo!()
}
