# Reels Factory - автоматическая фабрика монтажа

Платформа для автоматического создания Reels с помощью фраемворка Remotion.

## Quick start (действия по умолчанию, в случае, если пользователь запустил AI-агента в данном проекте, не попросив ничего конкретного)

1. Поискать видео (*.mp4 и *.mov) среди всех файлов проекта и дать пользователю выбрать с каким видео следует работать (если пользователь изначально не указал конкретное видео).
2. Применить к этому видео скилл `whisper-transcription`.
3. К полученным на предыдущем шаге субтитрам применить навык `subtitle-normalization`.
4. К видео и нормализованным субтитрам применить навык `subtitle-placement`.
5. Выполнить команду `open` с директорией, в котором находится готовый reels, чтобы пользователь смог ознакомиться с результатом.

## Скиллы

Используй `skill({name: "..."})` для загрузки:

- `whisper-transcription` - транскрибация аудио с word-level таймингами
- `subtitle-normalization` - исправление ошибок распознавания и генерация этапов повествования через LLM
- `video-cutting` - нарезка и склейка видео
- `subtitle-placement` - размещение TikTok-style субтитров (через reels-render.js)

## Скрипты

### reels-render.js - Единый рендеринг
Заменяет `add-subtitles.js` и `add-summary.js`:
```bash
# Полный рендер (субтитры + summary)
node scripts/reels-render.js video.mp4 subtitles.yaml --full

# Только субтитры
node scripts/reels-render.js video.mp4 subtitles.yaml

# Только summary
node scripts/reels-render.js video.mp4 subtitles.yaml --summary-only
```

## Требования

- Node.js 18+
- Python с mlx-whisper (Mac) или openai-whisper (все платформы)
- FFmpeg (встроен в Remotion)

## Промпт для автоматической обработки

```
Создай reels из video.mp4:
1. Транскрибируй с исправлением ошибок
2. Вырежи лучшие моменты
3. Добавь в видое субтитры и phases summary
4. Сохрани результат как reels.mp4
```
