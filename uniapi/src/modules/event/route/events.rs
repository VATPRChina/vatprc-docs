use axum::extract::{Path, Query, State};
use axum::routing::{get, post, put};
use axum::{Json, Router};
use serenity::all::ChannelId;
use ulid::Ulid;

use crate::error::{ApiError, ProblemDetails};
use crate::modules::event::dto::{
    EventDiscordChannelDto, EventDto, EventSaveRequest, ListPastQuery, PublishEventDiscordRequest,
};
use crate::modules::user::middleware::CurrentUser;
use crate::modules::user::model::UserRole;
use crate::services::Services;

#[derive(utoipa::OpenApi)]
#[openapi(paths(
    list_events,
    list_past_events,
    create_event,
    get_event,
    update_event,
    list_discord_channels,
    publish_to_discord
))]
pub(crate) struct ApiDoc;

pub fn build_event_routes() -> Router<Services> {
    Router::new()
        .route("/", get(list_events))
        .route("/past", get(list_past_events))
        .route("/discord/channels", get(list_discord_channels))
        .route("/{eid}/discord", post(publish_to_discord))
        .route("/{eid}", get(get_event))
        .route("/", post(create_event))
        .route("/{eid}", put(update_event))
}

#[utoipa::path(get, path = "api/events", tag = "Events", responses((status = 200, description = "Successful response", body = Vec<EventDto>)))]
async fn list_events(State(services): State<Services>) -> Result<Json<Vec<EventDto>>, ApiError> {
    Ok(Json(
        services
            .event()
            .list_current()
            .await?
            .into_iter()
            .map(EventDto::from)
            .collect(),
    ))
}

#[utoipa::path(
    get,
    path = "api/events/past",
    tag = "Events",
    params(
        ("since" = Option<DateTime<Utc>>, Query, description = "Earliest event start time to include"),
        ("until" = Option<DateTime<Utc>>, Query, description = "Latest event start time to include")
    ),
    responses((status = 200, description = "Successful response", body = Vec<EventDto>))
)]
async fn list_past_events(
    State(services): State<Services>,
    Query(query): Query<ListPastQuery>,
) -> Result<Json<Vec<EventDto>>, ApiError> {
    Ok(Json(
        services
            .event()
            .list_past(query.since, query.until)
            .await?
            .into_iter()
            .map(EventDto::from)
            .collect(),
    ))
}

#[utoipa::path(get, path = "api/events/{id}", tag = "Events", params(("id" = String, Path, description = "Event ULID")), responses((status = 200, description = "Successful response", body = EventDto)))]
async fn get_event(
    State(services): State<Services>,
    Path(eid): Path<String>,
) -> Result<Json<EventDto>, ApiError> {
    let id = eid.parse::<Ulid>()?.into();
    let event = services.event().find(id).await?;

    Ok(Json(EventDto::from(event)))
}

#[utoipa::path(post, path = "api/events", tag = "Events", security(("oauth2" = [])), request_body = EventSaveRequest, responses((status = 200, description = "Successful response", body = EventDto)))]
async fn create_event(
    State(services): State<Services>,
    current_user: CurrentUser,
    Json(request): Json<EventSaveRequest>,
) -> Result<Json<EventDto>, ApiError> {
    current_user.require_role(UserRole::EventCoordinator)?;
    let operated_by = current_user.user_id.ok_or(ApiError::Unauthorized)?;
    let event = services
        .event()
        .create(request.try_into()?, operated_by)
        .await?;

    Ok(Json(EventDto::from(event)))
}

#[utoipa::path(put, path = "api/events/{id}", tag = "Events", security(("oauth2" = [])), params(("id" = String, Path, description = "Event ULID")), request_body = EventSaveRequest, responses((status = 200, description = "Successful response", body = EventDto)))]
async fn update_event(
    State(services): State<Services>,
    current_user: CurrentUser,
    Path(eid): Path<String>,
    Json(request): Json<EventSaveRequest>,
) -> Result<Json<EventDto>, ApiError> {
    current_user.require_role(UserRole::EventCoordinator)?;
    let operated_by = current_user.user_id.ok_or(ApiError::Unauthorized)?;
    let id = eid.parse::<Ulid>()?.into();
    let (event, discord_sync_failed) = services
        .event()
        .update(id, request.try_into()?, operated_by)
        .await?;

    let mut response = EventDto::from(event);
    response.discord_sync_failed = discord_sync_failed.then_some(true);
    Ok(Json(response))
}

#[utoipa::path(
    get,
    path = "api/events/discord/channels",
    tag = "Events",
    security(("oauth2" = [])),
    responses(
        (status = 200, description = "Available Discord channels", body = Vec<EventDiscordChannelDto>),
        (status = 403, body = ProblemDetails),
        (status = 503, body = ProblemDetails),
    )
)]
async fn list_discord_channels(
    State(services): State<Services>,
    current_user: CurrentUser,
) -> Result<Json<Vec<EventDiscordChannelDto>>, ApiError> {
    current_user.require_role(UserRole::EventCoordinator)?;
    Ok(Json(
        services
            .event()
            .discord_channels()
            .await?
            .into_iter()
            .map(|channel| EventDiscordChannelDto {
                id: channel.id.to_string(),
                name: channel.name,
            })
            .collect(),
    ))
}

#[utoipa::path(
    post,
    path = "api/events/{id}/discord",
    tag = "Events",
    security(("oauth2" = [])),
    params(("id" = String, Path, description = "Event ULID")),
    request_body = PublishEventDiscordRequest,
    responses(
        (status = 200, description = "Event with the published Discord link", body = EventDto),
        (status = 400, body = ProblemDetails),
        (status = 403, body = ProblemDetails),
        (status = 404, body = ProblemDetails),
        (status = 409, body = ProblemDetails),
        (status = 503, body = ProblemDetails),
    )
)]
async fn publish_to_discord(
    State(services): State<Services>,
    current_user: CurrentUser,
    Path(eid): Path<String>,
    Json(request): Json<PublishEventDiscordRequest>,
) -> Result<Json<EventDto>, ApiError> {
    current_user.require_role(UserRole::EventCoordinator)?;
    let operated_by = current_user.user_id.ok_or(ApiError::Unauthorized)?;
    let id = eid.parse::<Ulid>()?.into();
    let channel_id = request
        .channel_id
        .parse::<ChannelId>()
        .map_err(|_| ApiError::bad_request("channel_id", "invalid Discord channel ID"))?;
    let event = services
        .event()
        .publish_to_discord(id, channel_id, operated_by)
        .await?;
    Ok(Json(EventDto::from(event)))
}
