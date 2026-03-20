#!/usr/bin/env python3
"""
Транскрибация аудио через MLX Whisper
Использует официальную модель от mlx-community на HuggingFace
"""

import sys
import json
import os


def transcribe_audio(audio_path, model_name):
    try:
        import mlx_whisper

        result = mlx_whisper.transcribe(
            audio_path,
            path_or_hf_repo=model_name,  # Используем repo_id напрямую
            language="ru",
            word_timestamps=True,
            verbose=False,
        )

        # Конвертируем в нужный формат
        segments = []
        for seg in result.get("segments", []):
            if "words" in seg and seg["words"]:
                # Группируем слова по 1-3
                current_chunk = []
                for word in seg["words"]:
                    current_chunk.append(word)

                    avg_len = sum(len(w["word"]) for w in current_chunk) / len(
                        current_chunk
                    )
                    target = 1 if avg_len > 6 else 2 if avg_len > 4 else 3

                    if len(current_chunk) >= target:
                        text = " ".join(w["word"].strip() for w in current_chunk)
                        conf = sum(
                            w.get("probability", 0.9) for w in current_chunk
                        ) / len(current_chunk)

                        segments.append(
                            {
                                "start": round(current_chunk[0]["start"], 2),
                                "end": round(current_chunk[-1]["end"], 2),
                                "text": text,
                                "confidence": round(conf, 2),
                            }
                        )
                        current_chunk = []

                # Оставшиеся слова
                if current_chunk:
                    text = " ".join(w["word"].strip() for w in current_chunk)
                    conf = sum(w.get("probability", 0.9) for w in current_chunk) / len(
                        current_chunk
                    )
                    segments.append(
                        {
                            "start": round(current_chunk[0]["start"], 2),
                            "end": round(current_chunk[-1]["end"], 2),
                            "text": text,
                            "confidence": round(conf, 2),
                        }
                    )
            else:
                # Если нет word-level timestamps
                segments.append(
                    {
                        "start": round(seg["start"], 2),
                        "end": round(seg["end"], 2),
                        "text": seg["text"].strip(),
                        "confidence": seg.get("avg_logprob", 0.8),
                    }
                )

        print(json.dumps(segments, ensure_ascii=False))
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
