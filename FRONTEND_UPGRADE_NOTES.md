# NEUROWEAVE frontend upgrade

This upgrade replaces only the Next.js homepage and global styles. It adds:
- A responsive research-platform landing page.
- CSS animations and inline SVG illustrations for a synthetic EEG trace and MRI-style axial slice.
- Clearly labelled synthetic visuals; no real patient report, EEG, MRI, name, or health data is included.
- Public dataset links and source-derived CHB-MIT / OASIS metadata.
- Project creator and collaborator profile links where publicly verified.
- Honest roadmap labels so planned modules are not presented as completed features.

## Apply the update

From the cloned repository root, extract this ZIP while preserving its folder paths. It overwrites:

`NEUROWEAVE_Starter_Kit/apps/web/src/app/page.tsx`

`NEUROWEAVE_Starter_Kit/apps/web/src/app/globals.css`

Then refresh `http://localhost:3000`. Next.js should hot-reload; if it does not, stop the dev server with Ctrl+C and restart using `npm run dev` from `NEUROWEAVE_Starter_Kit/apps/web`.

No new npm packages are required.

## Details still needed before publishing contact links

- Samadhan's preferred public contact email (or confirm that email should remain hidden).
- Swayam's GitHub profile URL and approved public email (or confirm that they should remain hidden).
- Confirm that Swayam is the intended NEUROWEAVE collaborator.

Do not place private personal medical reports or identifying details in this public repository. A later private upload workspace can handle user-controlled local files separately.
