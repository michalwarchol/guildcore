---
name: refactor-frontend-component
description: >
  Refactor ONE React component in apps/web, named by the user, to improve its
  structure, readability, maintainability, and render performance without
  changing its behavior. Splits it into smaller components (each with stories
  and tests), extracts hooks, utils and types, removes unnecessary rerenders,
  and verifies with tests, type check and lint. Use this skill when the user
  says "refactor <Component>", "split up <Component>", "<Component> is too
  big", "clean up <Component>", "speed up <Component>", or points at a
  component file and asks to make it smaller, simpler or faster. Never use it
  to refactor several components or the whole codebase at once.
argument-hint: <component name or path>
---

# refactor-frontend-component

Take one large component from `apps/web` and leave it smaller, easier to read
and faster, while the application behaves exactly as before.

## Why this workflow matters

Big components are hard to review, hard to test and easy to break. When you
refactor one component at a time, each change stays small enough to review and
to revert. The rule against changing business logic is what makes a refactor
safe to merge: users see no difference, and the existing tests prove it. Every
extracted component gets stories and tests, so it can be developed and checked
in isolation from then on.

The reference for this workflow is the ChannelChat refactor (commits `e8d893b`,
`cd7e42e` and `6c9ac4c`). It extracted `MentionBar` and `RemoveMessageDialog`,
moved pure helpers into `ChannelChat.utils.ts` with tests, and split the logic
into `use-*.ts` hooks next to the component. Follow that shape.

## Step-by-step workflow

### 1. Pick exactly one target

Get the target from the skill argument or the user's message. It can be a name
(`ChannelSidebar`) or a path (`apps/web/src/components/ChannelSidebar/ChannelSidebar.tsx`).
Resolve it to one existing file:

- `apps/web/src/components/<Name>/<Name>.tsx`, or
- `apps/web/src/pages/<Name>/<Name>.tsx` (or another `.tsx` component in that
  page folder) for page components.

**If no component was given, or several were given,** ask once with
AskUserQuestion. Offer the largest candidates as options:

```bash
wc -l apps/web/src/components/*/*.tsx apps/web/src/pages/*/*.tsx \
  | grep -v -e '\.test\.' -e '\.stories\.' -e ' total$' | sort -rn | head -8
```

**If the answer still does not resolve to exactly one existing component file,**
stop. Explain why (no answer, file not found, not a React component, several
components) and finish **without changing any file**. Don't guess.

Scope rule: change only the target component, its own folder, and the new
files you carve out of it. Do not refactor other components, callers or
shared modules "while you are there". If a caller must change, for example
because of an import path, keep that change to the minimum.

### 2. Understand it and record a baseline

Read everything before editing anything:

- the component file in full, plus its `.module.scss`, `.stories.tsx`,
  `.test.tsx`, and any `*.utils.ts`, `*.types.ts` and `use-*.ts` next to it
- its callers, to learn which props are actually used:

```bash
grep -rn "from '.*/<Name>'" apps/web/src
grep -rn "from '.*/<Name>/<Name>'" apps/web/src
```

Then record the baseline:

```bash
pnpm --filter @guildcore/web test
pnpm --filter @guildcore/web exec tsc --noEmit
```

Note which tests pass. If the baseline already fails, report the failures and
ask the user whether to continue. If you go on with a red baseline, you can't
tell a regression from a failure that was already there.

If the component's existing tests cover little of what it does, first add
**characterization tests** that pin down its current behavior: what it
renders, what the user can interact with, and which callbacks fire. Run them
green against the unchanged code. They are your safety net for the steps
below.

### 3. Invariants: behavior must not change

These hold for the whole refactor:

- **Public API:** the export name, the props type and its fields, default
  values, and the import path callers use all stay the same.
- **Behavior:** rendered text, DOM structure that matters for layout and
  styles, roles and accessible names, focus handling, keyboard interaction,
  query keys, mutations, socket events, effect order and timing all stay the
  same.
- **Tests:** existing test assertions stay as they are. The only allowed test
  edits are import paths, and moving a test file along with the code it covers
  (the precedent is `first-unread.test.ts` → `ChannelChat.utils.test.ts`).
  Never weaken, skip or delete an assertion so that something passes.
- **Bugs:** if you find a bug, write it down for the final report and do not
  fix it here. A behavior change hidden in a refactor is hard to review.

### 4. Split into smaller components

Look for candidates:

- self-contained JSX blocks with their own state (a menu, a form section, a
  popover)
- list rows and list items
- dialogs, bars, toolbars, headers, empty and error states
- markup repeated in several branches

Don't over-split. A piece of about 15 lines or less, with no state of its own
and no reuse, stays inline. Every new component should have a name that
describes one job.

**Where new components live.** Every extracted component goes in its own folder
under `apps/web/src/components/`, with **all four** files:

```text
apps/web/src/components/<NewName>/
├── <NewName>.tsx
├── <NewName>.module.scss     # styles moved out of the parent, not copied
├── <NewName>.stories.tsx
└── <NewName>.test.tsx
```

Delete the moved rules from the parent's `.module.scss`. Leave no dead
classes behind.

**Component conventions** (see `MentionBar`, `RemoveEventDialog`):

```tsx
import styles from './NewName.module.scss';

export type NewNameProps = {
  // ...props
};

export function NewName({ }: NewNameProps): React.JSX.Element {
  return <div className={styles.bar}>…</div>;
}
```

- Use a named export, never a default export. Export the `<Name>Props` type
  and give the component an explicit `React.JSX.Element` return type.
- Use CSS modules and the design tokens already used in the parent
  (`var(--space-…)`, `var(--color-…)`).
- Prefer presentational children that get data and callbacks through props.
  Keep data fetching (TanStack Query) and socket logic in the parent, unless
  the child fully owns that data and nothing else reads it.
- Comments only where the code is not obvious (GUIDE.md rule). A short JSDoc
  line describing the component, as in `MentionBar`, is fine.

**Stories** (see `MentionBar.stories.tsx`):

```tsx
import type { Meta, StoryObj } from '@storybook/react-vite';
import { NewName } from './NewName';

const meta = {
  title: 'Components/NewName',
  component: NewName,
  args: { count: 1, onJump: () => undefined },
} satisfies Meta<typeof NewName>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Many: Story = { args: { count: 12 } };
```

Write one story for each meaningful state: default, empty, loading, error,
disabled, long content. `.storybook/preview.tsx` already wraps every story in
a `QueryClientProvider` and a `BrowserRouter`. If a story needs cached query
data, seed it as `ChannelChat.stories.tsx` does.

**Tests** (see `RemoveEventDialog.test.tsx`): use Vitest with Testing Library,
query by role and accessible name, and fire events with `fireEvent`. Cover
each rendered state and each callback, including disabled and pending
branches:

```tsx
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { NewName } from './NewName';

describe('NewName', () => {
  it('calls onJump when the jump button is pressed', () => {
    const onJump = vi.fn();
    render(<NewName count={2} onJump={onJump} />);
    fireEvent.click(screen.getByRole('button', { name: 'Jump to mention' }));
    expect(onJump).toHaveBeenCalledTimes(1);
  });
});
```

**Hooks.** Logic that belongs to the target component but isn't JSX (state
machines, effects, socket subscriptions, keyboard navigation) goes into
`use-<thing>.ts` files in the target's own folder, as with
`ChannelChat/use-composer.ts` and `use-read-tracking.ts`. One hook per
concern, with typed parameters and a typed return value.

### 5. Performance pass

The project does **not** use the React Compiler (`apps/web/vite.config.ts`
uses plain `@vitejs/plugin-react`), so memoization is manual. Check each item:

- **Unstable props:** inline objects, arrays and functions that are passed to
  memoized children or listed in effect or memo dependencies. Hoist them to
  module scope if they don't depend on props or state. Otherwise wrap them in
  `useMemo` / `useCallback` with correct dependencies.
- **Derived state:** a `useState` kept in sync by a `useEffect` should be
  computed during render instead, with `useMemo` only if the computation is
  expensive (filtering or sorting long lists, parsing).
- **Effects:** look for missing dependencies, overly broad ones (whole objects
  where one field would do), and effects that should be event handlers.
- **State held too high:** state that only one subtree uses, such as hover,
  open/closed or input drafts, rerenders the whole parent on every change.
  Move it into the extracted child.
- **Lists:** wrap expensive row components in `memo()`. Give them stable `key`s
  (never the array index for lists that change) and stable callbacks. Pass ids
  in, rather than creating a closure for each row.
- **Allocations on every render:** move constants, regexes, lookup tables and
  `Intl.*` formatters that don't depend on props to module scope.
- **TanStack Query:** use `select` to subscribe to only the slice the component
  needs, and don't pass whole query result objects down the tree.
- **Context:** a provider value that is a new object on every render rerenders
  every consumer. Memoize it.

Rule: memoize only where it prevents real work or a real rerender. Don't wrap
cheap values or callbacks that go only to DOM elements. Every `memo`,
`useMemo` and `useCallback` you add must have a reason you can state in the
report.

### 6. Utils and types files

- **`<Name>.utils.ts`:** pure functions moved out of the component (formatting,
  grouping, filtering, mapping API data to view data), with no React imports.
  Create it when the component holds more than trivial helper logic. Every
  exported function gets a test in `<Name>.utils.test.ts`, as in
  `ChannelChat.utils.test.ts`.
- **`<Name>.types.ts`:** create it only when the parent, its hooks and its
  children share types, or when the block of local types is large enough to
  get in the way of reading the component. An extracted component keeps its
  own `<Name>Props` type in its own file. Keep the target's exported props type
  importable from the same path as before; re-export it if you moved it.
- **Simplify while you move:** remove dead code and unused props or state,
  flatten nested conditionals with early returns, replace hand-written loops
  with clear array methods, and merge duplicated branches. Each
  simplification must keep the behavior exactly the same.

The target component should end up as composition: hooks at the top, then a
short JSX tree made of the extracted components.

### 7. Verify

Run everything from the repository root:

```bash
# Tests: everything that passed at baseline still passes, plus the new tests
pnpm --filter @guildcore/web test

# Type check
pnpm --filter @guildcore/web exec tsc --noEmit
```

Lint and format **only the changed and new files**. Paths are relative to
`apps/web`:

```bash
FILES=$(git status --porcelain --untracked-files=all -- apps/web/src \
  | awk '{print $NF}' | grep -E '\.(ts|tsx|scss)$' | sed 's#^apps/web/##')
TS_FILES=$(echo "$FILES" | grep -E '\.tsx?$')

pnpm --filter @guildcore/web exec oxlint --type-aware $TS_FILES
pnpm --filter @guildcore/web exec prettier --write $FILES
```

Fix every lint finding in the changed files. After formatting, run the tests
once more. If anything fails, fix the code while keeping the invariants from
step 3. Never change an assertion to make a check pass. If something cannot be
verified (for example, the tests can't run in this environment), say exactly
what was left unverified.

### 8. Report

Finish with a short summary:

- the target file's line count before and after
- each new component, hook, utils file and types file, with a one-line purpose
- the performance changes, and the rerender or work each one prevents
- the commands you ran and their results (test counts, tsc, lint)
- any bugs or questionable behavior you noticed and left unchanged

Do not commit. If the user wants the work committed, point them to the
`create-pr` skill, which splits it into logical commits, for example: new
components, then utils/hooks extraction, then the parent rewrite.
