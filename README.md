# relkit

Drafts release notes and picks the next version number from your git commits, then asks before it publishes anything.

Version and grouped lists come from fixed rules. An [openloops](https://github.com/jbarcosdev/openloops) agent only writes the optional Highlights paragraph (`--ai`) and answers `relkit ask`.

## Requirements

Node.js 22+ and git. For `--ai` and `ask` you also need an AI key and a MongoDB connection string. A GitHub token is optional (`--github`).

## Usage

```bash
npm install -g @garsetayusuf/relkit
relkit init      # saves key, provider, MongoDB URI
relkit doctor    # checks setup
relkit           # same as relkit draft
relkit publish --github
```

Run `relkit --help` for every command and flag, `relkit --version` for the version.

Flags: `--from`, `--to`, `--current`, `--out`, `--github`, `--json`, `--dry-run`, `--yes`, `--ai`, `--model`.

First release with no tags: `relkit --current 0.0.0`.

## Version rules

Breaking change: major (minor before 1.0.0). A `feat`: minor. Anything else: patch. The current version comes from `--current`, then the latest tag, then a version file (package.json, pyproject.toml, Cargo.toml, composer.json, pom.xml, Gradle, CMake, csproj, gemspec, pubspec.yaml). With several version files relkit asks once and saves the answer in `.relkitrc`.

## Settings

Precedence: flag, shell env, `.env`, `~/.config/relkit/config.json`. Variables: `RELKIT_API_KEY`, `RELKIT_PROVIDER`, `RELKIT_MODEL`, `RELKIT_DB_URI`, `RELKIT_DB_NAME`, `RELKIT_GITHUB_TOKEN`, `RELKIT_OUTPUT`, `RELKIT_VERSION_FILE`. `RELKIT_BASE_URL` is accepted but not applied: openloops documents no custom endpoint.

## Library

`parseCommit`, `classifyCommits`, `suggestBump`, `renderNotes` need no key or database. `createReleaseAgent` needs both.

## Limits

One project at a time (no monorepos). Commit messages go to your AI provider when you use `--ai` or `ask`. Updating version files is left to you.

## Development

```bash
npm test
npm run build
```
