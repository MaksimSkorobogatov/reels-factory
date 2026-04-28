#!/usr/bin/env python3
"""
Транскрибация аудио через MLX Whisper
Использует официальную модель от mlx-community на HuggingFace
Выдает word-level captions формат для reels-render.js
"""

import sys
import json


def transcribe_audio(audio_path, model_name):
    try:
        import mlx_whisper

        result = mlx_whisper.transcribe(
            audio_path,
            path_or_hf_repo=model_name,
            language="ru",
            word_timestamps=True,
            verbose=False,
        )

        # Конвертируем в word-level captions формат
        captions = []
        for seg in result.get("segments", []):
            if "words" in seg and seg["words"]:
                for word in seg["words"]:
                    captions.append({
                        "text": " " + word["word"].strip(),
                        "startMs": round(word["start"] * 1000),
                        "endMs": round(word["end"] * 1000),
                        "timestampMs": round(((word["start"] + word["end"]) / 2) * 1000),
                        "confidence": round(word.get("probability", 0.9), 2),
                    })
            else:
                # Если нет word-level timestamps, используем сегмент целиком
                captions.append({
                    "text": " " + seg["text"].strip(),
                    "startMs": round(seg["start"] * 1000),
                    "endMs": round(seg["end"] * 1000),
                    "timestampMs": round(((seg["start"] + seg["end"]) / 2) * 1000),
                    "confidence": round(seg.get("avg_logprob", 0.8), 2),
                })

        output = {"captions": captions}
        print(json.dumps(output, ensure_ascii=False))
        return 0

    except ImportError:
        print(
            "Error: mlx-whisper not installed. Run: pip install mlx-whisper",
            file=sys.stderr,
        )
        return 1
    except Exception as e:
        print(f"Error: {e}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    if len(sys.argv) < 3:
        print("Usage: transcribe_mlx.py <audio_path> <model_repo_id>", file=sys.stderr)
        sys.exit(1)

    audio_path = sys.argv[1]
    model_repo_id = sys.argv[2]

    sys.exit(transcribe_audio(audio_path, model_repo_id))
