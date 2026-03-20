#!/usr/bin/env node
/**
 * Транскрибация через MLX Whisper (Python)
 * Использует официальную модель от mlx-community на HuggingFace
 * Требует: pip install mlx-whisper
 * 
 * Для загрузки модели выполните:
 *   huggingface-cli download mlx-community/whisper-large-v3-mlx-8bit
 * или
 *   hf download mlx-community/whisper-large-v3-mlx-8bit
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const { promisify } = require('util');
const yaml = require('js-yaml');

const execAsync = promisify(require('child_process').exec);

// Официальная модель от mlx-community на HuggingFace
const DEFAULT_MODEL = 'mlx-community/whisper-large-v3-mlx-8bit';
const MODEL = process.env.WHISPER_MODEL || DEFAULT_MODEL;

async function extractAudio(videoPath, audioPath) {
  console.log(`Extracting audio from ${videoPath}...`);
  const command = `ffmpeg -y -i "${videoPath}" -vn -acodec pcm_s16le -ar 16000 -ac 1 "${audioPath}"`;
  await execAsync(command);
  console.log(`Audio extracted to ${audioPath}`);
}

async function checkPythonDependencies() {
  try {
    await execAsync('python3 -c "import mlx_whisper"');
    return true;
  } catch {
    return false;
  }
}

async function transcribeWithMLX(audioPath, modelName) {
  console.log(`Transcribing with MLX Whisper...`);
  console.log(`Model: ${modelName}`);
  
  return new Promise((resolve, reject) => {
    const pythonScript = path.join(__dirname, 'transcribe_mlx.py');
    const proc = spawn('python3', [pythonScript, audioPath, modelName]);
    
    let stdout = '';
    let stderr = '';
    
    proc.stdout.on('data', (data) => {
      stdout += data.toString();
    });
    
    proc.stderr.on('data', (data) => {
      stderr += data.toString();
      if (stderr.trim()) {
        console.error(`Python: ${stderr.trim()}`);
      }
    });
    
    proc.on('close', (code) => {
      if (code === 0) {
        try {
          const segments = JSON.parse(stdout);
          resolve(segments);
        } catch (e) {
          reject(new Error(`Failed to parse Python output: ${e.message}`));
        }
      } else {
        reject(new Error(`Python process exited with code ${code}`));
      }
    });
    
    proc.on('error', (err) => {
      reject(new Error(`Failed to run Python: ${err.message}`));
    });
  });
}

async function checkModelAvailable() {
  // Проверяем, может ли mlx_whisper загрузить модель
  try {
    const result = await execAsync(`python3 -c "import mlx_whisper; mlx_whisper.load_models.load_model('${MODEL}')" 2>&1`);
    return true;
  } catch (error) {
    // Если модель не найдена, проверим есть ли она в кэше
    const cachePath = path.join(os.homedir(), '.cache/huggingface/hub', `models--${MODEL.replace('/', '--')}`);
    if (fs.existsSync(cachePath)) {
      return true;
    }
    return false;
  }
}

async function main() {
  const args = process.argv.slice(2);
  
  if (args.length < 2) {
    console.error('Usage: node transcribe-mlx.js <input-video> <output-yaml>');
    console.error('');
    console.error('Environment variables:');
    console.error(`  WHISPER_MODEL - HuggingFace model ID (default: ${DEFAULT_MODEL})`);
    console.error('');
    console.error('To download model:');
    console.error('  huggingface-cli download mlx-community/whisper-large-v3-mlx-8bit');
    process.exit(1);
  }
  
  const [inputVideo, outputYaml] = args;
  
  if (!fs.existsSync(inputVideo)) {
    console.error(`Error: Input file not found: ${inputVideo}`);
    process.exit(1);
  }
  
  // Check Python dependencies
  console.log('Checking Python dependencies...');
  const hasDeps = await checkPythonDependencies();
  if (!hasDeps) {
    console.error('Error: Python dependencies not installed');
    console.error('Install with: pip install mlx-whisper');
    process.exit(2);
  }
  
  // Check model availability
  console.log('Checking model availability...');
  const hasModel = await checkModelAvailable();
  if (!hasModel) {
    console.error(`Error: Model not found: ${MODEL}`);
    console.error('');
    console.error('Please download the model first:');
    console.error(`  huggingface-cli download ${MODEL}`);
    console.error('');
    console.error('Or install huggingface-cli:');
    console.error('  pip install huggingface-hub');
    process.exit(2);
  }
  
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'whisper-mlx-'));
  const audioPath = path.join(tempDir, 'audio.wav');
  
  try {
    // Extract audio
    await extractAudio(inputVideo, audioPath);
    
    // Transcribe
    const segments = await transcribeWithMLX(audioPath, MODEL);
    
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
