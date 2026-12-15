@AGENTS.md

# jcbstore

## Project docs

All project documentation lives in `docs/`. **Before starting each story, read the docs relevant to it.**

| Doc                                                              | Purpose                                                                                                                  |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| [docs/01-project-charter.md](docs/01-project-charter.md)         | Project charter: objectives, scope, stakeholders, tech stack, timeline, risks                                            |
| [docs/02-srs.md](docs/02-srs.md)                                 | SRS: functional requirements, business rules, non-functional requirements                                                |
| [docs/03-product-backlog.md](docs/03-product-backlog.md)         | Product backlog: stories by sprint                                                                                       |
| [docs/04-system-design.md](docs/04-system-design.md)             | System design: architecture, folder structure, data model, flows, security, env vars. Source of truth for implementation |
| [docs/05-ui-design.md](docs/05-ui-design.md)                     | UI design: tokens and components. Follow its tokens exactly for all UI                                                   |
| [docs/06-scrum-guide.md](docs/06-scrum-guide.md)                 | Scrum guide: sprint flow, Definition of Ready/Done, working with Claude Code                                             |
| [docs/seed-data.md](docs/seed-data.md)                           | Seed data: settings, demo accounts, categories, merchants, products                                                      |
| [docs/runbooks/demo-accounts.md](docs/runbooks/demo-accounts.md) | Runbook: seed demo accounts, reset their passwords (dev and production)                                                  |

## Environment

Variable names are listed in `.env.example` (no values). See `docs/04-system-design.md` section 7.
