# Sector releases

Store ZIPs in the private R2 bucket at `navdata/<client>/<identifier>.zip`.
Use a lowercase radar client ID such as `vatsys`. By default the identifier is
the canonical launcher version, for example `2612.1` or `2612.1-test.3`.
Use the optional `identifier` field to register an existing filename stem.
For example, `vatSys_Sector_Beta_2612_261129` resolves to the ZIP already
stored under `navdata/vatsys/`. Use the ZIP profiles' AIRAC and revision for
the release version so that the launcher can verify the package when installing.

Configure UniAPI with a bucket-scoped R2 credential that can read objects:

- `APP_STORAGE__SECTOR_R2__ENDPOINT` — the HTTPS R2 S3 API origin for the account
- `APP_STORAGE__SECTOR_R2__BUCKET` — the private bucket name
- `APP_STORAGE__SECTOR_R2__ACCESS_KEY_ID` — R2 S3 access key ID
- `APP_STORAGE__SECTOR_R2__SECRET_ACCESS_KEY` — R2 S3 secret access key

Run the UniAPI migrations before deploying the new API. Downloads return 503
when R2 is unconfigured.

A `software-engineer` registers a ZIP with
`POST /api/sectors/releases/{client}`. Supply `version`, the ZIP's byte
`size`, and its hex `sha256`. Optionally supply `identifier`,
`minimum_version`, and `minimum_launcher_version`. For a beta version, supply
a high-entropy `test_key` using letters, digits, hyphens, or underscores.
The API stores a hash of the key. To rotate it, replace the release metadata
with `PUT /api/sectors/releases/{client}/{version}` and supply the new key.
PUT replaces the whole record, including optional fields. Upload ZIPs before
registering their metadata.

Clients with sector permission list available versions at
`GET /api/sectors/releases/{client}` and request a five-minute signed R2 URL at
`GET /api/sectors/releases/{client}/{version}/download`. Both accept
comma-separated beta keys in `X-VATPRC-Test-Keys`.

`DELETE /api/sectors/releases/{client}/{version}` removes the metadata and
prevents new links from being issued. The ZIP remains in R2, and previously
issued links can remain valid until they expire.
