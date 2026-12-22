use super::segmenter::enroute;
use super::{ParseRouteError, RouteSegment, Segment, SegmentKind, parse_route};
use crate::modules::flight::flight_plan::validator::ValidatorError;
use crate::modules::navdata::model::{AnyFix, LegKind, PreferredRoute, ResolvedLeg};
use crate::modules::navdata::service::NavdataService;

pub struct PreferredRouteMatcher<'s> {
    navdata: &'s NavdataService,
}

/// Candidates are in the same priority order used to select a preferred route.
pub(crate) struct SegmentMatchReport<'l> {
    pub candidates: Vec<RouteMatchAttempt<'l>>,
    pub selected_candidate_index: Option<usize>,
    pub preferred_routes: Vec<PreferredRoute>,
}

pub(crate) struct RouteMatchAttempt<'l> {
    pub coverage: RouteSegment<'l>,
    pub preferred: PreferredRoute,
    pub matched: bool,
    #[allow(unused)]
    pub error: Option<String>,
}

impl<'l> SegmentMatchReport<'l> {
    pub fn selected(&self) -> Option<&RouteMatchAttempt<'l>> {
        self.selected_candidate_index
            .map(|index| &self.candidates[index])
    }
}

impl<'s> PreferredRouteMatcher<'s> {
    pub fn new(navdata: &'s NavdataService) -> Self {
        Self { navdata }
    }

    pub(crate) async fn inspect_segment<'l>(
        &self,
        segment: &Segment<'l>,
    ) -> Result<SegmentMatchReport<'l>, ValidatorError> {
        let mut preferred_routes = Vec::new();
        let mut candidates = Vec::new();
        for preferred in self.preferred_routes(segment).await? {
            let coverage = segment.route;
            let (matched, error) = self.match_outcome(coverage, &preferred).await?;
            preferred_routes.push(preferred.clone());
            candidates.push(RouteMatchAttempt {
                coverage,
                preferred,
                matched,
                error,
            });
        }
        let selected_candidate_index = candidates.iter().position(|candidate| candidate.matched);
        Ok(SegmentMatchReport {
            candidates,
            selected_candidate_index,
            preferred_routes,
        })
    }

    /// Match one visit using only the highest-priority group with route definitions.
    pub async fn match_segment(
        &self,
        segment: &Segment<'_>,
    ) -> Result<Option<PreferredRoute>, ValidatorError> {
        for preferred in self.preferred_routes(segment).await? {
            if self.match_outcome(segment.route, &preferred).await?.0 {
                return Ok(Some(preferred));
            }
        }
        Ok(None)
    }

    pub async fn find_matching_route<'l>(
        &self,
        segments: impl IntoIterator<Item = Segment<'l>>,
    ) -> Result<Vec<(RouteSegment<'l>, Option<PreferredRoute>)>, ValidatorError> {
        let mut matches = Vec::new();
        for segment in segments {
            matches.push((segment.route, self.match_segment(&segment).await?));
        }
        Ok(matches)
    }

    pub async fn preferred_routes(
        &self,
        segment: &Segment<'_>,
    ) -> Result<Vec<PreferredRoute>, ValidatorError> {
        if segment.kind == SegmentKind::International {
            return Ok(Vec::new());
        }
        let legs = segment.connected_route.legs;
        let dep = legs.first().and_then(|leg| match &leg.from {
            AnyFix::Airport(airport) => Some(airport.identifier.as_str()),
            _ => None,
        });
        let arr = legs.last().and_then(|leg| match &leg.to {
            AnyFix::Airport(airport) => Some(airport.identifier.as_str()),
            _ => None,
        });
        let enter = segment
            .route
            .legs
            .first()
            .and_then(|leg| leg.from.identifier())
            .filter(|id| Some(*id) != dep);
        let leave = segment
            .route
            .legs
            .last()
            .and_then(|leg| leg.to.identifier())
            .filter(|id| Some(*id) != arr);

        // A path mismatch cannot enable a lower-priority group.
        for (from, to) in [
            dep.zip(arr),
            dep.zip(leave),
            enter.zip(arr),
            enter.zip(leave),
        ]
        .into_iter()
        .flatten()
        {
            let routes = self
                .navdata
                .list_preferred_routes(from, to)
                .await
                .map_err(ValidatorError::Navdata)?;
            if !routes.is_empty() {
                return Ok(routes);
            }
        }
        Ok(Vec::new())
    }

    async fn match_outcome(
        &self,
        segment: RouteSegment<'_>,
        preferred: &PreferredRoute,
    ) -> Result<(bool, Option<String>), ValidatorError> {
        // Preferred routes omit departure/arrival airports. Add only those anchors so
        // the parser can also represent designated routes containing one fix.
        let mut route = preferred.raw_route.trim().to_owned();
        if route.is_empty() {
            return Ok((false, Some("Preferred route is empty".into())));
        }
        if let Some(AnyFix::Airport(airport)) = segment.legs.first().map(|leg| &leg.from)
            && !route
                .split_whitespace()
                .next()
                .is_some_and(|ident| ident.eq_ignore_ascii_case(&airport.identifier))
        {
            route = format!("{} {route}", airport.identifier);
        }
        if let Some(AnyFix::Airport(airport)) = segment.legs.last().map(|leg| &leg.to)
            && !route
                .split_whitespace()
                .last()
                .is_some_and(|ident| ident.eq_ignore_ascii_case(&airport.identifier))
        {
            route = format!("{route} {}", airport.identifier);
        }
        let expected = match parse_route(self.navdata, &route).await {
            Ok(route) => route,
            Err(ParseRouteError::InvalidRoute(error)) => {
                tracing::warn!(route = preferred.name, %error, "ignoring invalid preferred route");
                return Ok((false, Some(error)));
            }
            Err(error) => return Err(error.into()),
        };
        let outside = (
            segment
                .legs
                .first()
                .and_then(|leg| leg.from.identifier())
                .is_some_and(|id| !id.eq_ignore_ascii_case(&preferred.departure)),
            segment
                .legs
                .last()
                .and_then(|leg| leg.to.identifier())
                .is_some_and(|id| !id.eq_ignore_ascii_case(&preferred.arrival)),
        );
        Ok((routes_match(segment.legs, &expected.legs, outside), None))
    }
}

/// Only airport keys beyond the segment and filed procedures allow overlap.
fn routes_match(
    actual: &[ResolvedLeg],
    expected: &[ResolvedLeg],
    (before, after): (bool, bool),
) -> bool {
    let departure = actual
        .iter()
        .take_while(|leg| leg.kind == LegKind::Sid || matches!(leg.from, AnyFix::Airport(_)));
    let trim_start = before
        || actual
            .first()
            .is_some_and(|leg| matches!(leg.from, AnyFix::Airport(_)))
            && departure.clone().any(|leg| leg.kind == LegKind::Sid);
    let arrival = actual
        .iter()
        .rev()
        .take_while(|leg| leg.kind == LegKind::Star || matches!(leg.to, AnyFix::Airport(_)));
    let trim_end = after
        || actual
            .last()
            .is_some_and(|leg| matches!(leg.to, AnyFix::Airport(_)))
            && arrival.clone().any(|leg| leg.kind == LegKind::Star);
    let (Some((from, actual, to)), Some((expected_from, expected, expected_to))) =
        (enroute(actual), enroute(expected))
    else {
        return false;
    };
    if from.is_unknown() || to.is_unknown() || actual.len() > expected.len() {
        return false;
    }
    (0..=expected.len() - actual.len()).any(|start| {
        let end = start + actual.len();
        if (!trim_start && start != 0) || (!trim_end && end != expected.len()) {
            return false;
        }
        let window_from = if start == 0 {
            expected_from
        } else {
            &expected[start - 1].to
        };
        let window_to = if end == expected.len() {
            expected_to
        } else {
            &expected[end].from
        };
        from == window_from
            && to == window_to
            && actual
                .iter()
                .zip(&expected[start..end])
                .all(|(actual, expected)| {
                    !actual.is_unknown
                        && !expected.is_unknown
                        && !actual.from.is_unknown()
                        && !actual.to.is_unknown()
                        && actual.kind == expected.kind
                        && actual.identifier == expected.identifier
                        && actual.from == expected.from
                        && actual.to == expected.to
                })
    })
}

#[cfg(test)]
mod tests;
