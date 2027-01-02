use std::time::Duration;

use reqwest_middleware::{ClientBuilder, ClientWithMiddleware};
use reqwest_tracing::{SpanBackendWithUrl, TracingMiddleware};
use sqlx::PgPool;
use sqlx::postgres::PgPoolOptions;

use crate::adapter::compat::CompatClient;
use crate::adapter::discourse::DiscourseClient;
use crate::adapter::email::EmailClient;
use crate::adapter::moodle::MoodleClient;
use crate::adapter::r2::R2SectorStorage;
use crate::adapter::smms::SmmsClient;
use crate::modules::atc_application::service::AtcApplicationService;
use crate::modules::atc_booking::service::AtcBookingService;
use crate::modules::atc_position::dcl::DclAirports;
use crate::modules::atc_position::service::AtcPositionService;
use crate::modules::audit_log::service::AuditLogService;
use crate::modules::controller::service::ControllerService;
use crate::modules::event::service::{EventPositionLookup, EventService};
use crate::modules::flight::service::FlightService;
use crate::modules::limited_airspace::service::LimitedAirspaceService;
use crate::modules::navdata::service::{NavdataService, PreferredRouteLookup};
use crate::modules::sector_release::service::SectorReleaseService;
use crate::modules::sheet::service::SheetService;
use crate::modules::training::service::{TrainingApplicationService, TrainingService};
use crate::modules::user::service::access_token::AccessTokenService;
use crate::modules::user::service::authentication::AuthenticationService;
use crate::modules::user::service::device_authorization::DeviceAuthorizationService;
use crate::modules::user::service::refresh_token::RefreshTokenService;
use crate::modules::user::service::user::UserService;
use crate::settings::Settings;

/// Fields are sorted on ascending order.
#[derive(Clone)]
pub struct Services {
    access_token: AccessTokenService,
    limited_airspace: LimitedAirspaceService,
    atc_application: AtcApplicationService,
    atc_booking: AtcBookingService,
    atc_position: AtcPositionService,
    audit_log: AuditLogService,
    authentication: AuthenticationService,
    controller: ControllerService,
    db: PgPool,
    dcl_airports: DclAirports,
    device_authorization: DeviceAuthorizationService,
    #[allow(dead_code)]
    discourse: DiscourseClient,
    email: EmailClient,
    event: EventService,
    flight: FlightService,
    http_client: ClientWithMiddleware,
    image_storage: SmmsClient,
    moodle: MoodleClient,
    preferred_routes: PreferredRouteLookup,
    refresh_token: RefreshTokenService,
    sector_release: SectorReleaseService,
    sheet: SheetService,
    training_application: TrainingApplicationService,
    training: TrainingService,
    user: UserService,
}

impl axum::extract::FromRef<Services> for FlightService {
    fn from_ref(services: &Services) -> Self {
        services.flight().clone()
    }
}

impl Services {
    pub async fn connect(settings: &Settings) -> Result<Self, anyhow::Error> {
        let db = PgPoolOptions::new()
            .max_connections(10)
            .connect(&settings.database.url)
            .await?;
        let navdata = NavdataService::with_preferred_routes_path(
            &settings.navdata.local_data_path,
            &settings.navdata.preferred_routes_path,
        )
        .await?;
        let http_client = Self::build_http_client()?;
        let audit_log = AuditLogService::new(db.clone());
        let moodle = MoodleClient::new(http_client.clone(), settings.moodle.api_key.clone());
        let user = UserService::new(db.clone(), moodle.clone(), audit_log.clone());
        let compat_client =
            CompatClient::new(http_client.clone(), settings.utils.metar.endpoint.clone())
                .with_core_base_url(settings.utils.vatsim_core_base_url.clone())
                .with_online_data_url(settings.utils.vatsim_data_url.clone());
        let atc_position = AtcPositionService::new(db.clone(), audit_log.clone());
        let controller = ControllerService::new(
            db.clone(),
            audit_log.clone(),
            user.clone(),
            atc_position.clone(),
            compat_client.clone(),
        );
        let preferred_routes = PreferredRouteLookup::new(db.clone(), &navdata);
        let flight = FlightService::new(compat_client.clone(), navdata, user.clone());
        let sector_storage = settings
            .storage
            .sector_r2
            .as_ref()
            .map(|config| R2SectorStorage::new(http_client.clone(), config))
            .transpose()?;
        let sector_release = SectorReleaseService::new(db.clone(), sector_storage);
        let sheet = SheetService::new(db.clone());
        let atc_application =
            AtcApplicationService::new(db.clone(), audit_log.clone(), user.clone(), sheet.clone());
        let atc_booking = AtcBookingService::new(
            db.clone(),
            user.clone(),
            EventPositionLookup::new(db.clone()),
            &settings.vatsim_booking_sync,
        )?;
        let dcl_airports =
            DclAirports::load(http_client.clone(), &settings.dcl.airports_url).await?;
        let event = EventService::new(
            db.clone(),
            audit_log.clone(),
            user.clone(),
            atc_booking.clone(),
            controller.clone(),
        );
        let access_token = AccessTokenService::new(&settings.authentication.jwt);
        let refresh_token =
            RefreshTokenService::new(db.clone(), settings.authentication.jwt.refresh_expires_days);
        let device_authorization = DeviceAuthorizationService::new(
            db.clone(),
            settings.authentication.jwt.device_authz_expires_seconds,
        );
        let email = EmailClient::new(&settings.email)?;
        let training = TrainingService::new(db.clone(), user.clone(), sheet.clone());
        let training_application = TrainingApplicationService::new(
            db.clone(),
            email.clone(),
            user.clone(),
            controller.clone(),
        );

        let image_storage = SmmsClient::new(
            http_client.clone(),
            settings.storage.image.smms.base_url.clone(),
            settings.storage.image.smms.secret_token.clone(),
        );

        let authentication =
            AuthenticationService::new(http_client.clone(), settings.authentication.vatsim.clone());

        let discourse = DiscourseClient::new(
            http_client.clone(),
            settings.discourse.endpoint.clone(),
            settings.discourse.api_key.clone(),
        );

        Ok(Self {
            controller,
            user,
            audit_log,
            limited_airspace: LimitedAirspaceService::new(db.clone()),
            atc_application,
            atc_booking,
            dcl_airports,
            atc_position,
            event,
            flight,
            preferred_routes,
            sector_release,
            sheet,
            training,
            training_application,
            db,
            access_token,
            refresh_token,
            device_authorization,
            image_storage,
            discourse,
            email,
            moodle,
            authentication,
            http_client,
        })
    }

    pub fn build_http_client() -> anyhow::Result<ClientWithMiddleware> {
        use axum::http::{HeaderMap, HeaderValue};

        let mut headers = HeaderMap::new();
        headers.insert(
            reqwest::header::USER_AGENT,
            HeaderValue::from_static(concat!(
                env!("CARGO_PKG_NAME"),
                "/",
                env!("CARGO_PKG_VERSION")
            )),
        );

        let raw_client = reqwest::Client::builder()
            .default_headers(headers)
            .timeout(Duration::from_secs(15))
            .build()?;

        let client = ClientBuilder::new(raw_client)
            .with(TracingMiddleware::<SpanBackendWithUrl>::new())
            .build();
        Ok(client)
    }

    pub fn db(&self) -> &PgPool {
        &self.db
    }

    pub fn image_storage(&self) -> &SmmsClient {
        &self.image_storage
    }

    pub fn access_token(&self) -> &AccessTokenService {
        &self.access_token
    }

    pub fn refresh_token(&self) -> &RefreshTokenService {
        &self.refresh_token
    }

    pub fn device_authorization(&self) -> &DeviceAuthorizationService {
        &self.device_authorization
    }

    // TODO: Unsuppress when DiscourseClient is used in at least one route
    #[allow(dead_code)]
    pub fn discourse(&self) -> &DiscourseClient {
        &self.discourse
    }

    pub fn moodle(&self) -> &MoodleClient {
        &self.moodle
    }

    pub fn email(&self) -> &EmailClient {
        &self.email
    }

    pub fn authentication(&self) -> &AuthenticationService {
        &self.authentication
    }

    pub fn audit_log(&self) -> &AuditLogService {
        &self.audit_log
    }

    pub fn limited_airspace(&self) -> &LimitedAirspaceService {
        &self.limited_airspace
    }

    pub fn atc_application(&self) -> &AtcApplicationService {
        &self.atc_application
    }

    pub fn atc_booking(&self) -> &AtcBookingService {
        &self.atc_booking
    }

    pub fn atc_position(&self) -> &AtcPositionService {
        &self.atc_position
    }

    pub fn dcl_airports(&self) -> &DclAirports {
        &self.dcl_airports
    }

    pub fn event(&self) -> &EventService {
        &self.event
    }

    pub fn preferred_routes(&self) -> &PreferredRouteLookup {
        &self.preferred_routes
    }

    pub fn flight(&self) -> &FlightService {
        &self.flight
    }

    pub fn sector_release(&self) -> &SectorReleaseService {
        &self.sector_release
    }

    pub fn sheet(&self) -> &SheetService {
        &self.sheet
    }

    pub fn training(&self) -> &TrainingService {
        &self.training
    }

    pub fn training_application(&self) -> &TrainingApplicationService {
        &self.training_application
    }

    pub fn user(&self) -> &UserService {
        &self.user
    }

    pub fn controller(&self) -> &ControllerService {
        &self.controller
    }

    pub fn http_client(&self) -> &ClientWithMiddleware {
        &self.http_client
    }
}
