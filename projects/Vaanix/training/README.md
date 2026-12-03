# Local Hindi speech model experiment

This folder contains a small, reproducible Whisper fine-tuning experiment using the Hindi configuration of [AI4Bharat IndicVoices](https://huggingface.co/datasets/ai4bharat/IndicVoices). The dataset is gated; accept its terms with your Hugging Face account first. Its card describes natural and spontaneous speech and lists CC BY 4.0. Follow the dataset card's attribution requirements if you reuse the samples or publish results.

## What it does

- Streams a capped number of examples from the official `train` and `valid` splits.
- Reads only the audio and `text` transcript columns; it does not save speaker, district, age, occupation, or other dataset metadata.
- Measures Whisper Tiny's Hindi word and character error rates on the held-out validation examples.
- Fine-tunes a small LoRA adapter and measures the same examples again.
- Saves audio, transcripts, model output, and metrics under `.training/`. That folder is Git-ignored and should stay local.

The default run uses 512 training examples and 64 validation examples. Treat this as an experiment, not a deployment-quality benchmark. Review the results on representative, consented Vaanix field recordings before using a model in the app.

## Windows setup

Use Python 3.10 or newer and an NVIDIA driver that supports CUDA 12.8. Create the isolated environment from the project root:

```powershell
python -m venv .training\venv
.\.training\venv\Scripts\python.exe -m pip install pip==26.3
.\.training\venv\Scripts\python.exe -m pip install torch==2.9.1 torchvision==0.24.1 torchaudio==2.9.1 --index-url https://download.pytorch.org/whl/cu128 --extra-index-url https://pypi.org/simple
.\.training\venv\Scripts\python.exe -m pip install -r training\requirements.txt
```

Create a fine-grained, read-only Hugging Face token scoped to `datasets/ai4bharat/IndicVoices`. In PowerShell, set it for the current session without adding it to the repository:

```powershell
$env:HF_TOKEN = Read-Host "Paste the read-only Hugging Face token"
```

Then run from the project root:

```powershell
.\.training\venv\Scripts\python.exe training\train_indicvoices_hindi.py
```

To change the sample cap or number of epochs:

```powershell
.\.training\venv\Scripts\python.exe training\train_indicvoices_hindi.py --train-limit 512 --valid-limit 64 --epochs 1
```

The process verifies CUDA before downloading. It prints only loss and aggregate WER/CER values, not the spoken examples or transcripts. Keep the token private and remove it from the session when done with `Remove-Item Env:HF_TOKEN`.

## Output and limits

- `.training/indicvoices-hi/`: bounded local audio/transcript sample.
- `.training/output/metrics.json`: dataset revision, sample counts, and baseline/fine-tuned WER/CER.
- `.training/output/whisper-tiny-indicvoices-hi-lora/`: adapter and processor files.

The adapter is not wired into the public site. The current site uses an ONNX browser model; deploying this result requires conversion, browser performance checks, and publishing the model artifact to a host. This experiment does not upload data or weights.
