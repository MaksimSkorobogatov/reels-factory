# Reels Factory

Рабочее окружение, автоматизирующее часть работы по созданию вертикальных видео (Reels/Shorts/TikTok). Содержит скилы и скрипты, которые применяют [Remotion](https://www.remotion.dev/) и [Whisper](https://github.com/openai/whisper).

## Возможности

- **Автоматическая транскрибация** — распознавание речи с word-level таймингами через Whisper
- **Исправление ошибок** — нормализация субтитров через LLM с учётом контекста
- **TikTok-style субтитры** — pop-up эффекты с karaoke подсветкой
- **Summary фазы** — автоматическое разделение на повествовательные блоки
- **Нарезка видео** — вырезание лучших фрагментов по таймкодам

## Быстрый старт

### Требования

- Node.js 18+
- Python сmlx-whisper (Mac) или openai-whisper (все платформы)
- FFmpeg (встроен в Remotion)

### Установка

```bash
npm install
cd remotion && npm install
```

### Использование

#### Полный пайплайн (транскрибация → нормализация → рендер)

```bash
# Транскрибация видео
node scripts/transcribe-mlx.js video.mp4

# Нормализация субтитров (через AI-агента)
# Применить skill subtitle-normalization

# Рендер финального видео
node scripts/reels-render.js video.mp4 video_normalized.yaml --full
```

#### Только субтитры

```bash
node scripts/reels-render.js video.mp4 subtitles.yaml
```

#### Только summary

```bash
node scripts/reels-render.js video.mp4 subtitles.yaml --summary-only
```

#### Полный рендер (субтитры + summary)

```bash
node scripts/reels-render.js video.mp4 subtitles.yaml --full
```

## Структура проекта

```
reels-factory/
├── scripts/                 # Скрипты обработки
│   ├── reels-render.js      # Единый рендеринг через Remotion
│   ├── transcribe-mlx.js    # Транскрибация через MLX (Mac)
│   ├── transcribe-whisper.js # Транскрибация через OpenAI Whisper
│   ├── transcribe-llm.js    # Транскрибация с LLM-коррекцией
│   └── cut-video.js         # Нарезка видео по таймкодам
├── src/
│   └── components/          # React-компоненты для Remotion
│       ├── TikTokSubtitles.tsx
│       └── Summary.tsx
├── templates/               # Шаблоны композиций Remotion
│   ├── SubtitleComposition.tsx
│   ├── SummaryComposition.tsx
│   ├── CombinedComposition.tsx
│   └── remotion.config.ts
├── remotion/                # Рабочая директория Remotion (генерируется)
├── fonts/                   # Кастомные шрифты (опционально)
└── .agents/skills/          # AI-скиллы для автоматизации
    ├── whisper-transcription/
    ├── subtitle-normalization/
    ├── subtitle-placement/
    ├── video-cutting/
    └── reels-script-generation/
```

## AI-скиллы

| Скилл | Описание |
|-------|----------|
| `whisper-transcription` | Транскрибация аудио с word-level таймингами |
| `subtitle-normalization` | Исправление ошибок распознавания через LLM |
| `subtitle-placement` | Размещение TikTok-style субтитров через Remotion |
| `video-cutting` | Нарезка и склейка видео по таймкодам |
| `reels-script-generation` | Генерация сценариев для Reels |

## Формат YAML субтитров

```yaml
captions:
  - text: "Привет"
    startMs: 0
    endMs: 500
    confidence: 0.95
  - text: "мир"
    startMs: 500
    endMs: 1000
    confidence: 0.92

phases:
  - summary: "Вступление"
    startTime: 0
    endTime: 10
  - summary: "Основная часть"
    startTime: 10
    endTime: 50
```

## Скрипты

| Команда | Описание |
|---------|----------|
| `npm run render:subtitles` | Рендер субтитров через Remotion |
| `npm run render:summary` | Рендер summary через Remotion |

## Лицензии

Исходный код этого репозитория, за исключением файлов, явно упомянутых ниже, распространяется по лицензии **MIT** (см. `LICENSE` или раздел выше).

### Сторонние ресурсы (Third-party assets)

Некоторые материалы в этом репозитории имеют неизвестное происхождение или распространяются на условиях отличных от MIT лицензий. Их наличие в репозитории не означает, что вы автоматически получаете права на их использование. Перед публикацией или коммерческим использованием убедитесь, что вы обладаете соответствующими правами.

| Файл / директория | Примечание |
|---|---|
| `fonts/*` | Шрифты, находящиеся в этой директории, распространяются «как есть» (**as-is**) исключительно для удобства локального рендеринга. Их автор и точная лицензия **неизвестны**. Пользователь несёт полную ответственность за проверку прав на использование, модификацию и распространение этих шрифтов. |
| `instagram_reels_safe_zone.png` | Изображение-референс **неизвестного происхождения**, вероятно, содержит элементы интеллектуальной собственности третьих лиц (например, товарные знаки или графику интерфейса Instagram). Используйте его исключительно для локального ознакомления и адаптации рамок безопасности; для публикации замените на собственные оригинальные материалы. |

### Зависимости сторонних проектов

- [Remotion](https://github.com/remotion-dev/remotion) — лицензируется по условиям собственной лицензии (см. репозиторий Remotion).
- [OpenAI Whisper](https://github.com/openai/whisper) — распространяется под лицензией MIT.
