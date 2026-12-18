---
name: create-pr
description: >
  Commit staged and unstaged changes as logical, well-scoped commits and open a
  pull request. Use this skill whenever the user says "create a PR", "open a PR",
  "commit and push", "ship this", "make a pull request", "push my changes",
  "commit everything", or any variation that means "take my working-tree changes
  and get them into a pull request." Also use it when the user finishes a task and
  says something like "ok that looks good, PR it" or "send it."
---

# create-pr

Turn uncommitted working-tree changes into logical commits on a feature branch
and open a pull request to the main branch.

## Why this workflow matters

A clean commit history makes reviews faster and reverts safer. Grouping related
file changes into one commit — instead of one giant "update everything" commit —
lets reviewers understand *why* each piece changed. The commit-message format
ties every commit to a scope and intent so `git log --oneline` reads like a
changelog.

## Step-by-step workflow

### 1. Survey the working tree

```bash
git status
git diff --stat
```

Read the output carefully. Understand which files changed, what areas of the
project they belong to, and whether they represent new features or bug fixes.
If the tree is clean (nothing to commit), say so and stop.

### 2. Ensure you are on a feature branch

```bash
git branch --show-current
```

If the current branch is **master** (or **main**), create and switch to a new
feature branch before committing anything:

```bash
git checkout -b <branch-name>
```

Pick a branch name that reflects the work, e.g. `feat/members-sidebar`,
`fix/auth-redirect` or `refactor/channel-sidebar`. Use lowercase kebab-case with a `feat/`, `fix/` or `refactor/` prefix.

If already on a non-default branch, stay on it.

### 3. Group changes into logical commits

Look at every changed file and decide which ones belong together. A "logical
commit" is the smallest set of changes that makes sense on its own — for
example:

- A new API controller + its service + its DTO + its test = one commit.
- A new React component + its styles + its hook integration = one commit.
- A config change that is unrelated to the feature = its own commit.
- A migration file = its own commit (or grouped with the entity it supports).

Do **not** lump unrelated changes together, and do **not** make one commit per
file when the files are part of the same logical change.

### 4. Write commit messages

Use this exact format:

```
{type}({place}): {message}
```

- **type** — `feat` for new functionality, `fix` for bug fixes, `refactor` for code restructuring.
- **place** — the area the change lives in, matching the repo structure:
  `apps/api`, `apps/web`, `packages/contracts`, `infra`, etc. When a commit
  spans multiple areas equally, use the most prominent one or a short
  combined form like `apps/api, apps/web`.
- **message** — a short imperative description of *what* changed, not *how*.
  Start with a capital letter. No trailing period. Keep it under ~72 characters.

Examples:
```
feat(apps/api): Create GET & DELETE endpoints for guild members
feat(apps/web): Create MemberRow component
fix(apps/api): Handle missing guild gracefully in invite flow
feat(packages/contracts): Add MemberDto and GuildMemberResponse types
feat(infra): Add Redis service to compose file
refactor(apps/web): Split DatePicker into Calendar and usePopover
```

### 5. Stage and commit each group

For each logical group, stage exactly the files that belong to it and commit:

```bash
git add <file1> <file2> ...
git commit -m "{type}({place}): {message}"
```

Go in a sensible order: shared contracts before the code that uses them,
backend before frontend, migrations before entities that depend on them.

### 6. Push and open a pull request

```bash
git push -u origin <branch-name>
```

Then open a PR to the default branch using the GitHub CLI:

```bash
gh pr create --base master --head <branch-name> --title "<PR title>" --body "<PR body>"
```

- **Title**: summarise the overall change in one line, e.g.
  `feat: Guild members sidebar with API endpoints`.
- **Body**: list the commits with a short explanation of each, mention anything
  reviewers should pay attention to, and note any manual testing done.

### 7. Report back

Tell the user:
- The branch name.
- Each commit (hash + message).
- The PR URL.
- Anything that looked odd or was left out.

## Edge cases

- **Mixed feat, fix, refactor**: use the appropriate type per commit; they can coexist
  in the same PR.
- **Only one logical change**: a single commit is fine — don't split
  artificially.
- **Untracked files**: include them if they are part of the work; ask if
  ambiguous.
- **Merge conflicts**: if the feature branch is behind master, rebase or merge
  master in before pushing, and tell the user what happened.
- **Existing commits on the branch**: if the branch already has commits, only
  commit the new uncommitted changes — don't rewrite history.
