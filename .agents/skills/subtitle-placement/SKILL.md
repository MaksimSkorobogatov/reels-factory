---
name: subtitle-placement
description: Размещает TikTok-style субтитры с pop-up эффектом и karaoke подсветкой через Remotion
compatibility: opencode
---

## Что делает

Рендерит видео с TikTok-style субтитрами:
- **Pop-up эффект**: слова появляются с bounce-анимацией
- **Karaoke подсветка**: активное слово жёлтое (`#E5C008`), остальные белые
- **Группировка в pages**: 2-8 слов на экране, переключение каждую секунду
- **Summary этапов** сверху (опционально)

## Требования к входным данным

**Формат YAML (word-level captions):**
```yaml
captions:
  - text: " Привет"
    startMs: 500
    endMs: 800
    timestampMs: 650
    confidence: 0.95
  - text: " всем"
    startMs: 800
    endMs: 1100
    timestampMs: 950
    confidence: 0.88

phases:  # опционально
  - summary: "Вступление"
    startTime: 0
    endTime: 12.5
```

## Использование

```bash
# Полный рендер (субтитры + summary)
node scripts/reels-render.js video.mp4 captions.yaml --full

# Только субтитры
node scripts/reels-render.js video.mp4 captions.yaml

# Только summary
node scripts/reels-render.js video.mp4 captions.yaml --summary-only
```

## Компоненты

- `src/components/TikTokSubtitles.tsx` - основной компонент субтитров
- `src/components/Summary.tsx` - компонент этапов повествования
- `templates/SubtitleComposition.tsx` - композиция только субтитров
- `templates/CombinedComposition.tsx` - композиция субтитры + summary

## Параметры рендеринга

- **Размер шрифта**: 72px
- **Цвет активного**: `#E5C008` (жёлтый с glow)
- **Цвет неактивного**: белый
- **Обводка**: 2px черная
- **Safe margins**: 80px left/right, 200px bottom
- **Max words per page**: 8 (2 строки по 4 слова)
- **Switch interval**: 1000ms

## Формат выходного видео

- Разрешение: 1080x1920 (Instagram Reels)
- FPS: = FPS исходного видео
- Кодек: h264
- Выход: `[input]_final.mp4` (при --full) или `[input]_subtitled.mp4`
