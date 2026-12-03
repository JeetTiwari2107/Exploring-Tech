# Vaanix project guide

This guide explains what the prototype does, how its parts fit together, and what is needed before a real deployment. Use only fictional sample data.

## What it is for

Vaanix is a voice-first daily-work companion concept adaptable to frontline and community workers. The current demo is specifically an Indian Anganwadi daily-entry flow: a worker can speak or type a short summary, review the fields the app recognizes, correct them, hear them read back, and save a fictional record. It is not an official Poshan Tracker integration. It does not send entries to government systems or provide medical advice.

The parser, fields, fictional roster, and database schema are India/Anganwadi-specific today. Other Asian countries, worker roles, and local reporting workflows are not implemented or validated.

Possible uses include demonstrating voice-assisted form entry, testing a multilingual interface with workers, collecting feedback on accessible form design, and evaluating whether reviewed voice entry reduces typing effort. Time savings, accuracy, and adoption have not been measured; a real pilot should measure them against a baseline.

## What happens when a record is entered

1. The worker chooses a language or leaves language on **Auto**.
2. The worker speaks a short summary when the browser supports speech recognition, or types the summary.
3. The parser extracts centre status, attendance, meals, take-home rations, and an activity from a natural summary. Child height and weight are not part of this entry.
4. The form displays editable values, asks only for missing daily fields, and flags unusually high counts. The worker remains responsible for checking them.
5. The app reads the reviewed fields back when speech synthesis is available.
6. The worker explicitly saves. With no Supabase settings, the demo stores up to ten fictional records in that browser. With Supabase configured and a signed-in user, it sends the reviewed record to that user's protected table.

The parser is deliberately small and has English plus limited Hindi/Hinglish support. Workers can speak full sentences and correct details in their own words; it does not require one exact phrase. Bengali, Tamil, and Telugu are available as interface languages but their speech-to-field parsing has not been implemented or validated. These interface languages are not a pan-Asian language claim.

## Frontend map

- `index.html` contains the accessible form, navigation, status messages, and language selector.
- `styles.css` supplies the responsive layout, touch-sized controls, focus styles, and reduced-motion behavior.
- `src/app.js` connects the form, review flow, validation messages, and save actions.
- `src/i18n.js` contains the five interface translations: Hindi, Indian English, Bengali, Tamil, and Telugu.
- `src/parser.js` turns supported English and Hindi/Hinglish phrases into candidate fields and validation warnings.
- `src/speech.js` uses browser-native speech recognition and speech synthesis when available, with typed input as fallback.
- `src/storage.js` stores demo records locally and enforces the ten-record demo limit.
- `sw.js` caches the static app shell for repeat visits where the browser permits service workers.

The app's own JavaScript has no npm install step. Its on-device speech runtime is loaded from a pinned jsDelivr URL only when voice transcription is requested; the model weights come from Hugging Face. The web files can be served by the included Nginx container or any static HTTPS host, with the CDN and model hosts allowed by Content-Security-Policy.

## Language detection and microphone processing

The microphone requests the device default input and asks the browser for noise suppression, echo cancellation, and automatic gain control when available. It records for up to 2 minutes or until the worker taps Stop. Whisper Tiny transcribes locally in a web worker; Auto mode lets it detect the spoken language from the first recording. One multilingual model serves all supported speech languages. The first use downloads about 45 MB of model weights and caches them. WebGPU is used when available, with WebAssembly as fallback; older phones may take longer.

Raw recordings are held in memory and are not uploaded. Only reviewed fields are sent to Supabase after explicit save. Noise handling is controlled by browser/device support and is not guaranteed. Transcripts are not ground truth; the worker must check every number and name. The structured parser is validated mainly for English and Hindi/Hinglish. Bengali, Tamil, and Telugu interface translations do not mean those spoken languages are validated for field parsing.

getUserMedia, MediaRecorder, audio decoding, and WebGPU support vary by browser and device. Typed entry remains available when capture, the one-time runtime/model download, or transcription fails. The runtime is Transformers.js 4.3.2; the ONNX model is Whisper Tiny, Apache-2.0. Physical Windows, macOS, iPhone/Safari, and Android/Chrome device runs were not available in this environment; test those devices before a pilot.
## Backend and security

The optional backend uses Supabase Auth and Postgres. `src/backend.js` makes HTTPS requests to Auth and PostgREST, keeps the access token in memory, omits cookies, and validates fields before sending a record. `src/config.js` holds the project URL and public/publishable key; both are blank in this repository, so cloud access is off by default.

The SQL migration in `supabase/migrations/` defines typed columns, constraints, an index, and row-level security (RLS). Authenticated users can select, insert, and delete only their own rows using `auth.uid()`. The public key is intended for a browser client, but it is safe only when table grants and RLS policies are correct. Never place a Supabase secret or service-role key in frontend code or GitHub.

The database policy tests in `supabase/tests/` cover row ownership and anonymous access. They need a local Supabase stack and were not run in this environment. Follow the README instructions to start Supabase locally and run the database tests before enabling a real cloud project. Do not run a database reset against a production project.

## Running it

For the simplest test, install Docker Desktop and run `docker compose up --build`, then open `http://localhost:8080`. A Python-only static preview and the `node --test` command are also documented in the README. The Docker container binds to loopback by default; change exposure only when you intentionally deploy it.

The checked-in `tests/fixtures/feature-corpus.json` contains 360 complete synthetic entries in English, Hinglish, and Hindi; 122 English/Hindi number-word samples; 18 partial, boundary, or adversarial inputs; 9 positive/negative meal phrases; 9 correction phrases; 129 deterministic malformed/noise inputs; and 102 transcript-script cases across the five launch languages. Separate storage tests cover local demo saves, the ten-record limit, mock offline queue, corrupted records, validation, and quota errors. Rebuild the corpus with `node tests/generate-corpus.mjs`. These cases exercise text parsing and heuristics, not real microphone recognition or translation quality.

To use your own Supabase project, apply the checked-in migration, configure only its public URL and publishable key in `src/config.js`, restrict authentication settings to your actual site, and test sign-up, verification, sign-in, save, read, and sign-out with fictional records. Keep private service keys server-side.

## Platforms and performance

This is a responsive website for desktop and mobile browsers, not four separate native apps. The layout was checked down to a 320-pixel viewport in Chromium. Physical Windows, macOS, iPhone/Safari, and Android/Chrome device runs were not available, and browser speech support differs across them. Do device checks before a public pilot. Static assets are small and compressed by Nginx; the app shell can be cached, and speech models are not bundled.

## Known limitations and safe use

- The UI has five languages, while voice parsing currently supports limited English and Hindi/Hinglish patterns.
- Auto language detection runs on the first recording, but Whisper Tiny accuracy varies by language, accent, and audio quality.
- Noise reduction depends on browser and microphone support and is not guaranteed.
- Raw voice is processed on-device. Only explicitly saved, reviewed fields are sent to Supabase.
- Supabase database integration tests still need to be run locally; this is a demo backend design, not a production security audit.
- Cloudflare Flan Scan checked the local static container's network exposure only. It did not audit the source, browser speech service, Supabase database, or a hosted deployment.
- Do not enter real child, beneficiary, health, Aadhaar, or worker data. Before any real pilot, obtain appropriate authorization, privacy and security review, native-speaker review, accessibility testing, and a data retention/deletion plan.
