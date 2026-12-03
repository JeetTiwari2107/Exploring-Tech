# Vaanix — Voice-First Fieldwork Companion for Community Workers across Asia

**Repository:** [JeetTiwari2107/Exploring-Tech](https://github.com/JeetTiwari2107/Exploring-Tech/tree/main/projects/Vaanix)

Vaanix is a voice-first daily-work companion concept for frontline and community workers. This working demo focuses on one Indian Anganwadi daily-entry workflow: it turns a short summary into reviewable fields, which the worker checks and corrects before saving. It has a quick local demo and an optional authenticated Supabase backend.

**The working form, parser, sample roster, and database are India/Anganwadi-specific. Other countries, sectors, and local workflows are roadmap work, not current features.** This is not an official Poshan Tracker integration. Use fictional demo records only. It does not submit government data, offer health advice, or claim measured impact.

## Try it quickly

You need Docker Desktop with Compose.

```sh
docker compose up --build
```

Open [http://localhost:3000](http://localhost:3000). Select a language, choose **Use sample sentence**, review and complete the fields, then save. Stop the app with `Ctrl+C`; run `docker compose down` to remove its container.

**No API key or account needed.** The voice model (Whisper ONNX) runs entirely in your browser. Local demo mode works without signing in. Copy `.env.example` to `.env` only if you want to use your own Supabase project.

For a quick local preview without Docker, use Python 3's built-in server:

In another terminal, start Python's built-in static server from this folder:

```sh
python -m http.server 8080 --bind 127.0.0.1
```

Open [http://127.0.0.1:8080](http://127.0.0.1:8080). The local-only mock flow and backend unit tests need no runtime packages in this repository. To run tests:

```sh
node --test
```

## Languages and devices

The current interface is available in Hindi, Indian English, Bengali, Tamil, and Telugu. These are India-focused interface languages; they do not imply speech parsing for each language. Vaanix is intended to grow through country and worker profiles across Asia, but the present app is only the India demo. It is a responsive web app for current desktop and mobile browsers, so it can be opened on Windows, macOS, iPhone, and Android without a platform-specific install.

The microphone uses the device default input through getUserMedia and records locally until the worker taps Stop or reaches the two-minute limit. Browser noise suppression, echo cancellation, and gain control are requested when available. A multilingual Whisper Tiny ONNX model then transcribes the recording on-device inside a web worker in overlapping chunks; Auto mode lets the model detect the spoken language, while a chosen language acts as a hint. Audio is not sent to a server. The first use downloads about 45 MB of model weights from Hugging Face and caches them; older phones may transcribe more slowly. The model runtime is Transformers.js 4.3.2, loaded from jsDelivr only when transcription begins. It uses WebGPU where available and falls back to WebAssembly. The parser supports a growing set of conversational English and Hindi/Hinglish wording; Bengali, Tamil, and Telugu speech can be transcribed, but their text-to-field parsing is not validated. Review every field, and type the summary if the model is unavailable. Native-speaker testing remains necessary.

The open-source runtime and model are [Transformers.js](https://github.com/huggingface/transformers.js) 4.3.2 and [Whisper Tiny ONNX](https://huggingface.co/onnx-community/whisper-tiny), based on the Apache-2.0 [OpenAI Whisper Tiny model](https://huggingface.co/openai/whisper-tiny). One multilingual model serves every language choice; changing languages does not download another model.
## Optional secure cloud backend

The cloud backend uses Supabase Auth and Postgres. The browser talks to Supabase using the project URL and a **publishable/public key**. Every data table has row-level security enabled; the `daily_entries` policies allow an authenticated user to read, insert, and delete only their own records. Access tokens stay in memory and are not written to browser storage. The app never uses a service-role/secret key.

### Local backend test

You need Docker Desktop and the [Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started). The CLI downloads and starts local service images the first time. Use the official installer for your operating system; it is not a runtime app dependency in this repository.

1. From this folder, run `supabase init` once to create the local CLI configuration. Keep the existing migration in `supabase/migrations/`.
2. Run `supabase start`.
3. Apply migrations with `supabase db reset`. This recreates the local database, so do not run it against a hosted/production project.
4. Run the database permission tests with `supabase test db`.
5. Copy the local API URL and publishable/public key from `supabase status` into `SUPABASE_URL` and `SUPABASE_PUBLIC_KEY` in `src/config.js`.
6. Start the web app at `http://127.0.0.1:8080` using Compose. Create a demo account, verify it through local Supabase mail if prompted, sign in, save a fictional entry, then sign out.
7. To stop local Supabase, run `supabase stop`.

The local app keeps the cloud connection disabled while the values in `src/config.js` are blank. Do not put a secret/service-role key in the browser. The default local app still runs without an account or cloud connection. To try the hosted free tier, create your own Supabase project and apply all migrations in timestamp order from `supabase/migrations/`. Later migrations make child growth columns optional and rename policy labels without changing their access rules. Review SQL before applying it to production. Do not share project credentials in chat or commit secret keys.

The free hosted plan can support a prototype within its quotas. Supabase currently lists two active free projects, up to 50,000 monthly active users and 500 MB database per free project, and pauses free projects after one week of inactivity. Check the [current pricing page](https://supabase.com/pricing) before a demo or deployment because quotas can change.

### Data and privacy boundary

- The default demo stores at most ten fictional entries in this browser's local storage.
- Cloud mode writes reviewed fictional entries to the signed-in account. It is separate from government systems.
- Raw voice is transcribed on-device and is not uploaded. Only the reviewed fields are sent to Supabase after explicit save. The runtime and model weights download from their pinned public hosts on first use.
- No real child, beneficiary, worker, Aadhaar, or health information should be entered. The sample roster and measurements are fabricated.
- Before real use, the project needs a privacy review, worker/centre authorization design, retention and deletion rules, security testing, and native-speaker usability testing.

## What the prototype demonstrates

- Natural speech or typed summary → editable fields → missing-field check → read-back → explicit save.
- Child height and weight are not collected; high attendance counts are flagged for review.
- Five-language interface and a typed path when speech is not supported.
- Optional user-owned cloud storage with database-enforced access controls.
- Compressed static delivery, app-shell caching, and a low-privilege Nginx container.

Intended effect: reduce typing effort and make daily work records easier to review. This has not been measured. Any pilot, in India or elsewhere in Asia, should compare entry time, correction rate, completion rate, accessibility, and worker feedback against a baseline before claiming benefits.

## Repository map

- `index.html`, `styles.css`, `src/` — web interface, parser, speech, storage, translations, optional backend.
- `supabase/migrations/` — versioned database schema and row-level security policies.
- `tests/` — parser, backend request, language, and migration-policy checks, plus a generated synthetic corpus in `tests/fixtures/feature-corpus.json`.
- `Dockerfile`, `nginx.conf`, `compose.yaml` — local web serving and container security settings.
- `SECURITY_SCAN.md` — scan scope and limits.
- `PROJECT_GUIDE.md` — user-friendly frontend, backend, feature, and limitation guide.
- `LICENSE` — MIT license for this Vaanix project directory; other repository files keep their existing license.

## Security notes

The browser is a public client. The publishable Supabase key is not a password; database policies are the access boundary. Never expose a service-role/secret key in `src/config.js`, the browser, GitHub, or a build artifact. For a hosted project, set authentication rules and allowed origins for your actual deployment, use HTTPS, and review the policies before entering any real data.

The repository's Cloudflare Flan Scan report is a limited network scan of the static web container. It does not scan the Supabase project, source code, dependencies, or public production hosting and does not certify the project as secure.

To regenerate the fictional parser and language corpus before running the tests, use:

```sh
node tests/generate-corpus.mjs
node --test
```
