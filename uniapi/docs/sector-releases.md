# Sector releases

Store ZIPs in the private R2 bucket at `navdata/<client>/<identifier>.zip`.
Use a lowercase radar client ID such as `vatsys`. By default the identifier is
the canonical launcher version, for example `2612.1` or `2612.1-test.3`.

Register existing files by supplying the filename or stem as `identifier`.
For example, both `vatSys_Sector_Beta_2612_261129.zip` and
`vatSys_Sector_Beta_2612_261129` map to the same existing ZIP in
`navdata/vatsys/`. Use the ZIP profiles' AIRAC and revision for the release
version so the launcher can verify the package during installation.

Configure UniAPI with a bucket-scoped R2 credential that can read objects:

- `APP_STORAGE__SECTOR_R2__ENDPOINT` — the HTTPS R2 S3 API origin for the account
- `APP_STORAGE__SECTOR_R2__BUCKET` — the private bucket name
- `APP_STORAGE__SECTOR_R2__ACCESS_KEY_ID` — R2 S3 access key ID
- `APP_STORAGE__SECTOR_R2__SECRET_ACCESS_KEY` — R2 S3 secret access key

Run the UniAPI migrations before deploying the new API. Registration and
downloads return 503 if R2 is unconfigured.

Upload the ZIP to R2 first. A `software-engineer` registers it with
`POST /api/sectors/releases/{client}` by supplying `version` and, optionally,
`identifier`, `minimum_version`, and `minimum_launcher_version`. For a beta
version, supply a high-entropy `test_key` using letters, digits, hyphens, or
underscores. The API stores a hash of the key.

UniAPI streams the uploaded ZIP and records its byte count and SHA-256 in
PostgreSQL. Use a new object identifier when publishing different bytes so
that already published metadata and signed URLs still describe the same ZIP.
`PUT /api/sectors/releases/{client}/{version}` replaces the record and computes
the ZIP metadata again.

Clients with sector permission list releases at `GET /api/sectors/releases/{client}`
and obtain five-minute links at `GET /api/sectors/releases/{client}/{version}/download`.
The download path also accepts legacy ZIP stems and filenames. If a stem is also
a registered version, the version takes precedence. Use the full `.zip` name to
select the filename explicitly.

Both GET endpoints accept comma-separated beta keys in `X-VATPRC-Test-Keys`.
The list includes every beta release matching any supplied key, and download
requires one matching key for the requested beta.

`DELETE /api/sectors/releases/{client}/{version}` removes the metadata and
prevents new links from being issued. The ZIP remains in R2, and previously
issued links can remain valid until they expire.
