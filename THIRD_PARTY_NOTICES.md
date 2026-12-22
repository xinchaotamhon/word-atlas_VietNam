# Third-Party Notices — Tự học Tiếng Anh · Word Atlas (`tu_hoc_tieng_anh`)

Tự học Tiếng Anh · Word Atlas (`tu_hoc_tieng_anh`) code and UI design are licensed under the **MIT License** (see [LICENSE](LICENSE)), built on upstream [designfuchen/word-atlas](https://github.com/designfuchen/word-atlas) (MIT). Dataset entries, illustrations, and recordings carry [Creative Commons Attribution 4.0 International (CC BY 4.0)](CONTENT_LICENSE.md).

## Bundled Runtime Assets & Key Dependencies

| Component | Source / Pin | License | Role |
| --- | --- | --- | --- |
| **designfuchen/word-atlas** (upstream base) | MIT | MIT | Original vocabulary corpus, UI layout, illustrations & speech concept |
| **Fraunces** typeface | `@fontsource-variable/fraunces` (`^5.3.0`) | SIL Open Font License 1.1 (`OFL-1.1`) | Editorial display typography |
| **Portable UI Font & Icon Kit** (`khung/`) | `khung/NOTICE-KHUNG-GIAO-DIEN.txt` (`R3Inter`, `R3Serif`, `R3Mono`, Lucide SVGs) | `OFL-1.1` / `ISC` | Offline portable typography & monochrome UI kit |
| **Whisper Tiny EN** (`whisper-tiny.en` q8 ONNX) | `public/asr/models/whisper-tiny.en/` | Apache-2.0 | Offline in-browser speech evaluation model |
| **@huggingface/transformers** (`3.8.1`) | `public/asr/transformers.min.js` | Apache-2.0 | In-browser Transformers pipeline runner |
| **ONNX Runtime Web** (`ort-wasm-simd-threaded.jsep.*`) | `public/asr/` | MIT | WebAssembly / WebGPU inference runtime |
| **React & React DOM** (`19.2.0`) | `package.json` | MIT | Web UI framework |
| **Lucide Icons** (`lucide-react` `^0.468.0`) | `package.json` | ISC | Monochrome UI icons |
| **ts-fsrs** (`^5.4.2`) | `package.json` | MIT | FSRS spaced-repetition scheduler |
| **Trystero** (`0.27.0`) | `package.json` | MIT | Serverless P2P Arena signaling fallback |
| **Node.js / Vite / TypeScript** | Build & dev toolchain | MIT / Apache-2.0 | Compilation, bundling, and atlas checks |
| **Archival study photos `hcm-study-1.jpg`, `hcm-study-2.jpg`, `hcm-study-3.jpg`** | `hochiminh.vn` archival galleries (`Bac-Ho-viet-tho-tai-phu-CT.jpg`, `HCM-114.jpg`, `HCM-97.jpg`; resized & cropped locally to `750×500` `3:2`, no watermark) | State archival press source (no explicit `CC0`/`MIT` label — verify licence before redistribution) | Historical home-page illustration (*Bác Hồ writing & studying manuscripts*) |
