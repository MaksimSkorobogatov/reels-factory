import React, {useMemo} from 'react';
import {useCurrentFrame, useVideoConfig, interpolate, Easing, staticFile} from 'remotion';

// Safe area для Instagram Reels
const SAFE_MARGIN_LEFT = 30;
const SAFE_MARGIN_RIGHT = 150;
const SAFE_MARGIN_BOTTOM = 380;

// TikTok-style configuration
const SWITCH_CAPTIONS_EVERY_MS = 1000;
const HIGHLIGHT_COLOR = '#ffffff';
const INACTIVE_COLOR = '#c8c8c8';
const FONT_SIZE = 38;
const LINE_HEIGHT = 1.15;

interface CaptionToken {
  text: string;
  startMs: number;
  endMs: number;
  timestampMs: number;
  confidence: number | null;
}

interface TikTokSubtitlesProps {
  captions: CaptionToken[];
  defaultFont: string;
  fontFaceCSS?: string;
  fontPath?: string;
}

function createPages(captions: CaptionToken[]) {
  if (captions.length === 0) return [];
  
  const pages: Array<{
    text: string;
    startMs: number;
    durationMs: number;
    tokens: Array<{text: string; fromMs: number; toMs: number}>;
  }> = [];
  
  let currentPageTokens: typeof captions = [];
  
  for (let i = 0; i < captions.length; i++) {
    const caption = captions[i];
    const prevCaption = captions[i - 1];
    
    if (prevCaption && caption.startMs - prevCaption.endMs > SWITCH_CAPTIONS_EVERY_MS) {
      if (currentPageTokens.length > 0) {
        pages.push(createPageFromTokens(currentPageTokens));
        currentPageTokens = [];
      }
    }
    
    currentPageTokens.push(caption);
    
    if (currentPageTokens.length >= 8) {
      pages.push(createPageFromTokens(currentPageTokens));
      currentPageTokens = [];
    }
  }
  
  if (currentPageTokens.length > 0) {
    pages.push(createPageFromTokens(currentPageTokens));
  }
  
  return pages;
}

function createPageFromTokens(tokens: CaptionToken[]) {
  const startMs = tokens[0].startMs;
  const endMs = tokens[tokens.length - 1].endMs;
  
  return {
    text: tokens.map(t => t.text).join(' ').trim(),
    startMs,
    durationMs: endMs - startMs,
    tokens: tokens.map(t => ({
      text: t.text,
      fromMs: t.startMs,
      toMs: t.endMs
    }))
  };
}

const CaptionPage: React.FC<{
  page: ReturnType<typeof createPageFromTokens>;
  defaultFont: string;
  currentTimeMs: number;
}> = ({page, defaultFont, currentTimeMs}) => {
  return (
    <div
      style={{
        fontSize: FONT_SIZE,
        fontWeight: 900,
        textAlign: 'left',
        fontFamily: `"${defaultFont}", -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`,
        lineHeight: LINE_HEIGHT,
        whiteSpace: 'pre-wrap',
        maxWidth: '100%',
        padding: '0 20px 0 70px',
      }}
    >
      {page.tokens.map((token, index) => {
        const isActive = currentTimeMs >= token.fromMs && currentTimeMs < token.toMs;
        
        return (
          <React.Fragment key={`${token.fromMs}-${index}`}>
            <span
              style={{
                color: isActive ? HIGHLIGHT_COLOR : INACTIVE_COLOR,
                display: 'inline-block',
                transform: isActive ? 'scale(1.05)' : 'scale(1)',
                textShadow: isActive 
                  ? `0 0 30px ${HIGHLIGHT_COLOR}, 0 0 60px ${HIGHLIGHT_COLOR}`
                  : '0 2px 4px rgba(0,0,0,0.8), -1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000',
                WebkitTextStroke: '2px black',
                paintOrder: 'stroke fill',
                marginRight: '0.05em',
                transition: 'color 0.05s ease-out, transform 0.1s ease-out',
              }}
            >
              {token.text}
            </span>
            {index < page.tokens.length - 1 && <span>&nbsp;</span>}
          </React.Fragment>
        );
      })}
    </div>
  );
};

export const TikTokSubtitles: React.FC<TikTokSubtitlesProps> = ({
  captions,
  defaultFont,
  fontFaceCSS,
  fontPath
}) => {
  const {fps} = useVideoConfig();
  const frame = useCurrentFrame();
  
  const pages = useMemo(() => createPages(captions), [captions]);
  
  const currentTimeMs = (frame / fps) * 1000;
  
  // Find current page
  const currentPageIndex = pages.findIndex((page, index) => {
    const nextPage = pages[index + 1];
    return currentTimeMs >= page.startMs && 
           (!nextPage || currentTimeMs < nextPage.startMs);
  });
  
  const currentPage = currentPageIndex >= 0 ? pages[currentPageIndex] : null;
  
  // Entrance/exit animations
  let pageScale = 1;
  let pageOpacity = 1;
  
  if (currentPage) {
    const pageStartFrame = (currentPage.startMs / 1000) * fps;
    const timeInPage = frame - pageStartFrame;
    
    // Entrance
    if (timeInPage < 8) {
      const entranceProgress = timeInPage / 8;
      pageScale = interpolate(entranceProgress, [0, 1], [0.9, 1], {
        easing: Easing.out(Easing.cubic)
      });
      pageOpacity = interpolate(entranceProgress, [0, 0.5, 1], [0, 0.8, 1]);
    }
    
    // Exit (if next page exists)
    const nextPage = pages[currentPageIndex + 1];
    if (nextPage) {
      const transitionStartFrame = ((nextPage.startMs - 300) / 1000) * fps;
      if (frame >= transitionStartFrame) {
        const exitProgress = (frame - transitionStartFrame) / 9; // 9 frames at 30fps = 300ms
        pageScale = interpolate(exitProgress, [0, 1], [pageScale, 0.95], {
          easing: Easing.in(Easing.cubic)
        });
        pageOpacity = interpolate(exitProgress, [0, 1], [pageOpacity, 0], {
          easing: Easing.in(Easing.cubic)
        });
      }
    }
  }
  
  if (!currentPage) return null;
  
  // Create dynamic font face if fontPath is provided
  const dynamicFontFaceCSS = fontPath ? `
@font-face {
  font-family: '${defaultFont}';
  src: url('${staticFile(fontPath)}');
  font-weight: normal;
  font-style: normal;
}
` : '';
  
  const styleTagContent = dynamicFontFaceCSS || fontFaceCSS || '';
  
  return (
    <>
      {styleTagContent && <style>{styleTagContent}</style>}
      <div
        style={{
          position: 'absolute',
          bottom: SAFE_MARGIN_BOTTOM,
          left: SAFE_MARGIN_LEFT,
          right: SAFE_MARGIN_RIGHT,
          display: 'flex',
          justifyContent: 'flex-start',
          alignItems: 'flex-end',
          pointerEvents: 'none',
          transform: `scale(${pageScale})`,
          opacity: pageOpacity,
          willChange: 'transform, opacity',
        }}
      >
        <CaptionPage 
          page={currentPage} 
          defaultFont={defaultFont}
          currentTimeMs={currentTimeMs}
        />
      </div>
    </>
  );
};

export default TikTokSubtitles;
