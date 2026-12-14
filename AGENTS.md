# Repository Guidelines

## Project Structure

- `docs/` contains public Markdown pages, including SOPs under `aerodromes/`, `terminal_area/`, and `enroute/`. Even unlisted pages are public. Use absolute URLs for externally hosted images.
- `website/` contains the React and TanStack Start frontend.
- `uniapi/` contains Rust backend server.

Follow [website guidance](website/AGENTS.md) and [UniAPI guidance](uniapi/AGENTS.md) when editing those directories.

## Build and Development

Follow [website guidance](website/AGENTS.md) and [UniAPI guidance](uniapi/AGENTS.md).

## Style and Naming

Follow [website guidance](website/AGENTS.md) and [UniAPI guidance](uniapi/AGENTS.md).

## Testing

Follow [website guidance](website/AGENTS.md) and [UniAPI guidance](uniapi/AGENTS.md).

## Commits and Pull Requests

Use a type, optional scope, and short imperative summary, as in `fix(uniapi): prefer matching ICAO codes on equidistant direct legs`.

Follow the [PR template](.github/pull_request_template.md). Explain the user impact and motivation, summarize changes, and link relevant issues. List unit tests, E2E results, and manual checks. Include before-and-after screenshots for UI changes. Omit the test section for docs-only changes.
