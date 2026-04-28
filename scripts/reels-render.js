#!/usr/bin/env node

/**
 * Reels Render - Unified video rendering script
 * 
 * Usage:
 *   node reels-render.js <input-video> <captions-yaml> [options]
 * 
 * Modes:
 *   --subtitles-only    Render only TikTok-style subtitles (default)
 *   --summary-only      Render only summary phases
 *   --full              Render both subtitles AND summary in one pass
 * 
 * Examples:
 *   node reels-render.js video.mp4 captions.yaml
 *   node reels-render.js video.mp4 captions.yaml --full
 *   node reels-render.js video.mp4 captions.yaml --summary-only
 */

const fs = require('fs').promises;
const path = require('path');
const { spawn } = require('child_process');
const yaml = require('js-yaml');

const REMOTION_ROOT = path.join(__dirname, '..', 'remotion');
const TEMPLATES_DIR = path.join(__dirname, '..', 'templates');
const SRC_DIR = path.join(__dirname, '..', 'src');

// ============================================
// LIBRARY: Get video duration using Remotion media-parser
// ============================================
async function getVideoDuration(videoPath) {
  try {
    // Dynamic import for ESM module
    const { parseMedia } = await import('@remotion/media-parser');
    const { nodeReader } = await import('@remotion/media-parser/node');
    const { durationInSeconds } = await parseMedia({
      src: videoPath,
      reader: nodeReader,
      acknowledgeRemotionLicense: true,
      fields: {
        durationInSeconds: true,
      },
    });
    return durationInSeconds;
  } catch (error) {
    console.log(`Warning: Could not detect video duration: ${error.message}`);
    return null;
  }
}

// ============================================
// LIBRARY: Parse captions from YAML
// ============================================
async function parseCaptions(yamlPath) {
  const content = await fs.readFile(yamlPath, 'utf8');
  const data = yaml.load(content);
  
  if (!data.captions || !Array.isArray(data.captions)) {
    throw new Error('Invalid YAML format: expected "captions" array');
  }
  
  // Convert to Remotion Caption format
  return data.captions.map(cap => ({
    text: cap.text || '',
    startMs: cap.startMs !== undefined ? cap.startMs : (cap.time !== undefined ? cap.time * 1000 : 0),
    endMs: cap.endMs !== undefined ? cap.endMs : ((cap.time !== undefined && cap.duration !== undefined) ? (cap.time + cap.duration) * 1000 : cap.startMs + 500),
    timestampMs: cap.timestampMs !== undefined ? cap.timestampMs : ((cap.startMs + cap.endMs) / 2),
    confidence: cap.confidence !== undefined ? cap.confidence : null
  }));
}

// ============================================
// LIBRARY: Parse phases from YAML
// ============================================
function parsePhases(data) {
  if (!data.phases || !Array.isArray(data.phases)) {
    return [];
  }
  
  return data.phases.map(phase => ({
    summary: phase.summary || '',
    startTime: phase.startTime !== undefined ? phase.startTime : 0,
    endTime: phase.endTime !== undefined ? phase.endTime : 0,
    duration: phase.duration !== undefined ? phase.duration : (phase.endTime - phase.startTime)
  }));
}

// ============================================
// LIBRARY: Font discovery
// ============================================
async function findFonts(fontsDir) {
  const defaultFontsDir = path.join(__dirname, '..', 'fonts');
  const searchDirs = fontsDir ? [fontsDir] : [defaultFontsDir];
  
  const fonts = [];
  
  for (const dir of searchDirs) {
    try {
      const entries = await fs.readdir(dir, { withFileTypes: true });
      
      for (const entry of entries) {
        if (entry.isDirectory()) {
          const fontPath = path.join(dir, entry.name);
          const files = await fs.readdir(fontPath);
          const ttfFile = files.find(f => f.endsWith('.ttf') || f.endsWith('.otf'));
          
          if (ttfFile) {
            fonts.push({
              name: entry.name,
              path: path.join(fontPath, ttfFile)
            });
          }
        } else if (entry.name.endsWith('.ttf') || entry.name.endsWith('.otf')) {
          fonts.push({
            name: path.basename(entry.name, path.extname(entry.name)),
            path: path.join(dir, entry.name)
          });
        }
      }
    } catch (err) {
      console.log(`Warning: Could not read fonts from ${dir}`);
    }
  }
  
  return fonts;
}

function generateFontFaceCSS(fonts, relativePath = '') {
  return fonts.map(font => {
    const fileName = path.basename(font.path);
    const urlPath = relativePath ? `${relativePath}${fileName}` : `./fonts/${fileName}`;
    return `
@font-face {
  font-family: '${font.name}';
  src: url('${urlPath}');
  font-weight: normal;
  font-style: normal;
}`;
  }).join('\n');
}

// ============================================
// LIBRARY: Project setup
// ============================================
async function setupRemotionProject(videoSrc, mode, data, fonts, durationInSeconds) {
  // Create remotion directory structure
  await fs.mkdir(REMOTION_ROOT, { recursive: true });
  await fs.mkdir(path.join(REMOTION_ROOT, 'src'), { recursive: true });
  await fs.mkdir(path.join(REMOTION_ROOT, 'public'), { recursive: true });
  
  // Copy video to public directory
  await fs.copyFile(videoSrc, path.join(REMOTION_ROOT, 'public', 'video.mp4'));
  
  // Copy fonts to public/fonts
  const fontsDir = path.join(REMOTION_ROOT, 'public', 'fonts');
  await fs.mkdir(fontsDir, { recursive: true });
  const copiedFonts = [];
  for (const font of fonts) {
    const destPath = path.join(fontsDir, path.basename(font.path));
    await fs.copyFile(font.path, destPath);
    copiedFonts.push({
      name: font.name,
      path: destPath
    });
  }
  
  // Copy library components
  await fs.mkdir(path.join(REMOTION_ROOT, 'src', 'components'), { recursive: true });
  await fs.copyFile(
    path.join(SRC_DIR, 'components', 'TikTokSubtitles.tsx'),
    path.join(REMOTION_ROOT, 'src', 'components', 'TikTokSubtitles.tsx')
  );
  await fs.copyFile(
    path.join(SRC_DIR, 'components', 'Summary.tsx'),
    path.join(REMOTION_ROOT, 'src', 'components', 'Summary.tsx')
  );
  
  // Select template based on mode
  const defaultFont = copiedFonts.length > 0 ? copiedFonts[0].name : 'Arial, sans-serif';
  const fontFaceCSS = generateFontFaceCSS(copiedFonts, './fonts/');
  
  let templateFile, indexFile, compositionName, dataFile;
  
  if (mode === 'full') {
    // Combined mode: subtitles + summary
    templateFile = 'CombinedComposition.tsx';
    indexFile = 'index-combined.tsx';
    compositionName = 'Combined';
    dataFile = 'data.json';
    
    await fs.copyFile(
      path.join(TEMPLATES_DIR, templateFile),
      path.join(REMOTION_ROOT, 'src', 'CombinedComposition.tsx')
    );
    
    const fontPath = copiedFonts.length > 0 ? `fonts/${path.basename(copiedFonts[0].path)}` : '';
    const combinedData = {
      captions: data.captions,
      phases: data.phases,
      durationInSeconds,
      config: {
        fontFaceCSS,
        defaultFont,
        fontPath
      }
    };
    
    await fs.writeFile(
      path.join(REMOTION_ROOT, 'src', dataFile),
      JSON.stringify(combinedData, null, 2)
    );
    
  } else if (mode === 'summary-only') {
    // Summary only mode
    templateFile = 'SummaryComposition.tsx';
    indexFile = 'index-summary.tsx';
    compositionName = 'Summary';
    dataFile = 'phases.json';
    
    await fs.copyFile(
      path.join(TEMPLATES_DIR, templateFile),
      path.join(REMOTION_ROOT, 'src', 'SummaryComposition.tsx')
    );
    
    const fontPath = copiedFonts.length > 0 ? `fonts/${path.basename(copiedFonts[0].path)}` : '';
    const phasesData = {
      phases: data.phases,
      config: {
        fontFaceCSS,
        defaultFont,
        fontPath
      }
    };
    
    await fs.writeFile(
      path.join(REMOTION_ROOT, 'src', dataFile),
      JSON.stringify(phasesData, null, 2)
    );
    
  } else {
    // Subtitles only mode (default)
    templateFile = 'SubtitleComposition.tsx';
    indexFile = 'index.tsx';
    compositionName = 'Subtitles';
    dataFile = 'subtitles.json';
    
    await fs.copyFile(
      path.join(TEMPLATES_DIR, templateFile),
      path.join(REMOTION_ROOT, 'src', 'SubtitleComposition.tsx')
    );
    
    const fontPath = copiedFonts.length > 0 ? `fonts/${path.basename(copiedFonts[0].path)}` : '';
    const subtitlesData = {
      captions: data.captions,
      config: {
        fontFaceCSS,
        defaultFont,
        fontPath
      }
    };
    
    await fs.writeFile(
      path.join(REMOTION_ROOT, 'src', dataFile),
      JSON.stringify(subtitlesData, null, 2)
    );
  }
  
  // Generate dynamic index file with correct duration
  const fps = 30;
  const durationInFrames = Math.ceil(durationInSeconds * fps);
  
  // Map composition name to component file name
  const componentMap = {
    'Subtitles': 'Subtitle',
    'Summary': 'Summary',
    'Combined': 'Combined'
  };
  const componentBaseName = componentMap[compositionName];
  
  const indexContent = `import {Composition, registerRoot} from 'remotion';
import {${componentBaseName}Composition} from './${componentBaseName}Composition';

export const RemotionRoot = () => {
  return (
    <Composition
      id="${compositionName}"
      component={${componentBaseName}Composition}
      durationInFrames={${durationInFrames}}
      fps={${fps}}
      width={1080}
      height={1920}
    />
  );
};
registerRoot(RemotionRoot);
`;
  await fs.writeFile(
    path.join(REMOTION_ROOT, 'src', 'index.tsx'),
    indexContent
  );
  
  // Copy config
  await fs.copyFile(
    path.join(TEMPLATES_DIR, 'remotion.config.ts'),
    path.join(REMOTION_ROOT, 'remotion.config.ts')
  );
  
  // Write package.json
  const packageJson = {
    name: 'reels-render',
    version: '1.0.0',
    scripts: {
      render: `remotion render src/index.tsx ${compositionName} out.mp4`
    },
    dependencies: {
      '@remotion/captions': '^4.0.0',
      '@remotion/media': '^4.0.0',
      '@remotion/media-parser': '^4.0.0',
      'remotion': '^4.0.0',
      'react': '^18.0.0',
      'react-dom': '^18.0.0'
    },
    devDependencies: {
      '@remotion/cli': '^4.0.0',
      '@types/react': '^18.0.0'
    }
  };
  await fs.writeFile(
    path.join(REMOTION_ROOT, 'package.json'),
    JSON.stringify(packageJson, null, 2)
  );
  
  // Write tsconfig.json
  const tsConfig = {
    compilerOptions: {
      target: 'ES2020',
      module: 'ESNext',
      lib: ['ES2020', 'DOM'],
      jsx: 'react-jsx',
      strict: true,
      esModuleInterop: true,
      skipLibCheck: true,
      forceConsistentCasingInFileNames: true,
      moduleResolution: 'node',
      resolveJsonModule: true
    },
    include: ['src/**/*']
  };
  await fs.writeFile(
    path.join(REMOTION_ROOT, 'tsconfig.json'),
    JSON.stringify(tsConfig, null, 2)
  );
  
  return compositionName;
}

// ============================================
// LIBRARY: Video rendering
// ============================================
async function renderVideo(outputPath, compositionName) {
  console.log(`Rendering video with composition "${compositionName}"...`);
  
  return new Promise((resolve, reject) => {
    const proc = spawn('npx', [
      'remotion', 'render',
      path.join(REMOTION_ROOT, 'src', 'index.tsx'),
      compositionName,
      outputPath,
      '--overwrite'
    ], {
      cwd: REMOTION_ROOT,
      stdio: ['ignore', 'pipe', 'pipe']
    });
    
    // Filter stdout - skip verbose progress lines
    proc.stdout.on('data', (data) => {
      const lines = data.toString().split('\n');
      for (const line of lines) {
        // Skip lines like "Rendered 1234/3703, time remaining: 13s"
        if (line.match(/^Rendered \d+\/\d+/)) continue;
        // Skip empty lines
        if (line.trim() === '') continue;
        process.stdout.write(line + '\n');
      }
    });
    
    // Filter stderr - skip verbose progress lines
    proc.stderr.on('data', (data) => {
      const lines = data.toString().split('\n');
      for (const line of lines) {
        if (line.match(/^Rendered \d+\/\d+/)) continue;
        if (line.trim() === '') continue;
        process.stderr.write(line + '\n');
      }
    });
    
    proc.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`Render failed with code ${code}`));
      }
    });
    
    proc.on('error', reject);
  });
}

// ============================================
// VIDEO-SPECIFIC: Main execution
// ============================================
async function main() {
  const args = process.argv.slice(2);
  
  // Parse arguments
  const mode = args.includes('--full') ? 'full' : 
               args.includes('--summary-only') ? 'summary-only' : 
               'subtitles-only';
  
  // Remove flags from args
  const cleanArgs = args.filter(arg => !arg.startsWith('--'));
  
  if (cleanArgs.length < 2) {
    console.error('Usage: node reels-render.js <input-video> <captions-yaml> [options]');
    console.error('');
    console.error('Arguments:');
    console.error('  input-video     Path to input video file');
    console.error('  captions-yaml   Path to YAML file with captions (word-level)');
    console.error('');
    console.error('Options:');
    console.error('  --subtitles-only  Render only TikTok-style subtitles (default)');
    console.error('  --summary-only    Render only summary phases');
    console.error('  --full            Render both subtitles and summary');
    console.error('');
    console.error('Examples:');
    console.error('  node reels-render.js video.mp4 captions.yaml');
    console.error('  node reels-render.js video.mp4 captions.yaml --full');
    process.exit(1);
  }
  
  const [inputVideo, captionsYaml] = cleanArgs;
  
  // Determine output filename
  let outputVideo;
  if (mode === 'full') {
    outputVideo = inputVideo.replace(/\.[^.]+$/, '_final.mp4');
  } else if (mode === 'summary-only') {
    outputVideo = inputVideo.replace(/\.[^.]+$/, '_summary.mp4');
  } else {
    outputVideo = inputVideo.replace(/\.[^.]+$/, '_subtitled.mp4');
  }
  
  // Validate inputs
  try {
    await fs.access(inputVideo);
  } catch {
    console.error(`Error: Input video not found: ${inputVideo}`);
    process.exit(1);
  }
  
  try {
    await fs.access(captionsYaml);
  } catch {
    console.error(`Error: Captions file not found: ${captionsYaml}`);
    process.exit(1);
  }
  
  console.log('='.repeat(60));
  console.log('Reels Render - TikTok Style');
  console.log('='.repeat(60));
  console.log(`Mode: ${mode}`);
  console.log(`Input: ${inputVideo}`);
  console.log(`Captions: ${captionsYaml}`);
  console.log(`Output: ${outputVideo}`);
  console.log('='.repeat(60));
  
  try {
    // Parse captions
    console.log('\n📄 Parsing word-level captions...');
    const captionsData = yaml.load(await fs.readFile(captionsYaml, 'utf8'));
    const captions = parseCaptionsData(captionsData);
    console.log(`   ✓ Loaded ${captions.length} word tokens`);
    
    // Parse phases if available
    const phases = parsePhasesData(captionsData);
    if (phases.length > 0) {
      console.log(`   ✓ Loaded ${phases.length} phases`);
    }
    
    // Find fonts
    console.log('\n🔤 Looking for fonts...');
    const fonts = await findFonts();
    if (fonts.length > 0) {
      console.log(`   Found ${fonts.length} fonts: ${fonts.map(f => f.name).join(', ')}`);
    } else {
      console.log('   No custom fonts found, using system fonts');
    }
    
    // Get actual video duration using Remotion media-parser
    console.log('\n🎥 Getting video duration...');
    const videoDuration = await getVideoDuration(inputVideo);
    const durationInSeconds = videoDuration || 60; // fallback to 60s if detection fails
    console.log(`   ✓ Video duration: ${durationInSeconds}s`);
    
    // Setup project
    console.log('\n🔧 Setting up Remotion project...');
    const compositionName = await setupRemotionProject(
      inputVideo,
      mode,
      { captions, phases },
      fonts,
      durationInSeconds
    );
    
    // Install dependencies
    console.log('\n📦 Installing dependencies...');
    await new Promise((resolve, reject) => {
      const proc = spawn('npm', ['install'], {
        cwd: REMOTION_ROOT,
        stdio: 'inherit'
      });
      
      proc.on('close', (code) => {
        if (code === 0) {
          resolve();
        } else {
          reject(new Error(`npm install failed with code ${code}`));
        }
      });
      
      proc.on('error', reject);
    });
    
    // Render
    console.log('\n🎬 Rendering video...');
    await renderVideo(outputVideo, compositionName);
    
    console.log('\n' + '='.repeat(60));
    console.log('✅ Success!');
    console.log(`Output saved to: ${outputVideo}`);
    console.log('='.repeat(60));
    
  } catch (error) {
    console.error('\n❌ Error:', error.message);
    console.error(error.stack);
    process.exit(1);
  }
}

// Helper functions
function parseCaptionsData(data) {
  if (!data.captions || !Array.isArray(data.captions)) {
    // Try legacy format
    if (data.segments && Array.isArray(data.segments)) {
      return data.segments.map(seg => ({
        text: ' ' + (seg.text || ''),
        startMs: (seg.time || 0) * 1000,
        endMs: ((seg.time || 0) + (seg.duration || 1)) * 1000,
        timestampMs: ((seg.time || 0) + (seg.duration || 1) / 2) * 1000,
        confidence: seg.confidence || null
      }));
    }
    return [];
  }
  
  return data.captions.map(cap => ({
    text: cap.text || '',
    startMs: cap.startMs !== undefined ? cap.startMs : (cap.time !== undefined ? cap.time * 1000 : 0),
    endMs: cap.endMs !== undefined ? cap.endMs : ((cap.time !== undefined && cap.duration !== undefined) ? (cap.time + cap.duration) * 1000 : (cap.startMs || 0) + 500),
    timestampMs: cap.timestampMs !== undefined ? cap.timestampMs : (((cap.startMs || 0) + (cap.endMs || 0)) / 2),
    confidence: cap.confidence !== undefined ? cap.confidence : null
  }));
}

function parsePhasesData(data) {
  if (!data.phases || !Array.isArray(data.phases)) {
    return [];
  }
  
  return data.phases.map(phase => ({
    summary: phase.summary || '',
    startTime: phase.startTime !== undefined ? phase.startTime : 0,
    endTime: phase.endTime !== undefined ? phase.endTime : 0,
    duration: phase.duration !== undefined ? phase.duration : (phase.endTime - phase.startTime)
  }));
}

main();
