use std::time::{Duration, SystemTime};

use aws_credential_types::Credentials;
use aws_sigv4::http_request::{
    PercentEncodingMode, SignableBody, SignableRequest, SignatureLocation, SigningSettings, sign,
};
use aws_sigv4::sign::v4;
use reqwest::{Client, StatusCode};
use sha2::{Digest, Sha256};
use url::{Host, Url};

use crate::settings::SectorR2;

#[derive(Clone)]
pub(crate) struct R2SectorStorage {
    http: Client,
    bucket_url: Url,
    credentials: Credentials,
}

impl R2SectorStorage {
    pub(crate) fn new(config: &SectorR2) -> anyhow::Result<Self> {
        let mut bucket_url = Url::parse(&config.endpoint)?;
        // Local S3 fixtures can run on loopback without a TLS certificate.
        let loopback = match bucket_url.host() {
            Some(Host::Ipv4(ip)) => ip.is_loopback(),
            Some(Host::Ipv6(ip)) => ip.is_loopback(),
            _ => false,
        };
        anyhow::ensure!(
            (bucket_url.scheme() == "https" || (bucket_url.scheme() == "http" && loopback))
                && bucket_url.host_str().is_some()
                && bucket_url.path() == "/"
                && bucket_url.query().is_none()
                && bucket_url.fragment().is_none()
                && bucket_url.username().is_empty()
                && bucket_url.password().is_none(),
            "sector R2 endpoint must be an HTTPS origin or a loopback HTTP origin"
        );
        anyhow::ensure!(
            !config.bucket.is_empty()
                && config
                    .bucket
                    .bytes()
                    .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b"-_.".contains(&b))
                && config.bucket != "."
                && config.bucket != ".."
                && !config.access_key_id.is_empty()
                && !config.secret_access_key.is_empty(),
            "sector R2 requires a bucket name and credentials"
        );
        bucket_url
            .path_segments_mut()
            .expect("validated HTTP(S) URL")
            .push(&config.bucket);
        Ok(Self {
            http: Client::builder()
                .redirect(reqwest::redirect::Policy::none())
                .no_gzip()
                .no_brotli()
                .no_deflate()
                .no_zstd()
                .connect_timeout(Duration::from_secs(10))
                .read_timeout(Duration::from_secs(30))
                .timeout(Duration::from_secs(300))
                .build()?,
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

    pub(crate) async fn archive_metadata(
        &self,
        client: &str,
        identifier: &str,
    ) -> anyhow::Result<Option<(i64, String)>> {
        let url = self.download_url(client, identifier, SystemTime::now())?;
        let mut response = self
            .http
            .get(url)
            .send()
            .await
            .map_err(reqwest::Error::without_url)?;
        if response.status() == StatusCode::NOT_FOUND {
            return Ok(None);
        }
        anyhow::ensure!(
            response.status() == StatusCode::OK,
            "R2 returned {}",
            response.status()
        );
        let mut size = 0;
        let mut hash = Sha256::new();
        while let Some(chunk) = response
            .chunk()
            .await
            .map_err(reqwest::Error::without_url)?
        {
            size += i64::try_from(chunk.len())?;
            hash.update(chunk);
        }
        let sha256 = hash
            .finalize()
            .iter()
            .map(|byte| format!("{byte:02x}"))
            .collect();
        Ok(Some((size, sha256)))
    }

    pub(crate) fn download_url(
        &self,
        client: &str,
        identifier: &str,
        now: SystemTime,
    ) -> anyhow::Result<Url> {
        let mut url = self.bucket_url.clone();
        url.path_segments_mut()
            .expect("validated HTTP(S) URL")
            .extend(["navdata", client, &format!("{identifier}.zip")]);

        let mut settings = SigningSettings::default();
        settings.signature_location = SignatureLocation::QueryParams;
        settings.expires_in = Some(Duration::from_secs(300));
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
        let request = SignableRequest::new(
            "GET",
            url.as_str(),
            std::iter::empty(),
            SignableBody::UnsignedPayload,
        )?;
        let (instructions, _) = sign(request, &params)?.into_parts();
        url.query_pairs_mut().extend_pairs(instructions.params());
        Ok(url)
    }
}
