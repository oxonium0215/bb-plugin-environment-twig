Twig worktree is an environment provider plugin for BB. It gives threads a Git worktree created with `git twig`, which block-clones tracked files on a ReFS volume, so a workspace costs close to zero bytes instead of a full copy of the checkout.

## Capabilities

- Registers a `twig` environment provider (`apiVersion: 2`) next to BB's built-in Worktree provider, with the same inputs surface: branch base, worktree root, and a copy-on-write toggle.
- Creates workspaces with `git twig new -b <branch> <path> <base>` on the enrolled machine, then claims the folder so BB runs the project's setup script there.
- Falls back to `git worktree add` when twig is missing or the filesystem cannot block-clone, and reports which method won in the environment log.
- Removes workspaces with `git twig remove`, `git worktree remove --force`, and a pruned last resort, stopping leftover processes inside the folder first.
- Places worktrees beside the checkout (`<checkout>/../.bb-twig` by default) so the source, its Git metadata, and the destination stay on one volume 窶・the condition `git twig` needs to share blocks.

## Requirements

- BB 0.52+ and a project with a Git checkout.
- `git-twig` on `PATH` for the copy-on-write path; without it the provider still works and copies in full.
- Copy-on-write requires ReFS (Windows Dev Drive). On NTFS the provider behaves like the built-in Worktree provider.

## Install

```sh
bb plugin install git:https://github.com/oxonium0215/bb-plugin-environment-twig --yes
bb environment providers
```
