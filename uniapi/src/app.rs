use axum::extract::{OriginalUri, State};
use axum::http::{HeaderName, HeaderValue, StatusCode, header};
use axum::response::IntoResponse;
use axum::routing::get;
use axum::{Json, Router, middleware};
use opentelemetry_instrumentation_tower::http::extractors::{
    AxumMatchedPathExtractor, NoOpExtractor,
};
use serde::Serialize;
use tower_http::catch_panic::CatchPanicLayer;
use tower_http::cors::{AllowOrigin, Any, CorsLayer};
use tracing::instrument;
use utoipa_axum::router::OpenApiRouter;
use utoipa_scalar::{Scalar, Servable};

use crate::error::ApiError;
use crate::modules::atc_application::route::build_atc_application_routes;
use crate::modules::atc_booking::route::build_atc_booking_routes;
use crate::modules::atc_position::route::build_atc_position_routes;
use crate::modules::audit_log::route::build_audit_log_routes;
use crate::modules::controller::route::controllers::build_atc_routes;
use crate::modules::controller::route::sectors::build_sector_routes;
use crate::modules::controller::route::user_atc_permissions::build_user_atc_permission_routes;
use crate::modules::event::route::airspaces::build_event_airspace_routes;
use crate::modules::event::route::atc_positions::build_event_atc_position_routes;
use crate::modules::event::route::events::build_event_routes;
use crate::modules::event::route::slot_bookings::build_event_slot_booking_routes;
use crate::modules::event::route::slots::build_event_slot_routes;
use crate::modules::flight::route::compat::build_compat_routes;
use crate::modules::flight::route::flights::build_flight_routes;
use crate::modules::limited_airspace::route::build_limited_airspace_routes;
use crate::modules::navdata::route::build_preferred_route_routes;
use crate::modules::sector_release::route::{TEST_KEYS_HEADER, build_sector_release_routes};
use crate::modules::sheet::route::build_sheet_routes;
use crate::modules::storage::route::build_storage_routes;
use crate::modules::training::route::applications::build_training_application_routes;
use crate::modules::training::route::trainings::build_training_routes;
use crate::modules::user::middleware as auth;
use crate::modules::user::route::auth::build_auth_routes;
use crate::modules::user::route::session::build_session_routes;
use crate::modules::user::route::users::build_user_routes;
use crate::openapi::{openapi, openapi_json};
use crate::services::Services;

#[derive(Serialize, utoipa::ToSchema)]
struct HealthResponse {
    status: &'static str,
    database: &'static str,
}

#[derive(utoipa::OpenApi)]
#[openapi(paths(health))]
pub struct ApiDoc;

pub fn router(services: Services) -> Router {
    let auth_services = services.clone();
    let app = Router::new()
        .route("/", get(root))
        .route("/style.css", get(stylesheet))
        .route("/health", get(health))
        .nest("/auth", build_auth_routes())
        .nest("/api", build_audit_log_routes())
        .nest("/api/atc/controllers", build_atc_routes())
        .nest(
            "/api/airspace/areas/limited/applications",
            build_limited_airspace_routes(),
        )
        .nest("/api/atc/applications", build_atc_application_routes())
        .nest("/api/atc/bookings", build_atc_booking_routes())
        .nest("/api/atc/positions", build_atc_position_routes())
        .nest("/api/compat", build_compat_routes())
        .nest(
            "/api/navdata/preferred-routes",
            build_preferred_route_routes(),
        )
        .nest("/api/flights", build_flight_routes())
        .nest("/api/events", build_event_routes())
        .nest("/api/events", build_event_airspace_routes())
        .nest("/api/events", build_event_atc_position_routes())
        .nest("/api/events", build_event_slot_booking_routes())
        .nest("/api/events", build_event_slot_routes())
        .nest("/api/session", build_session_routes())
        .nest("/api/sheets", build_sheet_routes())
        .nest("/api/storage", build_storage_routes())
        .nest(
            "/api/atc/trainings/applications",
            build_training_application_routes(),
        )
        .nest("/api/atc/trainings", build_training_routes())
        .nest("/api/users", build_user_routes())
        .nest("/api/users", build_user_atc_permission_routes())
        .nest("/api/sectors", build_sector_routes())
        .nest("/api/sectors/releases", build_sector_release_routes())
        .with_state(services);
    let (router, openapi) = OpenApiRouter::with_openapi(openapi())
        .merge(app.into())
        .split_for_parts();

    router
        .route("/openapi.json", get(openapi_json))
        .merge(Scalar::with_url("/docs", openapi))
        .fallback(endpoint_not_found)
        .layer(middleware::from_fn_with_state(
            auth_services,
            auth::authenticate,
        ))
        .layer(build_cors_layer())
        .layer(CatchPanicLayer::custom(
            |e: Box<dyn std::any::Any + Send + 'static>| {
                let message = e
                    .downcast_ref::<String>()
                    .map(String::as_str)
                    .or_else(|| e.downcast_ref::<&str>().copied());
                tracing::error!(
                    name: "http.server.request.exception",
                    { exception.type = "panic", exception.message = message },
                    "service panicked"
                );

                ApiError::Internal.into_response()
            },
        ))
        .layer(build_tracing_layer())
}

async fn endpoint_not_found(OriginalUri(uri): OriginalUri) -> ApiError {
    ApiError::not_found("endpoint", uri.path())
}

async fn stylesheet() -> impl IntoResponse {
    (
        [(header::CONTENT_TYPE, "text/css; charset=utf-8")],
        include_str!("../assets/web/style.css"),
    )
}

fn build_cors_layer() -> CorsLayer {
    let allow_origin = AllowOrigin::predicate(|origin, _| is_vatprc_origin(origin));

    CorsLayer::new()
        .allow_origin(allow_origin)
        .allow_methods(Any)
        .allow_headers([
            header::AUTHORIZATION,
            header::CONTENT_TYPE,
            HeaderName::from_static(auth::ROLE_ASSUME_HEADER),
            HeaderName::from_static(TEST_KEYS_HEADER),
        ])
}

fn is_vatprc_origin(origin: &HeaderValue) -> bool {
    let Ok(origin) = origin.to_str() else {
        return false;
    };
    let Ok(url) = url::Url::parse(origin) else {
        return false;
    };

    url.scheme() == "https"
        && url
            .host_str()
            .is_some_and(|host| host.ends_with(".vatprc.net"))
}

fn build_tracing_layer() -> opentelemetry_instrumentation_tower::http::server::Layer<
    AxumMatchedPathExtractor,
    NoOpExtractor,
    NoOpExtractor,
> {
    opentelemetry_instrumentation_tower::http::server::LayerBuilder::builder()
        .with_sensitive_query_parameters([
            "X-Amz-Signature",
            "X-Amz-Credential",
            "X-Amz-Security-Token",
            "AWSAccessKeyId",
            "Signature",
            "sig",
            "X-Goog-Signature",
            "code",
            "state",
            "user_code",
            "device_code",
            "access_token",
            "refresh_token",
            "client_secret",
            "code_verifier",
            "id_token",
            "redirect_uri",
        ])
        .build()
        .expect("valid HTTP telemetry configuration")
}

#[instrument]
async fn root() -> &'static str {
    "vatprc uniapi rust service"
}

#[utoipa::path(get, path = "health", tag = "Health", responses((status = 200, description = "Successful response", body = HealthResponse)))]
#[instrument(skip(services))]
async fn health(State(services): State<Services>) -> impl IntoResponse {
    tracing::info!("performing health check");
    let database_is_healthy = matches!(
        sqlx::query_scalar::<_, i32>("SELECT 1")
            .fetch_one(services.db())
            .await,
        Ok(1)
    );
    tracing::info!(
        "database health check result: {}",
        if database_is_healthy {
            "ok"
        } else {
            "unavailable"
        }
    );

    let status = if database_is_healthy {
        StatusCode::OK
    } else {
        StatusCode::SERVICE_UNAVAILABLE
    };

    (
        status,
        Json(HealthResponse {
            status: if database_is_healthy {
                "ok"
            } else {
                "unavailable"
            },
            database: if database_is_healthy {
                "ok"
            } else {
                "unavailable"
            },
        }),
    )
        .into_response()
}

#[tokio::test]
#[cfg(test)]
async fn exported_http_attributes() {
    use axum::{Router, body::Body, http::Request, http::StatusCode, routing::any};
    use opentelemetry::{KeyValue, global};
    use opentelemetry_sdk::{
        metrics::{
            InMemoryMetricExporter, SdkMeterProvider,
            data::{AggregatedMetrics, MetricData},
        },
        trace::{InMemorySpanExporter, SdkTracerProvider},
    };
    use tower::ServiceExt;

    let spans = InMemorySpanExporter::default();
    let traces = SdkTracerProvider::builder()
        .with_simple_exporter(spans.clone())
        .build();
    let metrics = InMemoryMetricExporter::default();
    let meters = SdkMeterProvider::builder()
        .with_periodic_exporter(metrics.clone())
        .build();
    global::set_tracer_provider(traces.clone());
    global::set_meter_provider(meters.clone());
    let router = Router::new()
        .route(
            "/auth/callback/{provider}",
            any(StatusCode::SERVICE_UNAVAILABLE),
        )
        .layer(build_tracing_layer());
    for method in ["CUSTOM-A", "CUSTOM-B", "GET"] {
        let request = Request::builder().method(method).uri(
            "/auth/callback/vatsim?code=secret&%73tate=secret&user_code=secret&sig=secret&lang=en",
        );
        // X-Forwarded-Proto is not supported upstream
        assert_eq!(
            router
                .clone()
                .oneshot(request.body(Body::empty()).unwrap())
                .await
                .unwrap()
                .status(),
            StatusCode::SERVICE_UNAVAILABLE
        );
    }
    let exported = spans.get_finished_spans().unwrap();
    assert_eq!(exported.len(), 3);
    for (span, method) in exported.iter().zip(["CUSTOM-A", "CUSTOM-B", "GET"]) {
        // http.request.method / http.request.method_original is not supported upstream
        assert_eq!(span.name, format!("{method} /auth/callback/{{provider}}"));
        for attribute in [
            KeyValue::new("http.request.method", method),
            KeyValue::new("url.scheme", ""),
            KeyValue::new(
                "url.query",
                "code=REDACTED&%73tate=secret&user_code=REDACTED&sig=REDACTED&lang=en",
            ),
            // error.type is not supported upstream
        ] {
            assert_eq!(
                span.attributes
                    .iter()
                    .find(|a| a.key == attribute.key)
                    .map(|a| a.value.as_str()),
                Some(attribute.value.as_str()),
            );
        }
    }
    meters.force_flush().unwrap();
    let exported = metrics.get_finished_metrics().unwrap();
    let duration = exported
        .iter()
        .flat_map(|batch| batch.scope_metrics())
        .flat_map(|scope| scope.metrics())
        .find(|metric| metric.name() == "http.server.request.duration")
        .unwrap();
    let AggregatedMetrics::F64(MetricData::Histogram(histogram)) = duration.data() else {
        panic!("expected duration histogram")
    };
    assert_eq!(histogram.data_points().count(), 3);
}
