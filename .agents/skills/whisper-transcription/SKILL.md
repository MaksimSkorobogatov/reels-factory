---
name: whisper-transcription
description: Транскрибирует аудио из видео файла в YAML с субтитрами с временными метками и confidence score
compatibility: opencode
---

# Skill: whisper-transcription

## Что делает
Транскрибирует аудио из видео файла и создаёт YAML файл субтитров с временными метками и confidence score.

## Два варианта использования

### Вариант 1: MLX Whisper (рекомендуется для Mac Apple Silicon)
Самый быстрый вариант на Apple Silicon. Использует официальную модель от mlx-community.
```bash
node scripts/transcribe-mlx.js <input-video> <output-yaml>
```

**Требования:**
```bash
# Python зависимости
pip install mlx-whisper

# Загрузка модели
huggingface-cli download mlx-community/whisper-large-v3-mlx-8bit

# Или если нет huggingface-cli:
pip install huggingface-hub
hf download mlx-community/whisper-large-v3-mlx-8bit
```

**Преимущества:**
- ⚡ Очень быстрый: 10 секунд аудио за ~0.1 секунды (701 frames/s)
- Использует MLX (Apple Silicon GPU/Neural Engine)
- Официальная модель от mlx-community на HuggingFace
- 8-bit квантизация (меньше использует память)

### Вариант 2: Whisper CLI
Универсальный вариант, работает на всех платформах.
```bash
node scripts/transcribe-whisper.js <input-video> <output-yaml>
```

**Требования:**
```bash
pip install openai-whisper
```

## Переменные окружения
- `WHISPER_MODEL` - HuggingFace model ID для MLX (по умолчанию: mlx-community/whisper-large-v3-mlx-8bit)
- `WHISPER_MODEL` - модель для Whisper CLI (по умолчанию: small)

## Выходной формат YAML
```yaml
- start: 0.00
  end: 1.52
  text: "привет мир"
  confidence: 0.95
- start: 1.52
  end: 3.20
  text: "как дела"
  confidence: 0.88
```

## Формат сегментов
- `start` - время начала сегмента в секундах (float)
- `end` - время окончания сегмента в секундах (float)
- `text` - текст субтитра
- `confidence` - вероятность правильного распознавания (0.0 - 1.0)

## Автоматический fallback
```bash
# Пробуем MLX (быстрый), если не сработает - используем Whisper CLI
node scripts/transcribe-mlx.js input.mp4 subtitles.yaml || \
  node scripts/transcribe-whisper.js input.mp4 subtitles.yaml
```

## Установка зависимостей

### Для MLX варианта (Mac Apple Silicon):
```bash
# Python
pip install mlx-whisper huggingface-hub

# Загрузка модели
huggingface-cli download mlx-community/whisper-large-v3-mlx-8bit

# Node.js
npm install js-yaml
```

### Для Whisper CLI (все платформы):
```bash
# Python
pip install openai-whisper

# Node.js
npm install js-yaml
```

## Как работает
1. Извлекает аудио из видео используя ffmpeg
2. Обрабатывает аудио выбранным методом:
   - MLX: прямой запуск модели через Python (mlx_whisper)
   - Whisper CLI: вызов whisper командой
3. Группирует слова в сегменты по 1-3 слова
4. Сохраняет результат в YAML

## Исправление ошибок распознавания

За это отвечает скилл `subtitle-normalization`.

## Рекомендации
- **Для Mac (Apple Silicon)**: обязательно используйте MLX вариант - он в 10+ раз быстрее
- **Для других платформ**: используйте Whisper CLI
- **Для максимального качества**: используйте transcribe-llm.js с флагом --correct
- Убедитесь что ffmpeg установлен в системе
- Для русского языка рекомендуется модель large-v3 или large-v3-turbo
- Модель будет автоматически скачана при первом запуске (требуется интернет)
