/**
 * Sekundo v3 — Crisp Vector SVG Icon System (`SekundoIcons.tsx`)
 *
 * Replaces inconsistent OS emoji buttons with precision 1.75px-stroke geometric SVGs
 * inspired by Microsoft Fluent, Google Material Symbols, and Linear/Figma.
 */

import React from 'react';
import Svg, { Path, Rect, Circle, Line, Polyline } from 'react-native-svg';

export type SekundoIconName =
  | 'home'
  | 'sun'
  | 'moon'
  | 'contrast'
  | 'map'
  | 'checklist'
  | 'calendar'
  | 'wallet'
  | 'studio'
  | 'bot'
  | 'key'
  | 'shield'
  | 'search'
  | 'plus'
  | 'upload'
  | 'download'
  | 'share'
  | 'terminal'
  | 'check'
  | 'close'
  | 'layers'
  | 'link'
  | 'sparkles';

interface Props {
  name: SekundoIconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
}

export function SekundoIcon({ name, size = 18, color = 'currentColor', strokeWidth = 1.8 }: Props) {
  const common = {
    stroke: color,
    strokeWidth,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    fill: 'none',
  };

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === 'home' && (
        <>
          <Path d="M3 10.5L12 3l9 7.5" {...common} />
          <Path d="M5 9.5V20a1 1 0 001 1h12a1 1 0 001-1V9.5" {...common} />
        </>
      )}
      {name === 'sun' && (
        <>
          <Circle cx="12" cy="12" r="4" {...common} />
          <Line x1="12" y1="2" x2="12" y2="5" {...common} />
          <Line x1="12" y1="19" x2="12" y2="22" {...common} />
          <Line x1="4.93" y1="4.93" x2="7.05" y2="7.05" {...common} />
          <Line x1="16.95" y1="16.95" x2="19.07" y2="19.07" {...common} />
          <Line x1="2" y1="12" x2="5" y2="12" {...common} />
          <Line x1="19" y1="12" x2="22" y2="12" {...common} />
          <Line x1="4.93" y1="19.07" x2="7.05" y2="16.95" {...common} />
          <Line x1="16.95" y1="7.05" x2="19.07" y2="4.93" {...common} />
        </>
      )}
      {name === 'moon' && (
        <Path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z" {...common} />
      )}
      {name === 'contrast' && (
        <>
          <Circle cx="12" cy="12" r="9" {...common} />
          <Path d="M12 3a9 9 0 010 18V3z" fill={color} stroke="none" />
        </>
      )}
      {name === 'map' && (
        <>
          <Path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3V6z" {...common} />
          <Line x1="9" y1="3" x2="9" y2="18" {...common} />
          <Line x1="15" y1="6" x2="15" y2="21" {...common} />
        </>
      )}
      {name === 'checklist' && (
        <>
          <Rect x="4" y="4" width="16" height="16" rx="2" {...common} />
          <Polyline points="8 11 10.5 13.5 16 8" {...common} />
          <Line x1="8" y1="16.5" x2="16" y2="16.5" {...common} />
        </>
      )}
      {name === 'calendar' && (
        <>
          <Rect x="3" y="5" width="18" height="16" rx="2" {...common} />
          <Line x1="16" y1="3" x2="16" y2="7" {...common} />
          <Line x1="8" y1="3" x2="8" y2="7" {...common} />
          <Line x1="3" y1="10" x2="21" y2="10" {...common} />
        </>
      )}
      {name === 'wallet' && (
        <>
          <Rect x="2.5" y="5.5" width="19" height="13" rx="2.5" {...common} />
          <Path d="M16 12h5.5" {...common} />
          <Circle cx="16.5" cy="12" r="1" fill={color} stroke="none" />
        </>
      )}
      {name === 'studio' && (
        <>
          <Path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" {...common} />
          <Polyline points="14 2 14 8 20 8" {...common} />
          <Line x1="8" y1="13" x2="16" y2="13" {...common} />
          <Line x1="8" y1="17" x2="13" y2="17" {...common} />
        </>
      )}
      {name === 'bot' && (
        <>
          <Rect x="4" y="7" width="16" height="12" rx="3" {...common} />
          <Line x1="12" y1="3" x2="12" y2="7" {...common} />
          <Circle cx="12" cy="2.5" r="1" fill={color} stroke="none" />
          <Circle cx="9" cy="13" r="1.2" fill={color} stroke="none" />
          <Circle cx="15" cy="13" r="1.2" fill={color} stroke="none" />
        </>
      )}
      {name === 'key' && (
        <>
          <Circle cx="8" cy="14" r="4" {...common} />
          <Path d="M11 11l8-8 2 2-3 3 2 2" {...common} />
        </>
      )}
      {name === 'shield' && (
        <Path d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6l7-3z" {...common} />
      )}
      {name === 'search' && (
        <>
          <Circle cx="11" cy="11" r="7" {...common} />
          <Line x1="20" y1="20" x2="16.2" y2="16.2" {...common} />
        </>
      )}
      {name === 'plus' && (
        <>
          <Line x1="12" y1="5" x2="12" y2="19" {...common} />
          <Line x1="5" y1="12" x2="19" y2="12" {...common} />
        </>
      )}
      {name === 'upload' && (
        <>
          <Path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" {...common} />
          <Polyline points="17 8 12 3 7 8" {...common} />
          <Line x1="12" y1="3" x2="12" y2="15" {...common} />
        </>
      )}
      {name === 'download' && (
        <>
          <Path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" {...common} />
          <Polyline points="7 10 12 15 17 10" {...common} />
          <Line x1="12" y1="15" x2="12" y2="3" {...common} />
        </>
      )}
      {name === 'share' && (
        <>
          <Circle cx="18" cy="5" r="2.5" {...common} />
          <Circle cx="6" cy="12" r="2.5" {...common} />
          <Circle cx="18" cy="19" r="2.5" {...common} />
          <Line x1="8.3" y1="10.8" x2="15.7" y2="6.2" {...common} />
          <Line x1="8.3" y1="13.2" x2="15.7" y2="17.8" {...common} />
        </>
      )}
      {name === 'terminal' && (
        <>
          <Polyline points="4 17 10 11 4 5" {...common} />
          <Line x1="12" y1="19" x2="20" y2="19" {...common} />
        </>
      )}
      {name === 'check' && <Polyline points="5 12.5 9.5 17 19 7" {...common} />}
      {name === 'close' && (
        <>
          <Line x1="6" y1="6" x2="18" y2="18" {...common} />
          <Line x1="18" y1="6" x2="6" y2="18" {...common} />
        </>
      )}
      {name === 'layers' && (
        <>
          <Path d="M12 2L2 7l10 5 10-5-10-5z" {...common} />
          <Path d="M2 12l10 5 10-5" {...common} />
          <Path d="M2 17l10 5 10-5" {...common} />
        </>
      )}
      {name === 'link' && (
        <>
          <Path d="M10 13a5 5 0 007.54.54l2-2a5 5 0 00-7.07-7.07l-1.5 1.5" {...common} />
          <Path d="M14 11a5 5 0 00-7.54-.54l-2 2a5 5 0 007.07 7.07l1.5-1.5" {...common} />
        </>
      )}
      {name === 'sparkles' && (
        <Path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" {...common} />
      )}
    </Svg>
  );
}
