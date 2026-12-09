use std::time::{Duration, SystemTime};

use aws_credential_types::Credentials;
use aws_sigv4::http_request::{
    PayloadChecksumKind, PercentEncodingMode, SignableBody, SignableRequest, SignatureLocation,
    SigningError, SigningInstructions, SigningSettings, sign,
};
use aws_sigv4::sign::v4;
use axum::body::Bytes;
use reqwest::header::{ACCEPT_ENCODING, CONTENT_TYPE, HeaderValue, InvalidHeaderValue};
use reqwest::{Method, StatusCode};
use reqwest_middleware::{ClientWithMiddleware, RequestBuilder};
use sha2::{Digest, Sha256};
use url::{Host, Url};

use crate::settings::SectorR2;

#[derive(Debug, thiserror::Error)]
pub enum R2Error {
    #[error("invalid R2 endpoint URL")]
    InvalidEndpoint(#[from] url::ParseError),
    #[error("sector R2 endpoint must be an HTTPS origin or a loopback HTTP origin")]
    InvalidOrigin,
    #[error("sector R2 requires a bucket name and credentials")]
    InvalidBucketCredentials,
    #[error("invalid R2 signing parameters")]
    SigningParams(#[from] v4::signing_params::BuildError),
    #[error("could not sign R2 request")]
    Signing(#[from] SigningError),
    #[error("invalid R2 signing header")]
    InvalidHeader(#[from] InvalidHeaderValue),
    #[error("R2 request failed: {0}")]
    Request(reqwest_middleware::Error),
    #[error("R2 response failed: {0}")]
    Read(reqwest::Error),
    #[error("R2 returned {0}")]
    Status(StatusCode),
    #[error("sector archive size exceeds the supported range")]
    ArchiveTooLarge,
}

#[derive(Clone)]
pub struct R2SectorStorage {
    http: ClientWithMiddleware,
    bucket_url: Url,
    credentials: Credentials,
}

impl R2SectorStorage {
    pub fn new(http: ClientWithMiddleware, config: &SectorR2) -> Result<Self, R2Error> {
        let mut bucket_url = Url::parse(&config.endpoint)?;
        // Local S3 fixtures can run on loopback without a TLS certificate.
        let loopback = match bucket_url.host() {
            Some(Host::Ipv4(ip)) => ip.is_loopback(),
            Some(Host::Ipv6(ip)) => ip.is_loopback(),
            _ => false,
        };
        if !(bucket_url.scheme() == "https" || (bucket_url.scheme() == "http" && loopback))
            || bucket_url.host_str().is_none()
            || bucket_url.path() != "/"
            || bucket_url.query().is_some()
            || bucket_url.fragment().is_some()
            || !bucket_url.username().is_empty()
            || bucket_url.password().is_some()
        {
            return Err(R2Error::InvalidOrigin);
        }
        if config.bucket.is_empty()
            || !config
                .bucket
                .bytes()
                .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b"-_.".contains(&b))
            || matches!(config.bucket.as_str(), "." | "..")
            || config.access_key_id.is_empty()
            || config.secret_access_key.is_empty()
        {
            return Err(R2Error::InvalidBucketCredentials);
        }
        bucket_url
            .path_segments_mut()
            .expect("validated HTTP(S) URL")
            .push(&config.bucket);
        Ok(Self {
            http,
            bucket_url,
            credentials: Credentials::new(
                &config.access_key_id,
                &config.secret_access_key,
                None,
                None,
                "sector-r2",
            ),
        })
    }

    pub async fn archive_metadata(
        &self,
        client: &str,
        version: &str,
    ) -> Result<Option<(i64, String)>, R2Error> {
        let url = self.object_url(client, version);
        let mut response = self
            .signed_request(Method::GET, url, SignableBody::Bytes(&[]))?
            .header(ACCEPT_ENCODING, "identity")
            .send()
            .await
            .map_err(|error| R2Error::Request(error.without_url()))?;
        match response.status() {
            StatusCode::NOT_FOUND => return Ok(None),
            StatusCode::OK => {}
            status => return Err(R2Error::Status(status)),
        }
        let mut size = 0_i64;
        let mut hash = Sha256::new();
        while let Some(chunk) = response
            .chunk()
            .await
            .map_err(|error| R2Error::Read(error.without_url()))?
        {
            let length = i64::try_from(chunk.len()).map_err(|_| R2Error::ArchiveTooLarge)?;
            size = size.checked_add(length).ok_or(R2Error::ArchiveTooLarge)?;
            hash.update(chunk);
        }
        let sha256 = hash
            .finalize()
            .iter()
            .map(|byte| format!("{byte:02x}"))
            .collect();
        Ok(Some((size, sha256)))
    }

    pub async fn upload(
        &self,
        client: &str,
        version: &str,
        archive: Bytes,
        sha256: &str,
    ) -> Result<(), R2Error> {
        let response = self
            .signed_request(
                Method::PUT,
                self.object_url(client, version),
                SignableBody::Precomputed(sha256.to_owned()),
            )?
            .header(CONTENT_TYPE, "application/zip")
            .body(archive)
            .send()
            .await
            .map_err(|error| R2Error::Request(error.without_url()))?;
        if !response.status().is_success() {
            return Err(R2Error::Status(response.status()));
        }
        Ok(())
    }

    fn signed_request(
        &self,
        method: Method,
        url: Url,
        body: SignableBody<'_>,
    ) -> Result<RequestBuilder, R2Error> {
        let mut settings = SigningSettings::default();
        settings.payload_checksum_kind = PayloadChecksumKind::XAmzSha256;
        // Authorization headers keep signed credentials out of outbound URL telemetry.
        let (headers, _) = self
            .sign(&method, &url, SystemTime::now(), settings, body)?
            .into_parts();
        let mut request = self
            .http
            .request(method, url)
            .timeout(Duration::from_secs(300));
        for header in headers {
            let mut value = HeaderValue::from_str(header.value())?;
            value.set_sensitive(header.sensitive());
            request = request.header(header.name(), value);
        }
        Ok(request)
    }

    pub fn download_url(
        &self,
        client: &str,
        version: &str,
        now: SystemTime,
    ) -> Result<Url, R2Error> {
        let mut url = self.object_url(client, version);
        let mut settings = SigningSettings::default();
        settings.signature_location = SignatureLocation::QueryParams;
        settings.expires_in = Some(Duration::from_secs(300));
        let instructions = self.sign(
            &Method::GET,
            &url,
            now,
            settings,
            SignableBody::UnsignedPayload,
        )?;
        url.query_pairs_mut().extend_pairs(instructions.params());
        Ok(url)
    }

    fn object_url(&self, client: &str, version: &str) -> Url {
        let mut url = self.bucket_url.clone();
        url.path_segments_mut()
            .expect("validated HTTP(S) URL")
            .extend(["navdata", client, &format!("{version}.zip")]);
        url
    }

    fn sign(
        &self,
        method: &Method,
        url: &Url,
        now: SystemTime,
        mut settings: SigningSettings,
        body: SignableBody<'_>,
    ) -> Result<SigningInstructions, R2Error> {
        settings.percent_encoding_mode = PercentEncodingMode::Single;
        let identity = self.credentials.clone().into();
        let params = v4::SigningParams::builder()
            .identity(&identity)
            .region("auto")
            .name("s3")
            .time(now)
            .settings(settings)
            .build()?
            .into();
        let request =
            SignableRequest::new(method.as_str(), url.as_str(), std::iter::empty(), body)?;
        Ok(sign(request, &params)?.into_parts().0)
    }
}
