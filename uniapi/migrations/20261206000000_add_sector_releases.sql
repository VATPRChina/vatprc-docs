CREATE TABLE sector_release (
    client text NOT NULL,
    version text NOT NULL,
    identifier text NOT NULL,
    size bigint NOT NULL CHECK (size > 0),
    sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
    minimum_version text,
    minimum_launcher_version text,
    test_key_hash bytea,
    PRIMARY KEY (client, version),
    UNIQUE (client, identifier),
    CHECK ((version LIKE '%-test.%') = (test_key_hash IS NOT NULL))
);
