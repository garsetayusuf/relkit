<div align="center">

# relkit

**Release notes and the next version number, straight from your git commits.**
It drafts, shows you the result, and asks before it publishes anything.

[![npm](https://img.shields.io/npm/v/@garsetayusuf/relkit?color=cb3837&logo=npm)](https://www.npmjs.com/package/@garsetayusuf/relkit)
[![release](https://img.shields.io/github/v/release/garsetayusuf/relkit?logo=github)](https://github.com/garsetayusuf/relkit/releases)
[![node](https://img.shields.io/badge/node-%E2%89%A5%2022-339933?logo=node.js&logoColor=white)](https://nodejs.org)
[![license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

[Quick start](#-quick-start) · [How it works](#-how-it-works) · [Commands](#-commands) · [Version rules](#-version-rules) · [Settings](#-settings) · [Library](#-use-it-as-a-library) · [FAQ](#-faq)

</div>

---

## ✨ Why relkit

- **Predictable.** The version number and the grouped lists come from fixed rules. The same commits always give the same result.
- **Safe.** Nothing is saved or published until you say yes. `--dry-run` never writes anything.
- **Any language.** It reads only your git history and, if present, a version file. Never your code.
- **AI is optional.** The AI writes one short Highlights paragraph (`--ai`) and answers questions (`ask`). Without it, relkit needs no key and no database.

## 🚀 Quick start

```bash
npm install -g @garsetayusuf/relkit
```

Then, inside any git project:

```bash
relkit draft --dry-run     # preview the next version and notes, write nothing
relkit                     # same, and offers to save RELEASE_NOTES.md
relkit publish --github    # create a GitHub release after you confirm
```

Requires **Node.js 22+** and **git**. A first release with no tags: `relkit --current 0.0.0`.

<details>
<summary><b>What the output looks like</b> (real output from <a href="https://github.com/garsetayusuf/nestjs-swagger-sync">nestjs-swagger-sync</a>)</summary>

```text
$ relkit draft --dry-run
6.7.0 -> 6.8.0 (1 feature, 0 breaking)

## 6.8.0

### Features
- add standalone sync and detailed reports

### Fixes
- update compatibility runner paths

### Docs
- update release command reference
- expand README and command reference
```

</details>

## 🔍 How it works

```mermaid
flowchart LR
    A[git commits<br/>since last tag] --> B[parse each<br/>commit message]
    B --> C[group: features,<br/>fixes, breaking...]
    C --> D[pick next version<br/>by SemVer rules]
    D --> E[render markdown<br/>release notes]
    AI([optional: AI writes<br/>a Highlights paragraph]) -.-> E
    E --> F{you confirm?}
    F -- yes --> G[write file or<br/>GitHub release]
    F -- no --> H[nothing changes]
```

relkit is a thin layer around an [openloops](https://github.com/jbarcosdev/openloops) agent. The agent has four tools, and only the last one changes anything, so openloops makes it wait for your yes:

| Tool | Changes anything? | What it does |
| --- | :---: | --- |
| `analyze_release` | no | Reads commits with git and groups them |
| `suggest_bump` | no | Applies the version rules |
| `draft_release_notes` | no | Builds the markdown, plus the optional Highlights paragraph |
| `publish_release_notes` | **yes** | Writes the file or creates the GitHub release |

The current version comes from, in order: `--current` if given, the latest git tag, then the version field in a manifest file. Without tags, the range starts at the commit that last changed that version field (`git log -G`), so the first release on an untagged repository still produces sane notes.

## 💻 Commands

| Command | What it does |
| --- | --- |
| `relkit` / `relkit draft` | Show the next version and notes. Saves only if you answer `y`. |
| `relkit publish` | Draft, then publish after you confirm: to a file, or a GitHub release with `--github`. |
| `relkit ask "<question>"` | Ask the agent about this release, for example *"why is this a minor bump?"*. |
| `relkit config` | Edit your settings in a full-screen terminal: arrows to move, Enter to edit, `d` to remove. |
| `relkit config list\|get\|set\|unset\|path` | The same settings from scripts, for example `relkit config set provider openai`. |
| `relkit init` | Answer four questions in a row and save them (use `relkit config` to change one later). |
| `relkit doctor` | Check git, where the version comes from, and which settings are used. |
| `relkit --help` / `--version` | Help and version. |

<details>
<summary><b>All flags</b></summary>

| Flag | Default | What it does |
| --- | --- | --- |
| `--from <ref>` | latest tag | First commit boundary |
| `--to <ref>` | `HEAD` | Last commit to include |
| `--current <ver>` | tag, else version file | Version you are releasing from |
| `--out <file>` | `RELEASE_NOTES.md` | Where the notes are saved |
| `--github` | off | Publish as a GitHub release (needs `RELKIT_GITHUB_TOKEN`) |
| `--ai` | off | Add an AI-written Highlights paragraph (needs a key and MongoDB) |
| `--json` | off | Print the result as JSON for scripts |
| `--dry-run` | off | Never save or publish anything |
| `--yes` | off | Skip confirmations, for CI |
| `--model <name>` | from config | Use another model for this run |

</details>

<details>
<summary><b>Common tasks</b></summary>

Notes between two older tags:

```bash
relkit draft --from v1.2.0 --to v1.3.0
```

Use it in CI without prompts:

```bash
RELKIT_GITHUB_TOKEN=... relkit publish --github --yes --json
```

Add AI highlights (needs a key and MongoDB, see [Settings](#-settings)):

```bash
relkit draft --ai
```

Ask the agent a question:

```bash
relkit ask "why is this a minor bump?"
```

</details>

## 📐 Version rules

The next version follows [Semantic Versioning](https://semver.org). Before 1.0.0, a breaking change bumps the minor version instead, which is the usual convention for early packages.

| Commits since the last release | From `1.3.2` | From `0.4.1` |
| --- | :---: | :---: |
| At least one breaking change | `2.0.0` | `0.5.0` |
| At least one `feat` | `1.4.0` | `0.5.0` |
| Only fixes, docs, chores and others | `1.3.3` | `0.4.2` |

<details>
<summary><b>How commits are grouped</b></summary>

| Commit | Group | Breaking |
| --- | --- | :---: |
| `feat(auth): add OAuth login` | Features (scope: auth) | no |
| `fix: handle empty response` | Fixes | no |
| `perf: cache tag lookups` | Performance | no |
| `docs: fix install link` | Docs | no |
| `chore:`, `ci:`, `test:`, `build:`, `style:`, `refactor:` | Chores, left out of the notes | no |
| `feat(api)!: remove v1 endpoints` | Features and Breaking changes | **yes** |
| a `BREAKING CHANGE:` footer | Breaking changes | **yes** |
| `Update readme` (no type) | Other | no |

Merge commits are skipped. Notes are much better when commits follow [Conventional Commits](https://www.conventionalcommits.org), but they don't have to.

</details>

<details>
<summary><b>Where the current version comes from</b></summary>

relkit uses the first source it finds: the `--current` flag, then the latest git tag (`v1.3.2` or `1.3.2`, refreshed from `origin`), then a version file:

| Language | File |
| --- | --- |
| JavaScript, TypeScript | `package.json` |
| Python | `pyproject.toml` |
| PHP, Laravel | `composer.json` |
| Rust | `Cargo.toml` |
| Java, Kotlin | `pom.xml`, `build.gradle(.kts)` |
| C, C++ | `CMakeLists.txt` |
| C#, .NET | `*.csproj` |
| Ruby | `*.gemspec` |
| Dart, Flutter | `pubspec.yaml` |
| Go and anything else | git tags or `--current` |

With no tag, the notes start at the commit that set the current version, so a project with a long history does not get its whole history in one release. With several version files, relkit asks once which one is real and remembers it in `.relkitrc`. It only reads these files and never edits them.

</details>

## ⚙️ Settings

Plain `draft` and `publish` need **no settings at all**. You only need them for `--ai`, `ask` and `--github`.

The easiest way to set them is the interactive screen:

```bash
relkit config
```

```text
relkit config   ~/.config/relkit/config.json

› AI provider    openai  [config file]
  AI API key     ••••9876  [config file]
  Model          gpt-5-mini  [config file]
  MongoDB URI    (not set)
  Database name  relkit  [default]
  GitHub token   (not set)
  Notes file     RELEASE_NOTES.md  [default]
  Version file   (not set)

Which company runs the model for --ai and ask
↑/↓ move   Enter edit   d remove from config file   q / Esc quit
```

Each row shows where its value comes from, and warns when a shell variable or `.env` overrides the config file. Secrets are masked on screen and in `config list`, and the file is saved readable by you only.

| Variable | Needed for | Default |
| --- | --- | --- |
| `RELKIT_API_KEY` | `--ai`, `ask` | none |
| `RELKIT_PROVIDER` | `--ai`, `ask` | `anthropic` (or `openai`, `google`) |
| `RELKIT_MODEL` | non-Anthropic providers | the provider's default for Anthropic |
| `RELKIT_BASE_URL` | reserved — accepted and stored, not yet used to override the provider endpoint | none |
| `RELKIT_DB_URI` | `--ai`, `ask` | none (a MongoDB connection string) |
| `RELKIT_DB_NAME` | | `relkit` |
| `RELKIT_GITHUB_TOKEN` | `--github` | none |
| `RELKIT_OUTPUT` | | `RELEASE_NOTES.md` |
| `RELKIT_VERSION_FILE` | | detected automatically |

**Which value wins:** a command-line flag, then the shell environment, then a `.env` file in the current folder, then `~/.config/relkit/config.json` (written by `relkit init`). Run `relkit doctor` to see each value's source.

<details>
<summary><b>Getting MongoDB for <code>--ai</code> and <code>ask</code></b></summary>

openloops saves every chat and tool call in MongoDB. Pick one, you only need the connection string:

- **MongoDB Atlas** (no install): create a free cluster at [mongodb.com/atlas](https://www.mongodb.com/atlas) and copy the `mongodb+srv://...` string.
- **Docker:** `docker run -d --name relkit-db -p 27017:27017 mongo:7`, then use `mongodb://localhost:27017`.
- **Installed locally:** MongoDB Community Server, then `mongodb://localhost:27017`.

`RELKIT_BASE_URL` is reserved — accepted and stored, not yet used to override the provider endpoint, because openloops documents no custom endpoint setting.

</details>

## 📦 Use it as a library

The rule functions need no key and no database:

```ts
import { parseCommit, classifyCommits, suggestBump, renderNotes } from '@garsetayusuf/relkit';

const groups = classifyCommits(
  ['feat(auth): add OAuth login', 'fix: handle empty response'].map((s) => parseCommit(s)),
);
const next = suggestBump('1.3.2', groups); // { from: '1.3.2', to: '1.4.0', reason: '1 feature, 0 breaking' }
const markdown = renderNotes({ version: next.to, groups });
```

`createReleaseAgent(options)` gives you the whole agent and needs a key and MongoDB.

## What it deliberately does not do

- **It does not edit your version files.** Detection is read-only; bumping `package.json` stays your build's job.
- **No monorepo support.** One project per invocation.
- **No git writes.** No commit, no tag, no push — it drafts, you release.

## ❓ FAQ

<details>
<summary><b>Does it send my code to an AI?</b></summary>

No. relkit reads commit messages and a version file only. Commit messages are sent to your AI provider only when you use `--ai` or `ask`. Avoid those on private repositories whose commit messages must not leave your machine.

</details>

<details>
<summary><b>Do I need to use Conventional Commits?</b></summary>

No, but untyped messages such as `wip` land in "Other" and make the notes less useful.

</details>

<details>
<summary><b>Does it update my <code>package.json</code> version?</b></summary>

No. relkit only reads version files. Updating them is left to you or your usual tooling.

</details>

<details>
<summary><b>Does it work with monorepos?</b></summary>

Not yet. It handles one project at a time.

</details>

## 🛠️ Development

```bash
git clone https://github.com/garsetayusuf/relkit.git && cd relkit
npm install
npm test        # 26 tests, no network or keys needed
npm run build
```

Every npm release is published from GitHub Actions with [provenance](https://docs.npmjs.com/generating-provenance-statements), so the package page shows which commit and workflow built it. You can check an install yourself with `npm audit signatures`.

Releases are made with relkit itself (`relkit publish --github`), and a GitHub Actions workflow publishes the package to GitHub Packages when a release is published.

## 📄 License

[MIT](LICENSE)
