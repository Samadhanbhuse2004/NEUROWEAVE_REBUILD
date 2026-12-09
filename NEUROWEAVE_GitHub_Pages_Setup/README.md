# NEUROWEAVE

**Multimodal Neuroscience Research & Evidence Intelligence Platform**  
*Connecting brain signals, medical evidence and computational intelligence.*

**Project creator:** Samadhan Bhuse  
**Current release:** Public research concept and animated web prototype

## Live website

The intended GitHub Pages URL is:

https://samadhanbhuse2004.github.io/NEUROWEAVE_Complete_Kit-1/

This URL becomes available after enabling GitHub Pages in **Settings → Pages → Build and deployment → Source → GitHub Actions** and the deployment workflow finishes successfully.

## What is NEUROWEAVE?

NEUROWEAVE is an educational and computational research project concept exploring how heterogeneous neuroscience evidence can be organised with traceable, reproducible workflows.

The current public website includes an animated research-oriented landing page, illustrative synthetic EEG/MRI visuals, project architecture concepts, team links and public dataset references.

### Planned research modules

- EEG research workflows for supported EDF/BDF recordings.
- MRI study exploration for supported DICOM/NIfTI data.
- A NeuroEvidence Graph connecting source evidence, processing, features, experiments and citations.
- Reproducible AI/ML experiments with subject-aware evaluation and leakage checks.
- Human-verified report metadata and privacy-first evidence management.

**Implementation status:** The landing page and initial engineering scaffold are available. EEG/MRI processing, report extraction, the evidence graph, authentication and model experiments are future implementation work. The current website is not a completed research platform or clinical tool.

## Technology

- Next.js 14, React 18 and TypeScript
- Static export for GitHub Pages
- Python scientific stack planned for future research services: MNE-Python, NumPy, SciPy and PyTorch

## Run locally

Requirements: Node.js 20 or later.

```bash
npm install
npm run dev
```

Open http://localhost:3000.

## Build the static website

```bash
npm run build
```

The static website is generated in the `out/` directory. GitHub Actions builds and publishes it after Pages is enabled in repository settings.

## Public research data

- [PhysioNet CHB-MIT Scalp EEG Database](https://physionet.org/content/chbmit/1.0.0/)
- [OASIS Brain Imaging](https://www.oasis-brains.org/)
- [OpenNeuro](https://openneuro.org/)

Check each dataset's licence, access terms, version and citation requirements before use.

## Privacy and medical boundary

- Never commit personal medical reports, private EEG recordings, MRI/DICOM/NIfTI files, prescriptions or identifiers.
- Use synthetic data and properly attributed public datasets in public demonstrations.
- NEUROWEAVE is an educational software research project, not a medical device. It does not diagnose, prevent or treat any medical condition.

## Team

- **Samadhan Bhuse** — Project creator; [GitHub](https://github.com/Samadhanbhuse2004) · [LinkedIn](https://in.linkedin.com/in/samadhanbhuse2004)
- **Swayam Lavange** — Team collaborator; [LinkedIn](https://in.linkedin.com/in/swayam-lavange-229415381)

Contact email addresses are not published until confirmed by their owners.
