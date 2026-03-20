#!/usr/bin/env node
/**
 * Транскрибация с word-level токенами для TikTok-style субтитров
 * 
 * Usage:
 *   node transcribe-llm.js <input-video> <output-yaml> [options]
 * 
 * Options:
 *   --correct    Исправить ошибки через LLM (рекомендуется для word-level)
 *   --summary    Сгенерировать summary для видео
 *   --phases     Сгенерировать фазы
 *   --mlx        Использовать MLX (Mac Apple Silicon)
 * 
 * Environment:
 *   OPENROUTER_API_KEY - API ключ для OpenRouter
 *   LLM_MODEL - модель для коррекции (default: anthropic/claude-3.5-sonnet)
 *   WHISPER_MODEL - модель для Whisper
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const { exec, spawn } = require('child_process');
const { promisify } = require('util');
const yaml = require('js-yaml');
const https = require('https');

const execAsync = promisify(exec);

const WHISPER_MODEL = process.env.WHISPER_MODEL || 'small';
const MLX_MODEL = process.env.WHISPER_MODEL || 'mlx-community/whisper-large-v3-mlx-8bit';
const LLM_MODEL = process.env.LLM_MODEL || 'anthropic/claude-3.5-sonnet';
const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY;

// Confidence threshold for LLM correction
const LOW_CONFIDENCE_THRESHOLD = 0.75;

async function checkWhisperAvailable() {
  try {
    await execAsync('which whisper');
    return true;
  } catch {
    return false;
  }
}

async function checkMlxAvailable() {
  try {
    await execAsync('python3 -c "import mlx_whisper"');
    return true;
  } catch {
    return false;
  }
}

async function extractAudio(videoPath, audioPath) {
  console.log(`🔊 Извлечение аудио из ${path.basename(videoPath)}...`);
  const command = `ffmpeg -y -i "${videoPath}" -vn -acodec pcm_s16le -ar 16000 -ac 1 "${audioPath}" -hide_banner -loglevel error`;
  await execAsync(command);
  console.log('   ✓ Аудио извлечено');
}

async function transcribeWithWhisper(audioPath, outputDir) {
  console.log(`🎯 Транскрибация через Whisper (model: ${WHISPER_MODEL})...`);
  
  return new Promise((resolve, reject) => {
    const whisper = spawn('whisper', [
      audioPath,
      '--model', WHISPER_MODEL,
      '--language', 'ru',
      '--output_format', 'json',
      '--word_timestamps', 'True',
      '--output_dir', outputDir
    ], {
      stdio: 'pipe'
    });
    
    let stderr = '';
    
    whisper.stderr.on('data', (data) => {
      stderr += data;
      process.stdout.write(data);
    });
    
    whisper.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`Whisper exited with code ${code}: ${stderr}`));
      }
    });
    
    whisper.on('error', (err) => {
      reject(new Error(`Failed to run whisper: ${err.message}`));
    });
  });
}

async function transcribeWithMlx(audioPath, outputJson) {
  console.log(`🚀 Транскрибация через MLX (model: ${MLX_MODEL})...`);
  
  const pythonScript = `
import mlx_whisper
import json

result = mlx_whisper.transcribe(
    "${audioPath}",
    path_or_hf_repo="${MLX_MODEL}",
    language="ru",
    word_timestamps=True,
    verbose=True
)

with open("${outputJson}", "w", encoding="utf-8") as f:
    json.dump(result, f, ensure_ascii=False, indent=2)

print(f"Transcription saved to ${outputJson}")
`;
  
  return new Promise((resolve, reject) => {
    const python = spawn('python3', ['-c', pythonScript], {
      stdio: 'inherit'
    });
    
    python.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`MLX transcription failed with code ${code}`));
      }
    });
    
    python.on('error', reject);
  });
}

/**
 * Extract word-level tokens from Whisper output
 * Returns array of Caption format objects with leading space in text
 */
function parseWhisperWords(jsonPath) {
  console.log('📄 Извлечение word-level токенов...');
  
  const data = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  const words = [];
  
  if (!data.segments) {
    throw new Error('No segments found in Whisper output');
  }
  
  for (const segment of data.segments) {
    if (!segment.words || segment.words.length === 0) {
      continue;
    }
    
    for (const word of segment.words) {
      // Whisper word format: {word: "text", start: 0.5, end: 0.8, probability: 0.95}
      // Remotion Caption format: {text: " text", startMs, endMs, timestampMs, confidence}
      words.push({
        text: ' ' + word.word.trim(), // Leading space is crucial for Remotion!
        startMs: Math.round(word.start * 1000),
        endMs: Math.round(word.end * 1000),
        timestampMs: Math.round(((word.start + word.end) / 2) * 1000),
        confidence: word.probability || null
      });
    }
  }
  
  console.log(`   ✓ Распознано ${words.length} слов`);
  return words;
}

async function callLLM(messages, temperature = 0.3) {
  if (!OPENROUTER_API_KEY) {
    throw new Error('OPENROUTER_API_KEY not set');
  }
  
  return new Promise((resolve, reject) => {
    const data = JSON.stringify({
      model: LLM_MODEL,
      messages: messages,
      temperature: temperature
    });
    
    const options = {
      hostname: 'openrouter.ai',
      path: '/api/v1/chat/completions',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${OPENROUTER_API_KEY}`,
        'HTTP-Referer': 'https://reels-factory.local',
        'X-Title': 'Reels Factory Transcription'
      }
    };
    
    const req = https.request(options, (res) => {
      let responseData = '';
      
      res.on('data', (chunk) => {
        responseData += chunk;
      });
      
      res.on('end', () => {
        try {
          const parsed = JSON.parse(responseData);
          if (parsed.error) {
            reject(new Error(`LLM API error: ${parsed.error.message}`));
          } else if (parsed.choices && parsed.choices[0]) {
            resolve(parsed.choices[0].message.content.trim());
          } else {
            reject(new Error('Invalid LLM response'));
          }
        } catch (e) {
          reject(new Error(`Failed to parse LLM response: ${e.message}`));
        }
      });
    });
    
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

/**
 * Correct word-level transcription with LLM
 * Groups words into phrases for better context
 */
async function correctWordsWithLLM(words) {
  if (!OPENROUTER_API_KEY) {
    console.log('⚠️  OPENROUTER_API_KEY не установлен, пропускаем коррекцию');
    return words;
  }
  
  console.log('\n🤖 Исправление ошибок через LLM (word-level)...');
  
  // Group words into chunks of 5-8 words for context
  const CHUNK_SIZE = 6;
  const correctedWords = [...words]; // Copy to modify
  
  let correctionCount = 0;
  
  for (let i = 0; i < words.length; i += CHUNK_SIZE) {
    const chunk = words.slice(i, Math.min(i + CHUNK_SIZE, words.length));
    const chunkWords = chunk.map(w => w.text.trim()).join(' ');
    
    // Check if chunk needs correction (low confidence or suspicious words)
    const avgConfidence = chunk.reduce((sum, w) => sum + (w.confidence || 0.9), 0) / chunk.length;
    const hasLowConfidence = avgConfidence < LOW_CONFIDENCE_THRESHOLD;
    const hasLatinLetters = chunkWords.match(/[a-zA-Z]/);
    
    if (!hasLowConfidence && !hasLatinLetters) {
      process.stdout.write(`   ${Math.min(i + CHUNK_SIZE, words.length)}/${words.length}...`);
      continue;
    }
    
    // Get context (previous and next chunks)
    const prevContext = words.slice(Math.max(0, i - 5), i).map(w => w.text.trim()).join(' ');
    const nextContext = words.slice(i + chunk.length, Math.min(words.length, i + chunk.length + 5)).map(w => w.text.trim()).join(' ');
    
    const messages = [
      {
        role: 'system',
        content: 'Ты - редактор субтитров. Исправь ошибки распознавания речи. Верни ТОЛЬКО исправленный текст, разделяя слова пробелами.'
      },
      {
        role: 'user',
        content: `Исправь текст на основе контекста и исправь ошибки распознавания.

${prevContext ? `Предыдущий контекст: "${prevContext}"` : ''}
${nextContext ? `Следующий контекст: "${nextContext}"` : ''}

Текущий фрагмент (confidence: ${avgConfidence.toFixed(2)}):
"${chunkWords}"

Правила:
1. Исправь ошибки распознавания слов (особенно если confidence < 0.8)
2. Добавь правильную пунктуацию (запятые, точки)
3. Исправь разделение слитых слов
4. НЕ меняй порядок слов
5. НЕ добавляй новые слова
6. НЕ удаляй слова

Выведи ТОЛЬКО исправленный текст через пробел, столько же слов, сколько во входном фрагменте:`
      }
    ];
    
    try {
      const corrected = await callLLM(messages, 0.3);
      const correctedTextWords = corrected.split(/\s+/).filter(w => w.length > 0);
      
      // Apply corrections back to word objects
      for (let j = 0; j < chunk.length && j < correctedTextWords.length; j++) {
        const originalText = chunk[j].text.trim();
        const newText = correctedTextWords[j];
        
        if (originalText.toLowerCase() !== newText.toLowerCase()) {
          correctedWords[i + j].text = ' ' + newText;
          correctedWords[i + j].corrected = true;
          correctionCount++;
        }
      }
      
      // Small delay to avoid rate limiting
      await new Promise(resolve => setTimeout(resolve, 50));
      
    } catch (error) {
      console.warn(`\n   ⚠️  LLM correction failed for chunk: ${error.message}`);
    }
    
    process.stdout.write(`   ${Math.min(i + CHUNK_SIZE, words.length)}/${words.length}...`);
  }
  
  console.log(`\n   ✓ Исправлено ${correctionCount} слов`);
  
  return correctedWords;
}

async function generateSummary(words) {
  if (!OPENROUTER_API_KEY) {
    console.log('⚠️  OPENROUTER_API_KEY не установлен, пропускаем генерацию summary');
    return null;
  }
  
  console.log('\n📝 Генерация summary...');
  
  const fullText = words.map(w => w.text.trim()).join(' ');
  
  const messages = [
    {
      role: 'system',
      content: 'Создай краткое описание видео для Instagram Reels.'
    },
    {
      role: 'user',
      content: `Создай краткое описание видео (2-4 предложения) на основе транскрипции.

Транскрипция:
${fullText.substring(0, 2000)}

Требования:
- Цепляющее начало
- Передает суть видео
- Без приветствий и прощаний
- На русском языке
- 2-4 предложения

Выведи ТОЛЬКО описание:`
    }
  ];
  
  try {
    const summary = await callLLM(messages, 0.7);
    console.log('   ✓ Summary создано');
    return summary.trim();
  } catch (error) {
    console.warn(`   ⚠️  Summary generation failed: ${error.message}`);
    return null;
  }
}

function generatePhasesFromWords(words) {
  console.log('\n🎯 Генерация фаз...');
  
  const phases = [];
  const PHASE_DURATION_MIN = 5000; // 5 seconds in ms
  const PHASE_DURATION_MAX = 10000; // 10 seconds in ms
  
  let currentPhaseStartMs = 0;
  let currentPhaseWords = [];
  
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    currentPhaseWords.push(word.text.trim());
    
    const currentDuration = word.endMs - currentPhaseStartMs;
    const isLastWord = i === words.length - 1;
    
    if (currentDuration >= PHASE_DURATION_MIN || isLastWord) {
      const summaryWords = currentPhaseWords.slice(0, 8);
      let summary = summaryWords.join(' ');
      summary = summary.charAt(0).toUpperCase() + summary.slice(1);
      
      phases.push({
        summary: summary,
        startTime: currentPhaseStartMs / 1000,
        endTime: word.endMs / 1000,
        duration: (word.endMs - currentPhaseStartMs) / 1000
      });
      
      currentPhaseStartMs = word.endMs;
      currentPhaseWords = [];
    }
    
    if (currentDuration >= PHASE_DURATION_MAX) {
      currentPhaseStartMs = word.endMs;
      currentPhaseWords = [];
    }
  }
  
  console.log(`   ✓ Создано ${phases.length} фаз`);
  return phases;
}

async function main() {
  const args = process.argv.slice(2);
  
  // Parse flags
  const useMlx = args.includes('--mlx');
  const doCorrect = args.includes('--correct');
  const doSummary = args.includes('--summary');
  const doPhases = args.includes('--phases');
  
  // Remove flags from args
  const cleanArgs = args.filter(arg => !arg.startsWith('--'));
  
  if (cleanArgs.length < 2) {
    console.error('Usage: node transcribe-llm.js <input-video> <output-yaml> [options]');
    console.error('');
    console.error('Options:');
    console.error('  --correct    Исправить ошибки через LLM');
    console.error('  --summary    Сгенерировать summary для видео');
    console.error('  --phases     Сгенерировать фазы');
    console.error('  --mlx        Использовать MLX (Mac Apple Silicon)');
    console.error('');
    console.error('Examples:');
    console.error('  node transcribe-llm.js video.mp4 subs.yaml');
    console.error('  node transcribe-llm.js video.mp4 subs.yaml --correct --summary');
    process.exit(1);
  }
  
  const [inputVideo, outputYaml] = cleanArgs;
  
  if (!fs.existsSync(inputVideo)) {
    console.error(`❌ Ошибка: файл не найден: ${inputVideo}`);
    process.exit(1);
  }
  
  console.log('='.repeat(60));
  console.log('🎬 Reels Factory - Word-Level Transcription');
  console.log('='.repeat(60));
  console.log(`Файл: ${path.basename(inputVideo)}`);
  console.log(`Режим: ${useMlx ? 'MLX' : 'Whisper CLI'}${doCorrect ? ' + LLM correction' : ''}${doSummary ? ' + Summary' : ''}${doPhases ? ' + Phases' : ''}`);
  console.log('='.repeat(60));
  
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'transcribe-llm-'));
  const audioPath = path.join(tempDir, 'audio.wav');
  const jsonPath = path.join(tempDir, 'transcription.json');
  
  try {
    // Step 1: Extract audio
    await extractAudio(inputVideo, audioPath);
    
    // Step 2: Transcribe
    let hasMlx = false;
    if (useMlx) {
      hasMlx = await checkMlxAvailable();
      if (!hasMlx) {
        console.log('⚠️  MLX не доступен, используем Whisper CLI');
      }
    }
    
    if (useMlx && hasMlx) {
      await transcribeWithMlx(audioPath, jsonPath);
    } else {
      const hasWhisper = await checkWhisperAvailable();
      if (!hasWhisper) {
        console.error('❌ Ошибка: Whisper не установлен');
        console.error('   Установите: pip install openai-whisper');
        process.exit(2);
      }
      await transcribeWithWhisper(audioPath, tempDir);
    }
    
    // Step 3: Parse word-level transcription
    const finalJsonPath = fs.existsSync(jsonPath) ? jsonPath : 
      path.join(tempDir, fs.readdirSync(tempDir).find(f => f.endsWith('.json')));
    
    if (!fs.existsSync(finalJsonPath)) {
      throw new Error('No JSON output found from transcription');
    }
    
    let words = parseWhisperWords(finalJsonPath);
    
    // Step 4: Correct with LLM
    if (doCorrect) {
      if (!OPENROUTER_API_KEY) {
        console.log('⚠️  Для коррекции установите OPENROUTER_API_KEY');
      } else {
        words = await correctWordsWithLLM(words);
      }
    }
    
    // Step 5: Generate summary
    let summary = null;
    if (doSummary) {
      summary = await generateSummary(words);
    }
    
    // Step 6: Generate phases
    let phases = null;
    if (doPhases) {
      phases = generatePhasesFromWords(words);
    }
    
    // Step 7: Save output in Caption format
    const output = {
      captions: words.map(w => ({
        text: w.text,
        startMs: w.startMs,
        endMs: w.endMs,
        timestampMs: w.timestampMs,
        confidence: w.confidence,
        ...(w.corrected && { corrected: true })
      }))
    };
    
    if (summary) {
      output.summary = summary;
    }
    
    if (phases) {
      output.phases = phases;
    }
    
    const yamlOutput = yaml.dump(output, {
      lineWidth: -1,
      noRefs: true,
      quotingType: '"',
    });
    
    fs.writeFileSync(outputYaml, yamlOutput, 'utf8');
    
    console.log('\n' + '='.repeat(60));
    console.log('✅ Готово!');
    console.log(`📁 Сохранено: ${outputYaml}`);
    console.log(`📝 Слов: ${words.length}`);
    if (summary) console.log(`📝 Summary: ${summary.substring(0, 60)}...`);
    if (phases) console.log(`🎯 Фаз: ${phases.length}`);
    console.log('='.repeat(60));
    
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

main().catch(err => {
  console.error('\n❌ Ошибка:', err.message);
  process.exit(1);
});
