CREATE TABLE preferred_route_query (
    user_id uuid NOT NULL,
    departure text NOT NULL,
    arrival text NOT NULL,
    queried_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    PRIMARY KEY (user_id, departure, arrival)
);
