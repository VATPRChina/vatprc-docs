# Repository Guidelines

## Project structure

This is a monorepo project, with each component's instructions in `AGENTS.md` in
child directory.

- `docs/` holds Markdown published under `/docs`. Place pages in the matching subject
  directory, such as `docs/aerodromes/ZBAA.md`. Use absolute image URLs for documentation illustrations.
- `website/` contains the React and TanStack Start frontend. File-based routes live
  in `src/routes/`, shared UI in `src/components/`, and static assets in `assets/` and `public/`.
- `uniapi/` contains the Rust backend. Business domains live in `src/modules/`, SQL
  migrations in `migrations/`, and test fixtures in `assets/test/`.

Follow the component-specific guides when editing either application

- [Website guide](website/AGENTS.md)
- [UniAPI guide](uniapi/AGENTS.md)

## Build and development

See child component's `AGENTS.md`.

## Coding style and naming

See child component's `AGENTS.md`.

## Testing

See child component's `AGENTS.md`.

## Commits and pull requests

Follow [Pull request template](.github/pull_request_template.md).

Use a short imperative commit subject with a type and optional scope, such as
`fix(uniapi): prefer matching ICAO codes`.
