# bb-plugin-environment-twig

A BB environment provider that creates thread workspaces with [`git twig`](https://github.com/oxonium0215/git-twig) instead of `git worktree add`.

On a ReFS volume (for example a Windows Dev Drive) `git twig` builds the worktree by block-cloning tracked files, so a new thread workspace costs close to zero bytes instead of a full copy of the checkout. Where block cloning is unavailable 窶・NTFS, a missing `git-twig` binary, a filesystem Git cannot delegate on 窶・the provider falls back to a normal full copy and reports that it did.

This mirrors BB's built-in Worktree provider (same `apiVersion: 2` environment provider contract, same `git worktree` option surface); only the create and remove commands differ.

## Why

Measured on this host with `git-twig 0.9.0`:

| checkout | `git worktree add` | `git twig new` |
| --- | --- | --- |
| 1,024 MB tracked, ReFS | +864 MB written, ~14 s | ~0 MB written, ~4 s |
| 97 MB tracked, ReFS | full copy | ~0 MB written, ~2 s |

`git twig` only helps when the source repo, its Git metadata, and the destination share one clone-capable filesystem. The provider therefore puts worktrees next to the checkout, never on a different drive.

## Requirements

- BB 0.52 or newer (`bbPluginSdk` 0.6.255).
- `git twig` on `PATH` for the copy-on-write path. Without it the provider still works and creates a full copy.
- A project with a Git checkout (`projectCheckout` / `gitCheckout` requirements).

## Install

```sh
bb plugin install git:https://github.com/oxonium0215/bb-plugin-environment-twig --yes
bb environment providers          # lists "twig  Twig worktree"
```

To iterate on the source instead, install the checkout and rebuild it yourself:

```sh
cd bb-plugin-environment-twig
npm install
bb plugin build .
bb plugin install . --yes
bb plugin dev .                   # rebuild and reload on change
```

## Use

```sh
bb environment create --project <project-id> --provider twig --inputs '{"preferTwig":true}'
bb thread spawn --environment <env-id> --provider <agent-provider> ...
```

In the app, pick **Twig worktree** in the environment picker and start a thread.

### Inputs

| input | type | default | meaning |
| --- | --- | --- | --- |
| `root` | string | `<checkout>/../.bb-twig` | Folder that holds the worktrees. Must be on the same volume as the checkout for copy-on-write. |
| `base` | string | `HEAD` | Commit-ish the new branch starts from. |
| `preferTwig` | boolean | `true` | Try `git twig` first. Set `false` to force a full copy. |

Worktree paths are `<root>/<repo-name>-<environment instance key>` and branches are named by core (`bb/<title>-<threadId>`), the same convention the built-in Worktree provider uses.

## Behaviour

`create`:

1. Runs `git twig new -b <branch> <path> <base>` on the target machine.
2. If that fails 窶・no twig, unsupported filesystem, any Git refusal 窶・retries `git worktree add -b <branch> <path> <base>`, then the `-B` variant when the branch already exists.
3. Claims the folder with `context.setup(path)`, so the project's setup script runs there and BB marks the environment ready.
4. Logs which method won (`created <path> with twig|worktree on <host>`), so the fallback is never silent.

`remove`:

1. `experimental_killProcessesWithCwdUnder` stops anything still running inside the worktree (Windows keeps directories locked otherwise).
2. `git twig remove <path>`, then `git worktree remove --force <path>`.
3. Last resort: delete the folder and `git worktree prune` so the registration does not linger.

Teardown is asynchronous: `bb environment delete <id>` returns before the folder is gone. The environment disappears once cleanup completes.

## How it works

```
server.ts    registers the environment provider (apiVersion 2) and calls the host entry
host.ts      full-trust host entry on the enrolled machine; runs git without a shell
contract.ts  the typed RPC contract both halves import, so wire shapes cannot drift
```

`host.ts` runs on the machine that holds the checkout, so the git commands see the same filesystem and volume as the repo 窶・which is what makes block cloning possible in the first place.

## Limitations

- Copy-on-write depends on `git twig` and ReFS; on NTFS the provider is a plain worktree provider with extra logging.
- The provider does not implement `locate` or `restore`, so a destroyed environment is rebuilt by creating a new worktree.
- `retireGraceMs` and the warm pool are left at BB defaults.

## Development

```sh
npm run typecheck   # tsc --noEmit
npm run build       # bb plugin build 竊・dist/
bb plugin dev .     # rebuild on change and reload the plugin
```

## License

MIT
