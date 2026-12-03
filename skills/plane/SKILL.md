---
name: plane
description: Read and change work items, labels, states, parents and "blocked by" relations in a self-hosted Plane instance through its REST API. Use for any Plane task - create or restructure work items, set a dependency, check what blocks an item, or read the project state.
---

# Plane (self-hosted)

Quick reference for a Plane instance, written against v1.5.1. Make every call with
`scripts/plane-api`. The API is the source of truth: if a call does not behave as written
here, probe it and correct this file.

## Setup

Settings come from the environment:

| Variable           | Meaning                                                      |
| ------------------ | ------------------------------------------------------------ |
| `PLANE_BASE_URL`   | Address of the instance. Default `http://localhost`.         |
| `PLANE_WORKSPACE`  | Workspace slug: the first part of the path in the web app.   |
| `PLANE_PROJECT_ID` | Id of the project (a UUID), for paths relative to a project. |

**Key:** make a personal access token in the web app (Profile settings). Store it in the
keyring of the system; the script reads it for each call and does not print it.

| Platform            | Store the key                                                     |
| ------------------- | ----------------------------------------------------------------- |
| macOS               | `security add-generic-password -a "$USER" -s plane-api-key -w`    |
| Linux               | `secret-tool store --label='Plane API key' service plane-api-key` |
| Other (Windows, CI) | set `PLANE_API_KEY` for the one command, from a secret store      |

`PLANE_API_KEY` wins if it is set. Do not read the key yourself, do not export it in a shell
profile, and never write it in a skill, a script, a commit or any other file. If the script
reports "no key", stop and ask the user.

The key can delete work items. Read before you write, and say what you changed.

## Calls

`scripts/plane-api METHOD PATH [JSON_BODY]`. A path that starts with `/` is relative to
`/api/v1`; any other path is relative to the project.

```sh
scripts/plane-api GET "work-items/?per_page=100&expand=state"
scripts/plane-api POST work-items/ '{"name":"...","state":"<state id>"}'
scripts/plane-api GET /users/me/
```

| Task                            | Call                                                                                |
| ------------------------------- | ----------------------------------------------------------------------------------- |
| List work items                 | `GET work-items/?per_page=100&expand=state`                                         |
| One work item by key            | `GET /workspaces/<slug>/work-items/<KEY>-<n>/`                                      |
| Create                          | `POST work-items/` `{name, parent, labels:[id], state, priority, description_html}` |
| Change                          | `PATCH work-items/<id>/` (same fields)                                              |
| Delete                          | `DELETE work-items/<id>/` (creator or admin only)                                   |
| Comment                         | `POST work-items/<id>/comments/` `{comment_html}`                                   |
| Relations of one item           | `GET work-items/<id>/relations/`                                                    |
| Add a relation                  | `POST work-items/<id>/relations/` `{relation_type:"blocked_by", issues:[id]}`       |
| Remove a relation               | `scripts/plane-unlink <KEY>-<n> <KEY>-<m>` (not an API call, see below)             |
| Labels, states, modules, cycles | `GET`/`POST` `labels/`, `states/`, `modules/`, `cycles/`                            |
| Who am I                        | `GET /users/me/`                                                                    |

## API facts

- **Pagination:** cursor-based. Send `per_page` (100 is safe) and `cursor`. The response has
  `results`, `next_cursor` and `next_page_results`. Stop when `next_page_results` is false.
- **Fields:** a work item has `sequence_id` (the number in its key), `parent` (id), `labels`
  (ids), `state` (id, or an object with `expand=state`) and `completed_at`.
- **Relations are per work item.** There is no bulk call: one request for each item. The
  response groups the relations by type: `blocked_by`, `blocking`, `relates_to`, `duplicate`,
  `start_after`, `start_before`, `finish_after`, `finish_before`. `blocked_by` on X lists the
  items that block X.
- **The API cannot remove a relation.** `scripts/plane-unlink` does it with Plane's own code
  inside the API container. It needs docker, it makes no permission check and it writes no
  activity entry. Read the warning at the top of the script before you use it.
- **Delete of a parent also deletes its sub-work items.** A second delete of a child then
  returns 404.
- **Rate limits:** set by the instance (`API_KEY_RATE_LIMIT`). On 429, wait and try again.
- **No workspace list** in `/api/v1/`. The slug must come from the settings.
- **No Plane AI or agents** in the community edition.

## What this fork adds

The backend is stock Plane. Only the web app is different (`build-image.sh` builds it).

**Graph layout** (project Work items page → layout switcher → Graph)

- A top-level parent is a frame; its sub-work items are cards. Columns go left to right: the
  left column holds the items with no open blocker.
- Completed and cancelled items are hidden by default, so finished blockers free their
  dependants.
- Only `blocked_by` relations and parents show. Relations to other projects do not show.
- It refreshes in the background, so a change made through the API shows in a few seconds.

**Board layout**

- A card with an open blocker shows a lock. "Hide blocked" in the header leaves the cards
  that can be picked up.

## Before you finish

- List what you created, changed and deleted, with the work item keys.
- If you learned a new API fact, add it here.
