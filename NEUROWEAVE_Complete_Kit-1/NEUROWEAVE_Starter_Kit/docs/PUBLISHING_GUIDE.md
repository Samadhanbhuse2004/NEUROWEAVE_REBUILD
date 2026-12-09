# GitHub Publishing Guide

## Recommended repository

`Samadhanbhuse2004/neuroweave-research` (public)

## Create the repository

Create a new **empty** public repository named `neuroweave-research` under the creator's GitHub account. Do not initialize it with a README, licence or `.gitignore` because this starter kit already contains a README and ignore file.

## Push from macOS Terminal / VS Code

```bash
cd /path/to/NEUROWEAVE_Starter_Kit
git init
git add .
git status --short
# Inspect the staged file list. Confirm no private data is included.
git commit -m "Initial NEUROWEAVE research scaffold"
git branch -M main
git remote add origin https://github.com/Samadhanbhuse2004/neuroweave-research.git
git push -u origin main
```

If `origin` already exists:

```bash
git remote -v
git remote set-url origin https://github.com/Samadhanbhuse2004/neuroweave-research.git
```

## VS Code interface

1. Open the extracted starter-kit folder.
2. Select Source Control.
3. Initialize Repository if Git is not initialized.
4. Review every changed/staged file.
5. Commit the staged files.
6. Use Publish Branch / Publish to GitHub after creating the empty public repository.

## Important

The currently available GitHub connection can inspect and write files to an existing repository but does not expose the create-repository administration action. A browser session with GitHub access is required to create the new remote repository. Do not publish the private medical PDF, screenshots or any identifiable health information.
