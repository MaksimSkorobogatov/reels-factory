const yaml = require('js-yaml');
const fs = require('fs/promises');
const path = require('path');
const { spawn } = require('child_process');
const os = require('os');

/**
 * Execute a command and return a promise
 * @param {string} command - Command to execute
 * @param {string[]} args - Command arguments
 * @returns {Promise<void>}
 */
function execCommand(command, args) {
  return new Promise((resolve, reject) => {
    console.log(`Running: ${command} ${args.join(' ')}`);
    const child = spawn(command, args, { stdio: 'inherit' });
    
    child.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`Command failed with exit code ${code}`));
      }
    });
    
    child.on('error', (err) => {
      reject(err);
    });
  });
}

/**
 * Parse time string to seconds
 * @param {string} time - Time string in format HH:MM:SS.mmm or SS.mmm
 * @returns {number}
 */
function parseTimeToSeconds(time) {
  if (typeof time === 'number') return time;
  
  const parts = time.split(':');
  if (parts.length === 3) {
    const [hours, minutes, seconds] = parts;
    return parseInt(hours) * 3600 + parseInt(minutes) * 60 + parseFloat(seconds);
  } else if (parts.length === 2) {
    const [minutes, seconds] = parts;
    return parseInt(minutes) * 60 + parseFloat(seconds);
  } else {
    return parseFloat(parts[0]);
  }
}

/**
 * Format seconds to time string
 * @param {number} seconds
 * @returns {string}
 */
function formatTime(seconds) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  const ms = Math.floor((seconds % 1) * 1000);
  
  if (hours > 0) {
    return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}.${ms.toString().padStart(3, '0')}`;
  }
  return `${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}.${ms.toString().padStart(3, '0')}`;
}

/**
 * Read and parse YAML file
 * @param {string} filePath
 * @returns {Promise<any>}
 */
async function readYaml(filePath) {
  const content = await fs.readFile(filePath, 'utf8');
  return yaml.load(content);
}

/**
 * Write YAML file
 * @param {string} filePath
 * @param {any} data
 */
async function writeYaml(filePath, data) {
  const content = yaml.dump(data, {
    indent: 2,
    lineWidth: -1,
    noRefs: true
  });
  await fs.writeFile(filePath, content, 'utf8');
}

/**
 * Filter and process subtitles based on intervals
 * @param {Array} subtitles - Array of subtitle segments
 * @param {Array} intervals - Array of [start, end] intervals in seconds
 * @returns {Object} - { segments: Array, totalDuration: number }
 */
function processSubtitles(subtitles, intervals) {
  const processedSegments = [];
  let currentTimeOffset = 0;
  
  for (const [intervalStart, intervalEnd] of intervals) {
    const intervalDuration = intervalEnd - intervalStart;
    
    // Filter segments within this interval
    const segmentsInInterval = subtitles.filter(seg => {
      const segStart = parseTimeToSeconds(seg.start);
      const segEnd = parseTimeToSeconds(seg.end);
      return segStart >= intervalStart && segEnd <= intervalEnd;
    });
    
    // Process segments
    for (const seg of segmentsInInterval) {
      // Skip low confidence segments
      if (seg.confidence !== undefined && seg.confidence < 0.6) {
        console.log(`Skipping low confidence segment: "${seg.text}" (confidence: ${seg.confidence})`);
        continue;
      }
      
      const segStart = parseTimeToSeconds(seg.start);
      const segEnd = parseTimeToSeconds(seg.end);
      const segDuration = segEnd - segStart;
      
      // Skip very short segments (less than 0.5s)
      if (segDuration < 0.5) {
        // Try to merge with previous segment
        if (processedSegments.length > 0) {
          const lastSeg = processedSegments[processedSegments.length - 1];
          const lastEnd = parseTimeToSeconds(lastSeg.end);
          const gap = segStart - lastEnd;
          
          // If gap is small, merge
          if (gap < 1.0) {
            lastSeg.end = formatTime(parseTimeToSeconds(lastSeg.end) + segDuration);
            if (!lastSeg.text.endsWith(seg.text)) {
              lastSeg.text += ' ' + seg.text;
            }
            continue;
          }
        }
      }
      
      // Calculate new timestamps
      const newStart = currentTimeOffset + (segStart - intervalStart);
      const newEnd = currentTimeOffset + (segEnd - intervalStart);
      
      // Check for duplicate words
      let text = seg.text;
      if (processedSegments.length > 0) {
        const lastSeg = processedSegments[processedSegments.length - 1];
        const lastWords = lastSeg.text.split(/\s+/);
        const currentWords = text.split(/\s+/);
        
        // Remove duplicate words at the beginning
        while (currentWords.length > 0 && 
               lastWords.length > 0 && 
               currentWords[0].toLowerCase() === lastWords[lastWords.length - 1].toLowerCase()) {
          currentWords.shift();
        }
        
        if (currentWords.length > 0) {
          text = currentWords.join(' ');
        }
      }
      
      processedSegments.push({
        ...seg,
        start: formatTime(newStart),
        end: formatTime(newEnd),
        text: text.trim()
      });
    }
    
    currentTimeOffset += intervalDuration;
  }
  
  return {
    segments: processedSegments,
    totalDuration: currentTimeOffset
  };
}

/**
 * Cut video segment using ffmpeg
 * @param {string} inputVideo
 * @param {string} outputVideo
 * @param {number} start - Start time in seconds
 * @param {number} end - End time in seconds
 */
async function cutVideoSegment(inputVideo, outputVideo, start, end) {
  const duration = end - start;
  await execCommand('npx', [
    'remotion', 'ffmpeg',
    '-ss', start.toString(),
    '-i', inputVideo,
    '-t', duration.toString(),
    '-c:v', 'libx264',
    '-c:a', 'aac',
    '-y',
    outputVideo
  ]);
}

/**
 * Concatenate video files
 * @param {string[]} videoFiles - Array of video file paths
 * @param {string} outputVideo
 * @param {string} tempDir
 */
async function concatenateVideos(videoFiles, outputVideo, tempDir) {
  // Create concat list file
  const concatListPath = path.join(tempDir, 'concat_list.txt');
  const concatContent = videoFiles.map(f => `file '${f.replace(/'/g, "'\\''")}'`).join('\n');
  await fs.writeFile(concatListPath, concatContent, 'utf8');
  
  // Concatenate using ffmpeg
  await execCommand('npx', [
    'remotion', 'ffmpeg',
    '-f', 'concat',
    '-safe', '0',
    '-i', concatListPath,
    '-c', 'copy',
    '-y',
    outputVideo
  ]);
}

/**
 * Main function
 */
async function main() {
  const args = process.argv.slice(2);
  
  if (args.length < 5) {
    console.error('Usage: node scripts/cut-video.js <input-video> <subtitles-yaml> <intervals-json> <output-video> <output-yaml>');
    console.error('');
    console.error('Example:');
    console.error('  node scripts/cut-video.js input.mp4 subtitles.yaml [[10,25],[45,60]] output.mp4 output.yaml');
    process.exit(1);
  }
  
  const [inputVideo, subtitlesYaml, intervalsJson, outputVideo, outputYaml] = args;
  
  // Validate input files exist
  try {
    await fs.access(inputVideo);
    await fs.access(subtitlesYaml);
  } catch (err) {
    console.error('Error: Input video or subtitles file not found');
    process.exit(1);
  }
  
  // Parse intervals
  let intervals;
  try {
    intervals = JSON.parse(intervalsJson);
    if (!Array.isArray(intervals) || !intervals.every(i => Array.isArray(i) && i.length === 2)) {
      throw new Error('Invalid intervals format');
    }
  } catch (err) {
    console.error('Error: Invalid intervals JSON format. Expected: [[start1,end1],[start2,end2],...]');
    process.exit(1);
  }
  
  console.log(`Processing ${intervals.length} intervals...`);
  console.log(`Intervals: ${JSON.stringify(intervals)}`);
  
  // Create temporary directory
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'video-cut-'));
  console.log(`Using temp directory: ${tempDir}`);
  
  try {
    // Read subtitles
    console.log('Reading subtitles...');
    const subtitlesData = await readYaml(subtitlesYaml);
    const subtitles = Array.isArray(subtitlesData) ? subtitlesData : 
                      (subtitlesData.segments || subtitlesData.subtitles || []);
    
    console.log(`Found ${subtitles.length} subtitle segments`);
    
    // Cut video segments
    const videoSegments = [];
    for (let i = 0; i < intervals.length; i++) {
      const [start, end] = intervals[i];
      const segmentPath = path.join(tempDir, `segment_${i.toString().padStart(3, '0')}.mp4`);
      
      console.log(`Cutting segment ${i + 1}/${intervals.length}: ${start}s - ${end}s`);
      await cutVideoSegment(inputVideo, segmentPath, start, end);
      videoSegments.push(segmentPath);
    }
    
    // Concatenate videos
    console.log('Concatenating video segments...');
    await concatenateVideos(videoSegments, outputVideo, tempDir);
    console.log(`Output video saved: ${outputVideo}`);
    
    // Process subtitles
    console.log('Processing subtitles...');
    const { segments: processedSubtitles, totalDuration } = processSubtitles(subtitles, intervals);
    console.log(`Processed ${processedSubtitles.length} subtitle segments`);
    console.log(`Total video duration: ${formatTime(totalDuration)}`);
    
    // Save subtitles
    await writeYaml(outputYaml, processedSubtitles);
    console.log(`Output subtitles saved: ${outputYaml}`);
    
    console.log('\n✅ Video cutting completed successfully!');
    
  } catch (err) {
    console.error('\n❌ Error:', err.message);
    console.error(err.stack);
    process.exit(1);
  } finally {
    // Cleanup temp directory
    try {
      await fs.rm(tempDir, { recursive: true, force: true });
      console.log('Cleaned up temporary files');
    } catch (err) {
      console.warn('Warning: Could not clean up temp directory:', tempDir);
    }
  }
}

main();
