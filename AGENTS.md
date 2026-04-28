# Reels Factory - автоматическая фабрика монтажа

Платформа для автоматического создания Reels с помощью фреймворка Remotion.

## Рабочий процесс (workflow) по умолчанию

При запуске агента без конкретных указаний следуй этому проверенному workflow:

### 1. Выбор видео
- Найди все видео в проекте: `*.mp4` и `*.mov`
- Если видео одно — работай с ним
- Если несколько — покажи пользователю список и дай выбрать

### 2. Подготовка шрифта
- Шрифты ищутся в папке `fonts/`
- Каждый шрифт — в **своей подпапке** с файлом `.ttf` или `.otf`
- Пример структуры:
  ```
  fonts/
    courier/
      courier.ttf
    andika/
      Andika-Bold.ttf
  ```
- Если нужен конкретный шрифт — убедись, что он единственный в `fonts/`, иначе будет использован первый по алфавиту
- **Важно**: после рендера верни остальные шрифты обратно, если делал бэкап

### 3. Транскрибация
```bash
node scripts/transcribe-mlx.js input.mp4 output_captions.yaml
```
- Использует **MLX Whisper** (быстрый вариант для Mac Apple Silicon)
- Выдаёт `captions`-формат напрямую (word-level тайминги)
- Знаки препинания сохраняются в тексте
- Если MLX недоступен, fallback на `scripts/transcribe-whisper.js`

### 4. Проверка и коррекция субтитров
- Открой `*_captions.yaml`
- Собери полный текст для проверки контекста
- Исправь явные ошибки распознавания (особенно слова с confidence < 0.8)
- **Сохраняй знаки препинания** — они важны для восприятия

### 5. Рендеринг субтитров
```bash
# Только субтитры (режим по умолчанию)
node scripts/reels-render.js video.mp4 captions.yaml

# Субтитры + summary сверху
node scripts/reels-render.js video.mp4 captions.yaml --full

# Только summary
node scripts/reels-render.js video.mp4 captions.yaml --summary-only
```

**Важные параметры в `src/components/TikTokSubtitles.tsx`:**
- `SAFE_MARGIN_BOTTOM = 380` — рамка безопасности Instagram Reels (кнопки like/comment/share)
- `SAFE_MARGIN_LEFT = 30`, `SAFE_MARGIN_RIGHT = 150` — боковые отступы
- `FONT_SIZE = 38`, `LINE_HEIGHT = 1.15`

### 6. Результат
- Выходной файл: `video_subtitled.mp4` (или `_final.mp4` для `--full`)
- Папка с результатом открывается командой `open .`

---

## Скиллы

Используй `skill({name: "..."})` для загрузки:

- `whisper-transcription` — транскрибация аудио с word-level таймингами
- `subtitle-normalization` — исправление ошибок распознавания и генерация этапов повествования через LLM
- `video-cutting` — нарезка и склейка видео
- `subtitle-placement` — размещение TikTok-style субтитров через reels-render.js

## Скрипты

### reels-render.js — Единый рендеринг
```bash
# Полный рендер (субтитры + summary)
node scripts/reels-render.js video.mp4 captions.yaml --full

# Только субтитры
node scripts/reels-render.js video.mp4 captions.yaml

# Только summary
node scripts/reels-render.js video.mp4 captions.yaml --summary-only
```

### transcribe-mlx.js — Транскрибация (Mac Apple Silicon)
```bash
node scripts/transcribe-mlx.js input.mp4 output.yaml
```
- Требует: `pip install mlx-whisper`
- Модель по умолчанию: `mlx-community/whisper-large-v3-mlx-8bit`
- Переменная окружения: `WHISPER_MODEL`

### transcribe-whisper.js — Транскрибация (универсальная)
```bash
node scripts/transcribe-whisper.js input.mp4 output.yaml
```
- Требует: `pip install openai-whisper`

## Требования

- Node.js 18+
- Python с mlx-whisper (Mac) или openai-whisper (все платформы)
- FFmpeg (встроен в Remotion)

## Промпт для автоматической обработки

```
Создай reels из video.mp4:
1. Транскрибируй с исправлением ошибок
2. Сохрани знаки препинания в субтитрах
3. Используй шрифт courier
4. Добавь субтитры в видео
5. Сохрани результат
```
