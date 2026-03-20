---
name: video-cutting
description: Нарезает видео по временным меткам, склеивает фрагменты и пересобирает субтитры с исправлением ошибок
compatibility: opencode
---

## Что делает
- Нарезает видео по указанным временным меткам
- Склеивает фрагменты в единое reels-видео
- Пересобирает субтитры с пересчётом временных меток
- Исправляет ошибки распознавания на основе confidence score

## Использование
```bash
node scripts/cut-video.js <input-video> <subtitles-yaml> <intervals-json> <output-video> <output-yaml>
```

## Параметры
- `<input-video>` - Путь к исходному видеофайлу
- `<subtitles-yaml>` - Путь к YAML файлу с субтитрами
- `<intervals-json>` - JSON массив интервалов в формате `[[start1,end1],[start2,end2],...]`
- `<output-video>` - Путь для сохранения итогового видео
- `<output-yaml>` - Путь для сохранения итоговых субтитров

## Формат intervals-json
```json
[[10, 25], [45, 60], [120, 135]]
```

Каждый интервал - это пара чисел [начало, конец] в секундах от начала видео.

## Формат YAML субтитров (входной и выходной)
```yaml
- start: 0.00
  end: 1.52
  text: "Текст субтитра"
  confidence: 0.95
- start: 1.52
  end: 3.20
  text: "Следующий текст"
  confidence: 0.88
```

## Алгоритм исправления ошибок
- Удаляет сегменты с confidence < 0.6
- Объединяет короткие сегменты (< 0.5 сек) с соседними
- Удаляет дублирующиеся слова на границах сегментов
- Пересчитывает временные метки относительно нового видео

## Требования
- Node.js 16+
- ffmpeg (через npx remotion ffmpeg)
- js-yaml: `npm install js-yaml`

## Примеры

### Базовый пример
```bash
node scripts/cut-video.js input.mp4 subtitles.yaml "[[10,25],[45,60]]" output.mp4 output.yaml
```

### Нарезка одного фрагмента
```bash
node scripts/cut-video.js input.mp4 subtitles.yaml "[[120,180]]" reel.mp4 reel.yaml
```

### Нарезка нескольких фрагментов
```bash
node scripts/cut-video.js input.mp4 subtitles.yaml "[[0,15],[30,45],[90,105],[180,195]]" reel.mp4 reel.yaml
```

## Примечания
- Временные интервалы указываются в секундах
- Скрипт автоматически очищает временные файлы после работы
- Итоговое видео перекодируется с libx264 и aac аудио
- Для склейки используется concat demuxer ffmpeg