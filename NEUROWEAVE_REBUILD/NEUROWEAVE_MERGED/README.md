# NEUROWEAVE — merged static demo

This package combines the visual research-platform direction with the browser-side tools from the single-file prototype.

## Run locally

Open `index.html` in a modern browser, or from this directory run:

```bash
python3 -m http.server 8000
```

Then visit http://localhost:8000.

## Included
- Responsive research-platform landing page and workspace
- Synthetic EEG signal generator and relative band-power demonstration
- Editable blood reference interval checker
- Local JPG/PNG image preview with brightness, contrast, zoom and invert
- Browser-local event diary with CSV export
- Seizure first-aid awareness section
- Team, projects and engineering roadmap

## Important limitations
- Educational prototype only; not a medical device and not for diagnosis or treatment.
- EEG is synthetic, not recorded patient data.
- Blood ranges are illustrative and must be replaced with the user's laboratory intervals.
- MRI viewer supports JPG/PNG previews only; no DICOM/NIfTI processing.
- Diary uses browser localStorage, which is not encrypted. Do not enter identifiable medical information on a shared device.
- Login, encrypted vault, server-side processing, EDF/BDF, DICOM/NIfTI and AI/ML pipelines are roadmap items, not implemented features.

## Publish with GitHub Pages
Upload `index.html` to the root of a public repository, then enable Settings → Pages → Deploy from a branch → `main` → `/ (root)`.
