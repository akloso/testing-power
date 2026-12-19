# Release validation

## Automated local Chromium checks

Run with `npm test`. The baseline tool cases use real, generated files; each test checks output rather than a success label. PDF results are parsed in the test viewer. The release suite contains 60 checks:

| Area | Coverage |
|---|---|
| Organization (10) | Merge, split, extract, remove, organize, rotate, reverse, duplicate, crop, resize |
| Conversion (7) | JPG, PNG and WebP to PDF; PDF to JPG, PNG and text; text to PDF |
| Editing (6) | Watermark, page numbers, visual signature, annotations, blank pages, metadata |
| Inspection and optimization (2) | PDF information, compression |
| Edge cases | Corrupt input, raster result and split range/interval order |
| Navigation and layout | All 25 tool URLs and reloads; 320, 390, 768 and 1440 px viewports |
| End-to-end | Real file selection and reordering to PDF download; no document upload request observed |
| Accessibility | axe scans for the homepage and merge page; keyboard focus check |

An initial 60/60 source run and 26/26 production-preview route/merge run passed on Chromium 158. Native Safari, physical iOS devices, and Microsoft Edge were not covered by those runs. Browser-engine testing and real-device testing are separate.

## Lab performance

Local production preview, Chromium 158, Lighthouse 13.9.1, simulated mobile throttling: Performance 100, Accessibility 100, Best Practices 100, SEO 100. LCP 1.57 s, CLS 0, TBT 39 ms. This is a single lab run, not field Core Web Vitals or an accessibility certification.

## Before calling a deployment verified

Check the Pages workflow, then the public homepage, direct tool routes, asset/worker requests, and actual processing and download against the live URL. Keep the source test results separate from live spot checks. See the test suite for explicit assertions and the README for unsupported workflows.
