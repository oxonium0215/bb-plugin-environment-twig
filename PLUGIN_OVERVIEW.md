Twig worktree is an environment provider for BB. A thread that uses it gets a Git worktree created with `git twig`, which shares blocks with the checkout on a ReFS volume instead of writing a second copy of the tracked files.

- Creates the worktree with `git twig new`, then falls back to `git worktree add` when twig is missing or the filesystem cannot share blocks. The environment log says which command ran.
- Keeps worktrees next to the checkout (`<checkout>/../.bb-twig` by default), because twig needs the repository, its Git metadata and the destination on one volume.
- Removes worktrees with `git twig remove`, then `git worktree remove --force`, and finally a delete plus `git worktree prune`. Processes still holding the folder are stopped first.
- Takes the same inputs as BB's built-in Worktree provider: worktree root, base commit-ish, and a switch that forces a full copy.

Needs BB 0.52 or newer and a project with a Git checkout. The copy-on-write path needs `git-twig` on `PATH` and a clone-capable volume holding the checkout and its worktrees: ReFS on Windows, where a Dev Drive is the easy way to make one, APFS on macOS, btrfs or XFS on Linux. Without that combination the provider works like the built-in one, with a full copy per worktree.

```sh
bb plugin install git:https://github.com/oxonium0215/bb-plugin-environment-twig --yes
```
