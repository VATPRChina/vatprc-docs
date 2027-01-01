use super::{
    model::{Application, LimitedAirspaceRequest},
    repository,
};
use sqlx::PgPool;
use uuid::Uuid;

#[derive(Clone)]
pub struct LimitedAirspaceService(PgPool);

impl LimitedAirspaceService {
    pub fn new(db: PgPool) -> Self {
        Self(db)
    }

    pub(super) async fn list(
        &self,
        applicant: Option<Uuid>,
    ) -> Result<Vec<Application>, sqlx::Error> {
        repository::list(&self.0, applicant).await
    }

    pub(super) async fn submit(
        &self,
        applicant: Uuid,
        request: LimitedAirspaceRequest,
    ) -> Result<(), sqlx::Error> {
        repository::insert(&self.0, Application::new(applicant, request)).await
    }

    pub(super) async fn review(
        &self,
        id: Uuid,
        reviewer: Uuid,
        approved: bool,
    ) -> Result<Option<bool>, sqlx::Error> {
        repository::review(&self.0, id, reviewer, approved).await
    }
}
