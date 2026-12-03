"""Fine-tune Whisper Tiny with a bounded, local IndicVoices Hindi sample."""

from __future__ import annotations

import argparse
import io
import json
import os
import random
import re
import sys
import unicodedata
from pathlib import Path

import numpy as np
import soundfile as sf
import torch
import torchaudio.functional as audio_functional
from datasets import Audio, load_dataset
from huggingface_hub import HfApi
from jiwer import cer, wer
from peft import LoraConfig, get_peft_model
from torch.utils.data import DataLoader, Dataset
from transformers import WhisperForConditionalGeneration, WhisperProcessor


DATASET_ID = "ai4bharat/IndicVoices"
BASE_MODEL = "openai/whisper-tiny"
SAMPLE_RATE = 16_000
MAX_SECONDS = 30


def materialize_split(token: str, revision: str, split: str, limit: int, out_dir: Path) -> list[dict]:
    """Stream only audio and the selected transcript; ignore demographics and other fields."""
    dataset = load_dataset(
        DATASET_ID,
        "hindi",
        split=split,
        streaming=True,
        token=token,
        revision=revision,
    ).cast_column("audio_filepath", Audio(decode=False))

    split_dir = out_dir / split
    split_dir.mkdir(parents=True, exist_ok=True)
    records: list[dict] = []

    for row in dataset:
        transcript = unicodedata.normalize("NFC", str(row.get("text") or "")).strip()
        duration = float(row.get("duration") or 0)
        audio = row.get("audio_filepath") or {}
        audio_bytes = audio.get("bytes") if isinstance(audio, dict) else None
        if not transcript or not audio_bytes or not (1.0 <= duration <= MAX_SECONDS):
            continue
        if len(transcript) > 1200:
            continue

        audio_name = f"{len(records):06d}.audio"
        audio_path = split_dir / audio_name
        audio_path.write_bytes(audio_bytes)
        records.append({"audio": f"{split}/{audio_name}", "text": transcript})
        if len(records) >= limit:
            break

    if not records:
        raise RuntimeError(f"No usable examples were returned for the {split!r} split.")
    return records


class WhisperSamples(Dataset):
    def __init__(self, records: list[dict], root: Path, processor: WhisperProcessor):
        self.records = records
        self.root = root
        self.processor = processor

    def __len__(self) -> int:
        return len(self.records)

    def __getitem__(self, index: int) -> dict:
        record = self.records[index]
        audio_bytes = (self.root / record["audio"]).read_bytes()
        waveform, sample_rate = sf.read(io.BytesIO(audio_bytes), dtype="float32", always_2d=False)
        if waveform.ndim == 2:
            waveform = waveform.mean(axis=1)
        waveform = torch.from_numpy(np.asarray(waveform, dtype=np.float32))
        if sample_rate != SAMPLE_RATE:
            waveform = audio_functional.resample(waveform, sample_rate, SAMPLE_RATE)

        features = self.processor.feature_extractor(
            waveform.numpy(), sampling_rate=SAMPLE_RATE, return_tensors="pt", truncation=True
        ).input_features[0]
        labels = self.processor.tokenizer(record["text"], return_tensors="pt").input_ids[0]
        if labels.numel() > 448:
            labels = labels[:448]
        return {"input_features": features, "labels": labels}


def collate(batch: list[dict], decoder_start_token_id: int) -> dict[str, torch.Tensor]:
    features = torch.stack([item["input_features"] for item in batch])
    max_length = max(item["labels"].numel() for item in batch)
    labels = torch.full((len(batch), max_length), -100, dtype=torch.long)
    for index, item in enumerate(batch):
        row = item["labels"]
        if row.numel() and row[0].item() == decoder_start_token_id:
            row = row[1:]
        labels[index, : row.numel()] = row
    return {"input_features": features, "labels": labels}


def normalize_for_score(text: str) -> str:
    text = unicodedata.normalize("NFC", text).lower()
    text = re.sub(r"[^\w\s]", " ", text, flags=re.UNICODE)
    return " ".join(text.split())


@torch.inference_mode()
def evaluate(model, processor: WhisperProcessor, records: list[dict], root: Path, device: torch.device, max_new_tokens: int) -> dict:
    model.eval()
    references: list[str] = []
    predictions: list[str] = []
    prompt = processor.get_decoder_prompt_ids(language="hindi", task="transcribe")
    for record in records:
        example = WhisperSamples([record], root, processor)[0]
        input_features = example["input_features"].unsqueeze(0).to(device)
        generated = model.generate(
            input_features=input_features,
            forced_decoder_ids=prompt,
            max_new_tokens=max_new_tokens,
            num_beams=1,
        )
        prediction = processor.tokenizer.batch_decode(generated, skip_special_tokens=True)[0]
        references.append(normalize_for_score(record["text"]))
        predictions.append(normalize_for_score(prediction))
    return {
        "examples": len(references),
        "wer": wer(references, predictions),
        "cer": cer(references, predictions),
    }


def train(args: argparse.Namespace) -> None:
    token = os.environ.get("HF_TOKEN", "").strip()
    if not token:
        raise RuntimeError("Set HF_TOKEN to a read-only token with access to ai4bharat/IndicVoices.")
    if not torch.cuda.is_available():
        raise RuntimeError("CUDA is unavailable; this training run is configured for the 4 GB RTX 2050.")

    output_dir = Path(args.output_dir).resolve()
    data_dir = Path(args.data_dir).resolve()
    output_dir.mkdir(parents=True, exist_ok=True)
    data_dir.mkdir(parents=True, exist_ok=True)

    api = HfApi(token=token)
    revision = api.dataset_info(DATASET_ID).sha
    train_records = materialize_split(token, revision, "train", args.train_limit, data_dir)
    validation_records = materialize_split(token, revision, "valid", args.valid_limit, data_dir)
    (data_dir / "train.jsonl").write_text(
        "".join(json.dumps(item, ensure_ascii=False) + "\n" for item in train_records), encoding="utf-8"
    )
    (data_dir / "valid.jsonl").write_text(
        "".join(json.dumps(item, ensure_ascii=False) + "\n" for item in validation_records), encoding="utf-8"
    )

    random.seed(args.seed)
    torch.manual_seed(args.seed)
    device = torch.device("cuda")
    processor = WhisperProcessor.from_pretrained(args.base_model)
    model = WhisperForConditionalGeneration.from_pretrained(args.base_model).to(device)
    model.config.use_cache = False
    model.gradient_checkpointing_enable(gradient_checkpointing_kwargs={"use_reentrant": False})

    baseline = evaluate(model, processor, validation_records, data_dir, device, args.max_new_tokens)
    print(f"baseline WER={baseline['wer']:.4f} CER={baseline['cer']:.4f} n={baseline['examples']}", flush=True)

    model = get_peft_model(
        model,
        LoraConfig(
            r=8,
            lora_alpha=16,
            lora_dropout=0.05,
            target_modules=["q_proj", "v_proj"],
            bias="none",
            # Omit task_type=SEQ_2_SEQ_LM: PeftModelForSeq2SeqLM injects input_ids, which Whisper rejects.
        ),
    )
    model.print_trainable_parameters()
    model.train()

    train_data = WhisperSamples(train_records, data_dir, processor)
    loader = DataLoader(
        train_data,
        batch_size=1,
        shuffle=True,
        num_workers=0,
        collate_fn=lambda items: collate(items, model.config.decoder_start_token_id),
    )
    optimizer = torch.optim.AdamW((p for p in model.parameters() if p.requires_grad), lr=args.learning_rate)
    scaler = torch.amp.GradScaler("cuda")
    optimizer.zero_grad(set_to_none=True)
    running_loss = 0.0
    optimizer_steps = 0

    for epoch in range(args.epochs):
        for index, batch in enumerate(loader, start=1):
            inputs = batch["input_features"].to(device)
            labels = batch["labels"].to(device)
            with torch.autocast(device_type="cuda", dtype=torch.float16):
                loss = model(input_features=inputs, labels=labels).loss
                scaled_loss = loss / args.gradient_accumulation
            scaler.scale(scaled_loss).backward()
            running_loss += float(loss.detach().item())

            if index % args.gradient_accumulation == 0 or index == len(loader):
                scaler.unscale_(optimizer)
                torch.nn.utils.clip_grad_norm_((p for p in model.parameters() if p.requires_grad), 1.0)
                scaler.step(optimizer)
                scaler.update()
                optimizer.zero_grad(set_to_none=True)
                optimizer_steps += 1
                if optimizer_steps % 10 == 0:
                    print(f"epoch={epoch + 1} step={optimizer_steps} mean_loss={running_loss / index:.4f}", flush=True)

    fine_tuned = evaluate(model, processor, validation_records, data_dir, device, args.max_new_tokens)
    adapter_dir = output_dir / "whisper-tiny-indicvoices-hi-lora"
    model.save_pretrained(adapter_dir)
    processor.save_pretrained(adapter_dir)
    metrics = {
        "dataset_id": DATASET_ID,
        "dataset_revision": revision,
        "dataset_config": "hindi",
        "base_model": args.base_model,
        "training_examples": len(train_records),
        "validation_examples": len(validation_records),
        "epochs": args.epochs,
        "optimizer_steps": optimizer_steps,
        "baseline": baseline,
        "fine_tuned": fine_tuned,
        "wer_improved": fine_tuned["wer"] < baseline["wer"],
        "limitations": "Small local subset; validate on representative field recordings before deployment.",
    }
    (output_dir / "metrics.json").write_text(json.dumps(metrics, indent=2), encoding="utf-8")
    print(f"fine-tuned WER={fine_tuned['wer']:.4f} CER={fine_tuned['cer']:.4f} n={fine_tuned['examples']}", flush=True)
    print(f"wer_improved={metrics['wer_improved']}; adapter={adapter_dir}", flush=True)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--train-limit", type=int, default=512)
    parser.add_argument("--valid-limit", type=int, default=64)
    parser.add_argument("--epochs", type=int, default=1)
    parser.add_argument("--seed", type=int, default=23)
    parser.add_argument("--gradient-accumulation", type=int, default=8)
    parser.add_argument("--learning-rate", type=float, default=1e-4)
    parser.add_argument("--max-new-tokens", type=int, default=256)
    parser.add_argument("--base-model", default=BASE_MODEL)
    parser.add_argument("--data-dir", default=".training/indicvoices-hi")
    parser.add_argument("--output-dir", default=".training/output")
    args = parser.parse_args()
    if args.train_limit < 1 or args.valid_limit < 1 or args.epochs < 1 or args.gradient_accumulation < 1:
        parser.error("sample limits, epochs, and gradient accumulation must be positive")
    return args


if __name__ == "__main__":
    try:
        train(parse_args())
    except torch.cuda.OutOfMemoryError:
        print("CUDA out of memory; reduce --train-limit or retry with batch size 1 unchanged.", file=sys.stderr)
        raise
