use axum::extract::{Path, State};
use axum::http::{HeaderMap, StatusCode, header};
use axum::response::IntoResponse;
use axum::routing::get;
use axum::{Json, Router};

use crate::error::ApiError;
use crate::modules::user::middleware::CurrentUser;
use crate::modules::user::model::UserRole;
use crate::services::Services;

use super::dto::{
    SectorDownloadUrl, SectorReleaseDto, SectorReleaseList, SectorReleaseSaveRequest,
    validate_client, validate_version,
};
use super::model::identifier_stem;
use super::service::SectorReleaseError;

pub(crate) const TEST_KEYS_HEADER: &str = "x-vatprc-test-keys";

#[derive(utoipa::OpenApi)]
#[openapi(paths(
    list_sector_releases,
    get_sector_download_url,
    create_sector_release,
    update_sector_release,
    delete_sector_release
))]
pub(crate) struct ApiDoc;

pub fn build_sector_release_routes() -> Router<Services> {
    Router::new()
        .route(
            "/{client}",
            get(list_sector_releases).post(create_sector_release),
        )
        .route(
            "/{client}/{version}",
            axum::routing::put(update_sector_release).delete(delete_sector_release),
        )
        .route("/{client}/{version}/download", get(get_sector_download_url))
}

#[utoipa::path(get, path = "api/sectors/releases/{client}", tag = "Sectors", security(("oauth2" = [])),
    params(("client" = String, Path), ("X-VATPRC-Test-Keys" = Option<String>, Header, description = "Comma-separated beta keys")),
    responses((status = 200, description = "Releases visible to the caller", body = SectorReleaseList),
              (status = 401, description = "Sign-in required"), (status = 403, description = "Sector permission required")))]
async fn list_sector_releases(
    State(services): State<Services>,
    current_user: CurrentUser,
    Path(client): Path<String>,
    headers: HeaderMap,
) -> Result<impl IntoResponse, ApiError> {
    require_sector_permission(&services, current_user).await?;
    validate_client(&client)?;
    let (releases, invalid_test_keys) = services
        .sector_release()
        .list(&client, &test_keys(&headers)?)
        .await?;
    Ok((
        [(header::CACHE_CONTROL, "no-store")],
        Json(SectorReleaseList {
            releases: releases.into_iter().map(SectorReleaseDto::from).collect(),
            invalid_test_keys,
        }),
    ))
}

#[utoipa::path(get, path = "api/sectors/releases/{client}/{version}/download", tag = "Sectors", security(("oauth2" = [])),
    params(("client" = String, Path), ("version" = String, Path, description = "Release version or legacy ZIP filename or stem"), ("X-VATPRC-Test-Keys" = Option<String>, Header, description = "Comma-separated beta keys")),
    responses((status = 200, description = "R2 download URL valid for five minutes", body = SectorDownloadUrl),
              (status = 401, description = "Sign-in required"), (status = 403, description = "Sector permission required"),
              (status = 404, description = "Release is unavailable to the caller"), (status = 503, description = "Download signing unavailable")))]
async fn get_sector_download_url(
    State(services): State<Services>,
    current_user: CurrentUser,
    Path((client, version)): Path<(String, String)>,
    headers: HeaderMap,
) -> Result<impl IntoResponse, ApiError> {
    require_sector_permission(&services, current_user).await?;
    validate_client(&client)?;
    let identifier = identifier_stem(&version).ok_or_else(|| {
        ApiError::bad_request("version", "expected a release version or ZIP filename")
    })?;
    let url = services
        .sector_release()
        .download(&client, &version, identifier, &test_keys(&headers)?)
        .await
        .map_err(|error| release_error(error, &client, &version))?;
    Ok((
        [(header::CACHE_CONTROL, "no-store")],
        Json(SectorDownloadUrl { url: url.into() }),
    ))
}

#[utoipa::path(post, path = "api/sectors/releases/{client}", tag = "Sectors", security(("oauth2" = [])),
    params(("client" = String, Path)), request_body = SectorReleaseSaveRequest,
    responses((status = 200, description = "Release registered by a software engineer", body = SectorReleaseDto),
              (status = 400, description = "Invalid release metadata or empty ZIP"),
              (status = 403, description = "Software engineer role required"),
              (status = 404, description = "ZIP not found in R2"),
              (status = 409, description = "Release version or ZIP identifier already registered"),
              (status = 503, description = "R2 is unavailable")))]
async fn create_sector_release(
    State(services): State<Services>,
    current_user: CurrentUser,
    Path(client): Path<String>,
    Json(request): Json<SectorReleaseSaveRequest>,
) -> Result<Json<SectorReleaseDto>, ApiError> {
    current_user.require_role(UserRole::SoftwareEngineer)?;
    let config = request.into_config(client.clone())?;
    let version = config.version.clone();
    let release = services
        .sector_release()
        .create(config)
        .await
        .map_err(|error| release_error(error, &client, &version))?;
    Ok(Json(release.into()))
}

#[utoipa::path(put, path = "api/sectors/releases/{client}/{version}", tag = "Sectors", security(("oauth2" = [])),
    params(("client" = String, Path), ("version" = String, Path)), request_body = SectorReleaseSaveRequest,
    responses((status = 200, description = "Release metadata replaced by a software engineer", body = SectorReleaseDto),
              (status = 400, description = "Invalid release metadata or empty ZIP"),
              (status = 403, description = "Software engineer role required"), (status = 404, description = "Release or ZIP not found"),
              (status = 409, description = "ZIP identifier already registered"), (status = 503, description = "R2 is unavailable")))]
async fn update_sector_release(
    State(services): State<Services>,
    current_user: CurrentUser,
    Path((client, version)): Path<(String, String)>,
    Json(request): Json<SectorReleaseSaveRequest>,
) -> Result<Json<SectorReleaseDto>, ApiError> {
    current_user.require_role(UserRole::SoftwareEngineer)?;
    if request.version != version {
        return Err(ApiError::bad_request(
            "version",
            "must match the version in the request path",
        ));
    }
    let release = services
        .sector_release()
        .update(request.into_config(client.clone())?)
        .await
        .map_err(|error| release_error(error, &client, &version))?;
    Ok(Json(release.into()))
}

#[utoipa::path(delete, path = "api/sectors/releases/{client}/{version}", tag = "Sectors", security(("oauth2" = [])),
    params(("client" = String, Path), ("version" = String, Path)),
    responses((status = 204, description = "Release metadata removed; the R2 object is retained"),
              (status = 403, description = "Software engineer role required"), (status = 404, description = "Release not found")))]
async fn delete_sector_release(
    State(services): State<Services>,
    current_user: CurrentUser,
    Path((client, version)): Path<(String, String)>,
) -> Result<StatusCode, ApiError> {
    current_user.require_role(UserRole::SoftwareEngineer)?;
    validate_client(&client)?;
    validate_version(&version)?;
    services
        .sector_release()
        .delete(&client, &version)
        .await
        .map_err(|error| release_error(error, &client, &version))?;
    Ok(StatusCode::NO_CONTENT)
}

async fn require_sector_permission(services: &Services, user: CurrentUser) -> Result<(), ApiError> {
    let user_id = user.user_id.ok_or(ApiError::Unauthorized)?;
    if !services.controller().has_sector_permission(user_id).await? {
        return Err(ApiError::InsufficientAtcPermission);
    }
    Ok(())
}

fn test_keys(headers: &HeaderMap) -> Result<Vec<&str>, ApiError> {
    let mut keys = Vec::new();
    for value in headers.get_all(TEST_KEYS_HEADER) {
        let value = value
            .to_str()
            .map_err(|_| ApiError::bad_request(TEST_KEYS_HEADER, "expected ASCII beta keys"))?;
        keys.extend(
            value
                .split(',')
                .map(str::trim)
                .filter(|key| !key.is_empty()),
        );
    }
    Ok(keys)
}

fn release_error(error: SectorReleaseError, client: &str, version: &str) -> ApiError {
    match error {
        SectorReleaseError::NotFound => {
            ApiError::not_found("sector release", format!("{client}/{version}"))
        }
        SectorReleaseError::ArchiveNotFound(key) => ApiError::not_found("sector archive", key),
        SectorReleaseError::ArchiveEmpty => ApiError::bad_request("identifier", "ZIP is empty"),
        SectorReleaseError::Conflict => ApiError::SectorReleaseConflict,
        SectorReleaseError::StorageUnavailable => ApiError::SectorStorageUnavailable,
        SectorReleaseError::Database(error) => error.into(),
    }
}
