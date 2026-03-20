import React from 'react';
import {useCurrentFrame, useVideoConfig, interpolate, Easing} from 'remotion';

// Safe area для Instagram Reels
const SAFE_MARGIN_TOP = 100;
const SAFE_MARGIN_LEFT = 80;

interface Phase {
  summary: string;
  startTime: number;
  endTime: number;
  duration: number;
}

interface SummaryProps {
  phases: Phase[];
  defaultFont: string;
  fontFaceCSS?: string;
}

export const Summary: React.FC<SummaryProps> = ({
  phases, 
  defaultFont,
  fontFaceCSS = ''
}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const currentTime = frame / fps;
  
  // Find current phase
  const currentPhaseIndex = phases.findIndex(p => 
    currentTime >= p.startTime && currentTime < p.endTime
  );
  
  const currentPhase = currentPhaseIndex >= 0 ? phases[currentPhaseIndex] : null;
  
  // Animation
  let opacity = 0;
  let translateY = -30;
  
  if (currentPhase) {
    const phaseStartFrame = currentPhase.startTime * fps;
    const phaseDurationFrames = (currentPhase.endTime - currentPhase.startTime) * fps;
    const relativeFrame = frame - phaseStartFrame;
    
    const fadeInDuration = fps * 0.5;
    const fadeOutDuration = fps * 0.5;
    const fadeOutStart = phaseDurationFrames - fadeOutDuration;
    
    if (relativeFrame < fadeInDuration) {
      const progress = relativeFrame / fadeInDuration;
      opacity = interpolate(progress, [0, 1], [0, 1], {
        easing: Easing.out(Easing.cubic)
      });
      translateY = interpolate(progress, [0, 1], [-30, 0], {
        easing: Easing.out(Easing.cubic)
      });
    } else if (relativeFrame >= fadeOutStart) {
      const progress = (relativeFrame - fadeOutStart) / fadeOutDuration;
      opacity = interpolate(progress, [0, 1], [1, 0], {
        easing: Easing.in(Easing.cubic)
      });
      translateY = interpolate(progress, [0, 1], [0, -20], {
        easing: Easing.in(Easing.cubic)
      });
    } else {
      opacity = 1;
      translateY = 0;
    }
  }
  
  if (!currentPhase) {
    return null;
  }
  
  const style = `
    ${fontFaceCSS}
    
    .phase-container {
      position: absolute;
      top: ${SAFE_MARGIN_TOP}px;
      left: ${SAFE_MARGIN_LEFT}px;
      right: ${SAFE_MARGIN_LEFT}px;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 12px;
      pointer-events: none;
    }

    .phase-badge {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      background: rgba(0, 0, 0, 0.5);
      backdrop-filter: blur(10px);
      padding: 10px 18px;
      border-radius: 30px;
      border: 1px solid rgba(255, 255, 255, 0.15);
      box-shadow: 0 4px 30px rgba(0, 0, 0, 0.3), 0 0 20px rgba(255, 255, 255, 0.05);
    }

    .phase-number {
      font-family: '${defaultFont}', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      font-size: 16px;
      font-weight: 700;
      color: rgba(255, 255, 255, 0.9);
      letter-spacing: 1px;
    }

    .phase-divider {
      width: 1px;
      height: 16px;
      background: rgba(255, 255, 255, 0.3);
    }

    .phase-indicator {
      display: flex;
      gap: 6px;
    }

    .phase-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: rgba(255, 255, 255, 0.25);
    }

    .phase-dot.active {
      background: rgba(255, 255, 255, 1);
      box-shadow: 0 0 12px rgba(255, 255, 255, 0.8);
      transform: scale(1.2);
    }

    .phase-dot.completed {
      background: rgba(255, 255, 255, 0.6);
    }

    .phase-title-box {
      background: rgba(0, 0, 0, 0.25);
      backdrop-filter: blur(8px);
      padding: 16px 24px;
      border-radius: 16px;
      border: 1px solid rgba(255, 255, 255, 0.08);
      max-width: 100%;
      box-shadow: 0 4px 30px rgba(0, 0, 0, 0.3), 0 0 30px rgba(255, 255, 255, 0.03);
    }

    .phase-title {
      font-family: '${defaultFont}', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      font-size: 28px;
      font-weight: 700;
      color: white;
      line-height: 1.4;
      text-align: left;
      text-shadow: 0 2px 20px rgba(0, 0, 0, 0.5);
      word-wrap: break-word;
      white-space: pre-wrap;
    }
  `;
  
  return (
    <>
      <div 
        className="phase-container"
        style={{
          opacity,
          transform: `translateY(${translateY}px)`
        }}
      >
        {/* Badge */}
        <div className="phase-badge">
          <span className="phase-number">{currentPhaseIndex + 1} / {phases.length}</span>
          <div className="phase-divider" />
          <div className="phase-indicator">
            {phases.map((_, index) => {
              let dotClass = 'phase-dot';
              if (index === currentPhaseIndex) {
                dotClass += ' active';
              } else if (index < currentPhaseIndex) {
                dotClass += ' completed';
              }
              return <div key={index} className={dotClass} />;
            })}
          </div>
        </div>
        
        {/* Title */}
        <div className="phase-title-box">
          <div className="phase-title">{currentPhase.summary}</div>
        </div>
      </div>
      <style>{style}</style>
    </>
  );
};

export default Summary;
