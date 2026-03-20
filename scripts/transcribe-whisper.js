#!/usr/bin/env node
/**
 * Транскрибация через Whisper CLI
 * Fallback вариант, когда LM Studio недоступен
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const { exec, spawn } = require('child_process');
const { promisify } = require('util');
const yaml = require('js-yaml');

const execAsync = promisify(exec);

const WHISPER_MODEL = process.env.WHISPER_MODEL || 'small';
const CHUNK_DURATION = 30;

async function checkWhisperAvailable() {
  try {
    await execAsync('which whisper');
    return true;
  } catch {
    return false;
  }
}

async function extractAudio(videoPath, audioPath) {
  console.log(`Extracting audio from ${videoPath}...`);
  const command = `ffmpeg -y -i "${videoPath}" -vn -acodec pcm_s16le -ar 16000 -ac 1 "${audioPath}"`;
  await execAsync(command);
  console.log(`Audio extracted to ${audioPath}`);
}

async function getAudioDuration(audioPath) {
  const { stdout } = await execAsync(
    `ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 "${audioPath}"`
  );
  return parseFloat(stdout.trim());
}

async function transcribeWithWhisper(audioPath, outputDir) {
  console.log(`Transcribing with Whisper CLI (model: ${WHISPER_MODEL})...`);
  
  return new Promise((resolve, reject) => {
    const whisper = spawn('whisper', [
      audioPath,
      '--model', WHISPER_MODEL,
      '--language', 'ru',
      '--output_format', 'json',
      '--word_timestamps', 'True',
      '--output_dir', outputDir
    ], {
      stdio: 'inherit'
    });
    
    whisper.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`Whisper exited with code ${code}`));
      }
    });
    
    whisper.on('error', (err) => {
      reject(new Error(`Failed to run whisper: ${err.message}`));
    });
  });
}

function parseWhisperJson(jsonPath) {
  console.log('Parsing Whisper output...');
  
  const data = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  const segments = [];
  
  if (!data.segments) {
    throw new Error('No segments found in Whisper output');
  }
  
  for (const segment of data.segments) {
    if (!segment.words || segment.words.length === 0) {
      continue;
    }
    
    // Group words into chunks of 1-3 words
    let currentChunk = [];
    
    for (const word of segment.words) {
      currentChunk.push(word);
      
      const avgLength = currentChunk.reduce((sum, w) => sum + w.word.length, 0) / currentChunk.length;
      const targetCount = avgLength > 6 ? 1 : avgLength > 4 ? 2 : 3;
      
      if (currentChunk.length >= targetCount) {
        const text = currentChunk.map(w => w.word).join('').trim();
        const avgConfidence = currentChunk.reduce((sum, w) => sum + (w.probability || 0.9), 0) / currentChunk.length;
        const startTime = parseFloat(currentChunk[0].start.toFixed(2));
        const endTime = parseFloat(currentChunk[currentChunk.length - 1].end.toFixed(2));
        const duration = parseFloat((endTime - startTime).toFixed(2));
        
        segments.push({
          text: text,
          time: startTime,
          duration: duration,
          confidence: parseFloat(avgConfidence.toFixed(2)),
        });
        
        currentChunk = [];
      }
    }
    
    // Add remaining words in segment
    if (currentChunk.length > 0) {
      const text = currentChunk.map(w => w.word).join('').trim();
      const avgConfidence = currentChunk.reduce((sum, w) => sum + (w.probability || 0.9), 0) / currentChunk.length;
      const startTime = parseFloat(currentChunk[0].start.toFixed(2));
      const endTime = parseFloat(currentChunk[currentChunk.length - 1].end.toFixed(2));
      const duration = parseFloat((endTime - startTime).toFixed(2));
      
      segments.push({
        text: text,
        time: startTime,
        duration: duration,
        confidence: parseFloat(avgConfidence.toFixed(2)),
      });
    }
  }
  
  return segments;
}

async function main() {
  const args = process.argv.slice(2);
  
  if (args.length < 2) {
    console.error('Usage: node transcribe-whisper.js <input-video> <output-yaml>');
    process.exit(1);
  }
  
  const [inputVideo, outputYaml] = args;
  
  if (!fs.existsSync(inputVideo)) {
    console.error(`Error: Input file not found: ${inputVideo}`);
    process.exit(1);
  }
  
  // Check if whisper is available
  console.log('Checking Whisper CLI availability...');
  const isAvailable = await checkWhisperAvailable();
  if (!isAvailable) {
    console.error('Error: Whisper CLI is not installed');
    console.error('Install with: pip install openai-whisper');
    process.exit(2);
  }
  
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'whisper-cli-'));
  const audioPath = path.join(tempDir, 'audio.wav');
  
  try {
    // Extract audio
    await extractAudio(inputVideo, audioPath);
    
    // Transcribe
    await transcribeWithWhisper(audioPath, tempDir);
    
    // Find and parse the JSON output
    const baseName = path.basename(audioPath, '.wav');
    const jsonPath = path.join(tempDir, `${baseName}.json`);
    
    if (!fs.existsSync(jsonPath)) {
      // Try to find any json file
      const files = fs.readdirSync(tempDir).filter(f => f.endsWith('.json'));
      if (files.length === 0) {
        throw new Error('No JSON output file found from Whisper');
      }
    }
    
    const finalJsonPath = fs.existsSync(jsonPath) ? jsonPath : path.join(tempDir, fs.readdirSync(tempDir).find(f => f.endsWith('.json')));
    const segments = parseWhisperJson(finalJsonPath);
    
    // Save to YAML
    const yamlOutput = yaml.dump(segments, {
      lineWidth: -1,
      noRefs: true,
      quotingType: '"',
    });
    
    fs.writeFileSync(outputYaml, yamlOutput, 'utf8');
    console.log(`Transcription saved to ${outputYaml}`);
    console.log(`Total segments: ${segments.length}`);
    
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

main().catch(err => {
  console.error('Error:', err.message);
  process.exit(1);
});
