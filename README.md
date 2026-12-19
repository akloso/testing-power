# PaperFlow

PaperFlow is an account-free, browser-based PDF workspace hosted at [akloso.github.io/testing-power](https://akloso.github.io/testing-power/). The 25 baseline utilities are defined in [the tool registry](src/tools.ts). No document processing service, tracking pixels, payment, account, or database is required.

## Development

Requires Node.js 22.13+ (CI uses 24) and npm.

```sh
npm ci
npm run dev
npm run typecheck
npm run lint
npm run build
npx playwright install chromium
npm test
```

Open /testing-power/ in the dev server. Production output is dist/. The browser-ready output is published through the repository’s existing root-based Pages deployment. Commit the tested release output at the repository root alongside the source (the HTML build template is app/index.html). The PaperFlow workflow independently builds and tests source changes. Verify that the built root files match the release output before updating main. Never force-push. If necessary, revert the release commit to restore the prior version.

## Architecture and privacy

The static HTML generator emits direct routes, titles, metadata and a sitemap under /testing-power/. React loads the interactive workspace on tool pages, then loads the processing engines only as needed. PDF.js renders and extracts text, and pdf-lib writes new documents. PDF fonts, worker, CMaps and dependencies are served from the same static site. Files are held in browser memory and downloaded through temporary object URLs. GitHub Pages serves static assets and is not a processing server. Do not commit real user documents to tests.

## Limits

- PDF edits are not a substitute for certified signatures or secure redaction. Cropping changes the visible bounds, not all underlying content.
- Structure-preserving compression can return the original when no reduction is possible; raster compression can lose text, links, form fields and vector detail.
- PDF page copying is not intended to preserve document-level outlines, forms and other interactive features across all tools.
- The workspace does not edit password-protected files. OCR, high-fidelity Office conversion, and secure redaction are not part of this release.
- Text to PDF includes selected Unicode fonts, not every writing system or emoji. Text extraction requires an embedded text layer.
- Tested with Chromium and responsive browser viewports; emulator widths do not verify real-device or native Safari compatibility. Device memory limits still apply. Very large documents are rejected or may need smaller batches.
- Test files are synthesized in [the Playwright suite](tests/). The suite checks outputs using independent PDF.js rendering/text inspection, not just return codes. Automated axe checks are not WCAG certification.

## Dependencies and contributing

See package-lock.json and installed packages' LICENSE files. Key dependencies: React (MIT), Vite (MIT), pdf-lib and fontkit (MIT), PDF.js (Apache-2.0), JSZip (MIT or GPL-3.0), Lucide (ISC), Manrope and Noto Sans fonts (SIL OFL). Proprietary references were used as benchmarks, not copied. Contributions should include a test with a synthetic document and a description of any privacy, compatibility, or output behavior change. Do not add remote document processing.
