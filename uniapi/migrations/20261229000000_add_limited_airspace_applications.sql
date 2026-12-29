CREATE TABLE public.limited_airspace_application (
    id uuid PRIMARY KEY,
    applicant_id uuid NOT NULL REFERENCES public."user"(id),
    request jsonb NOT NULL,
    submitted_at timestamptz NOT NULL DEFAULT now(),
    reviewer_id uuid REFERENCES public."user"(id),
    approved boolean,
    CHECK ((approved IS NULL) = (reviewer_id IS NULL))
);
