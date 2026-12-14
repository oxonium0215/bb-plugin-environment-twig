# bb-plugin-environment-twig

An environment provider for BB that creates thread workspaces with `git twig`.

`git twig` builds a worktree by block-cloning the tracked files, so on a ReFS volume a new workspace does not write a second copy of the checkout. On NTFS, without the `git-twig` binary, or anywhere Git cannot share blocks, the provider runs `git worktree add` instead.

The provider contract is the same `apiVersion: 2` shape BB's built-in Worktree provider uses. Only the create and remove commands differ.

![The environment picker listing Project checkout, Worktree and Twig worktree, with Twig worktree selected](./assets/environment-picker.png)

## Disk cost

Measured on the machine this was built on, with `git-twig 0.9.0`, one worktree of the same commit:

| checkout | `git worktree add` | `git twig new` |
| --- | --- | --- |
| 1,024 MB tracked, ReFS | 864 MB written | no measurable write |

Twig only shares blocks when the repository, its Git metadata, and the destination sit on one clone-capable filesystem. That is why worktrees go next to the checkout (see `root` below) rather than into a central folder on another drive.

## Recommended setup

Put the project's checkout on a ReFS volume. The easiest one to make on Windows is a Dev Drive: Settings → System → Storage → Advanced storage settings → Disks & volumes → Create dev drive, or

```powershell
Format-Volume -DriveLetter G -DevDrive -FileSystem ReFS
```

The worktrees follow the checkout, since `root` defaults to `<checkout>/../.bb-twig` on the same volume.

On NTFS the provider still runs, but `git twig` delegates to `git worktree add` and every environment writes a full copy of the tracked files — the same as BB's built-in Worktree provider. If the checkout has to stay on NTFS, the built-in provider does the same job and there is no reason to install this one.

## Requirements

- BB 0.52 or newer (`bbPluginSdk` 0.6.255).
- A project with a Git checkout.
- A clone-capable volume holding the checkout, its Git metadata and the worktrees. On Windows that is ReFS (a Dev Drive); on macOS APFS; on Linux a filesystem with reflinks such as btrfs or XFS.
- `git-twig` on `PATH` for the copy-on-write path (Homebrew, Cargo or Scoop). Without it everything still works, just with a full copy.

## Install

```sh
bb plugin install git:https://github.com/oxonium0215/bb-plugin-environment-twig --yes
bb environment providers          # "twig  Twig worktree" appears in the list
```

To work on the source instead:

```sh
git clone https://github.com/oxonium0215/bb-plugin-environment-twig
cd bb-plugin-environment-twig
npm install
bb plugin build .
bb plugin install . --yes
bb plugin dev .                   # rebuild and reload on change
```

## Use

```sh
bb environment create --project <project-id> --provider twig --inputs '{"preferTwig":true}'
bb thread spawn --environment <env-id> ...
```

In the app, pick **Twig worktree** in the environment picker. Inputs are optional; the defaults create a copy-on-write worktree of `HEAD` next to the checkout.

### Inputs

| input | default | meaning |
| --- | --- | --- |
| `root` | `<checkout>/../.bb-twig` | Folder that holds the worktrees. Keep it on the checkout's own volume, otherwise twig cannot share blocks. |
| `base` | `HEAD` | Commit-ish the new branch starts from. |
| `preferTwig` | `true` | `false` forces a full `git worktree add` copy. |

Worktrees are created at `<root>/<repo-name>-<environment instance key>`. Branch names come from BB core (`bb/<title>-<threadId>`), the same as the built-in provider.

## What create and remove do

`create`:

1. `git twig new -b <branch> <path> <base>` on the target machine.
2. On any failure — twig missing, Git refusing, filesystem without clone support — `git worktree add -b <branch> <path> <base>`, then the `-B` form when the branch already exists.
3. `context.setup(path)` claims the folder, so the project's setup script runs there and BB marks the environment ready.
4. The plugin log records which command won: `created <path> with twig|worktree on <host>`.

`remove`:

1. `experimental_killProcessesWithCwdUnder` stops anything still running inside the folder. Windows keeps the directory locked otherwise.
2. `git twig remove <path>`, then `git worktree remove --force <path>`.
3. If both fail, delete the folder and run `git worktree prune`.

Teardown runs in the background. `bb environment delete <id>` returns first; the folder disappears a few seconds later.

## Layout

```
server.ts    registers the provider and calls the host entry
host.ts      host entry that runs git on the enrolled machine, without a shell
contract.ts  the RPC contract both halves import
```

Git runs on the machine that holds the checkout, so the commands see the same volume as the repository.

## Not implemented

- No `locate`, so joining an existing worktree means pointing the thread at that environment.
- No `restore`, so a destroyed environment is rebuilt as a new worktree.
- `retireGraceMs` and the warm worktree pool keep BB's defaults.

## Development

```sh
npm run typecheck   # tsc --noEmit
npm run build       # bb plugin build → dist/
bb plugin publish . --check
```

## License

MIT
