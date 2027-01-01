CREATE TABLE public.limited_airspace_application (
    id uuid PRIMARY KEY,
    applicant_id uuid NOT NULL REFERENCES public."user"(id),
    starts_at timestamptz NOT NULL,
    ends_at timestamptz NOT NULL CHECK (ends_at > starts_at),
    kind text NOT NULL CHECK (kind IN ('restricted', 'danger', 'prohibited')),
    lower_ft integer NOT NULL CHECK (lower_ft >= 0),
    upper_ft integer NOT NULL CHECK (upper_ft > lower_ft),
    label text NOT NULL CHECK (btrim(label) <> ''),
    remarks text,
    center point,
    radius_nm double precision CHECK (radius_nm > 0 AND radius_nm < 'Infinity'::double precision),
    polygon polygon CHECK (npoints(polygon) >= 4),
    submitted_at timestamptz NOT NULL DEFAULT now(),
    reviewer_id uuid REFERENCES public."user"(id),
    approved boolean,
    CHECK ((approved IS NULL) = (reviewer_id IS NULL)),
    CHECK (
        (center IS NOT NULL AND radius_nm IS NOT NULL AND polygon IS NULL) OR
        (center IS NULL AND radius_nm IS NULL AND polygon IS NOT NULL)
    )
);
