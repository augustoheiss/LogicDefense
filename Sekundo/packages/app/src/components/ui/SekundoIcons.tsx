/**
 * Sekundo v3 — Crisp Vector SVG Icon System (`SekundoIcons.tsx`)
 *
 * Replaces inconsistent OS emoji buttons with precision 1.8px-stroke geometric SVGs
 * inspired by Microsoft Fluent, Google Material Symbols, and Linear/Figma.
 */

import React from 'react';
import Svg, { Path, Rect, Circle, Line, Polyline, Polygon } from 'react-native-svg';

export type SekundoIconName =
  | 'home'
  | 'sun'
  | 'moon'
  | 'contrast'
  | 'map'
  | 'mapPin'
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
  | 'sparkles'
  | 'edit'
  | 'trash'
  | 'moreHorizontal'
  | 'filter'
  | 'chevronDown'
  | 'chevronRight'
  | 'chevronLeft'
  | 'arrowLeft'
  | 'compass'
  | 'gps'
  | 'route'
  | 'printer'
  | 'undo'
  | 'redo'
  | 'grid'
  | 'ruler'
  | 'clock'
  | 'radio'
  | 'trophy'
  | 'swap'
  | 'users'
  | 'lock'
  | 'unlock'
  | 'copy'
  | 'externalLink'
  | 'play'
  | 'pause'
  | 'eye'
  | 'eyeOff'
  | 'folder'
  | 'sync'
  | 'alert'
  | 'info'
  | 'message'
  | 'panelLeft'
  | 'sliders'
  | 'code'
  | 'fileText';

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
      {name === 'mapPin' && (
        <>
          <Path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1116 0z" {...common} />
          <Circle cx="12" cy="10" r="2.5" {...common} />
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
      {(name === 'studio' || name === 'fileText') && (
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
      {name === 'edit' && (
        <>
          <Path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7" {...common} />
          <Path d="M18.5 2.5a2.12 2.12 0 013 3L12 15l-4 1 1-4 9.5-9.5z" {...common} />
        </>
      )}
      {name === 'trash' && (
        <>
          <Polyline points="3 6 5 6 21 6" {...common} />
          <Path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6" {...common} />
          <Path d="M10 11v6" {...common} />
          <Path d="M14 11v6" {...common} />
          <Path d="M9 6V4a1 1 0 011-1h4a1 1 0 011 1v2" {...common} />
        </>
      )}
      {name === 'moreHorizontal' && (
        <>
          <Circle cx="5" cy="12" r="1.5" fill={color} stroke="none" />
          <Circle cx="12" cy="12" r="1.5" fill={color} stroke="none" />
          <Circle cx="19" cy="12" r="1.5" fill={color} stroke="none" />
        </>
      )}
      {name === 'filter' && (
        <Polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" {...common} />
      )}
      {name === 'chevronDown' && <Polyline points="6 9 12 15 18 9" {...common} />}
      {name === 'chevronRight' && <Polyline points="9 6 15 12 9 18" {...common} />}
      {name === 'chevronLeft' && <Polyline points="15 6 9 12 15 18" {...common} />}
      {name === 'arrowLeft' && (
        <>
          <Line x1="19" y1="12" x2="5" y2="12" {...common} />
          <Polyline points="12 19 5 12 12 5" {...common} />
        </>
      )}
      {name === 'compass' && (
        <>
          <Circle cx="12" cy="12" r="9" {...common} />
          <Polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" {...common} />
        </>
      )}
      {name === 'gps' && (
        <>
          <Circle cx="12" cy="12" r="6" {...common} />
          <Circle cx="12" cy="12" r="2" fill={color} stroke="none" />
          <Line x1="12" y1="2" x2="12" y2="6" {...common} />
          <Line x1="12" y1="18" x2="12" y2="22" {...common} />
          <Line x1="2" y1="12" x2="6" y2="12" {...common} />
          <Line x1="18" y1="12" x2="22" y2="12" {...common} />
        </>
      )}
      {name === 'route' && (
        <>
          <Circle cx="6" cy="19" r="3" {...common} />
          <Circle cx="18" cy="5" r="3" {...common} />
          <Path d="M9 19h8.5a3.5 3.5 0 000-7h-11a3.5 3.5 0 010-7H15" {...common} />
        </>
      )}
      {name === 'printer' && (
        <>
          <Polyline points="6 9 6 2 18 2 18 9" {...common} />
          <Path d="M6 18H4a2 2 0 01-2-2v-5a2 2 0 012-2h16a2 2 0 012 2v5a2 2 0 01-2 2h-2" {...common} />
          <Rect x="6" y="14" width="12" height="8" {...common} />
        </>
      )}
      {name === 'undo' && (
        <>
          <Polyline points="9 14 4 9 9 4" {...common} />
          <Path d="M20 20v-7a4 4 0 00-4-4H4" {...common} />
        </>
      )}
      {name === 'redo' && (
        <>
          <Polyline points="15 14 20 9 15 4" {...common} />
          <Path d="M4 20v-7a4 4 0 014-4h12" {...common} />
        </>
      )}
      {name === 'grid' && (
        <>
          <Rect x="3" y="3" width="7" height="7" rx="1" {...common} />
          <Rect x="14" y="3" width="7" height="7" rx="1" {...common} />
          <Rect x="14" y="14" width="7" height="7" rx="1" {...common} />
          <Rect x="3" y="14" width="7" height="7" rx="1" {...common} />
        </>
      )}
      {name === 'ruler' && (
        <>
          <Path d="M21.3 8.7l-6-6a1 1 0 00-1.4 0L2.7 13.9a1 1 0 000 1.4l6 6a1 1 0 001.4 0l11.2-11.2a1 1 0 000-1.4z" {...common} />
          <Line x1="7.5" y1="10.5" x2="10" y2="13" {...common} />
          <Line x1="10.5" y1="7.5" x2="13" y2="10" {...common} />
          <Line x1="13.5" y1="4.5" x2="16" y2="7" {...common} />
        </>
      )}
      {name === 'clock' && (
        <>
          <Circle cx="12" cy="12" r="9" {...common} />
          <Polyline points="12 7 12 12 15.5 14" {...common} />
        </>
      )}
      {name === 'radio' && (
        <>
          <Circle cx="12" cy="12" r="2" fill={color} stroke="none" />
          <Path d="M16.24 7.76a6 6 0 010 8.49" {...common} />
          <Path d="M7.76 16.24a6 6 0 010-8.49" {...common} />
          <Path d="M19.07 4.93a10 10 0 010 14.14" {...common} />
          <Path d="M4.93 19.07a10 10 0 010-14.14" {...common} />
        </>
      )}
      {name === 'trophy' && (
        <>
          <Path d="M6 9H4.5a2.5 2.5 0 010-5H6" {...common} />
          <Path d="M18 9h1.5a2.5 2.5 0 000-5H18" {...common} />
          <Path d="M6 4h12v6a6 6 0 01-12 0V4z" {...common} />
          <Line x1="12" y1="16" x2="12" y2="20" {...common} />
          <Line x1="8" y1="20" x2="16" y2="20" {...common} />
        </>
      )}
      {name === 'swap' && (
        <>
          <Polyline points="17 2 21 6 17 10" {...common} />
          <Line x1="3" y1="6" x2="21" y2="6" {...common} />
          <Polyline points="7 22 3 18 7 14" {...common} />
          <Line x1="21" y1="18" x2="3" y2="18" {...common} />
        </>
      )}
      {name === 'users' && (
        <>
          <Path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" {...common} />
          <Circle cx="9" cy="7" r="4" {...common} />
          <Path d="M23 21v-2a4 4 0 00-3-3.87" {...common} />
          <Path d="M16 3.13a4 4 0 010 7.75" {...common} />
        </>
      )}
      {name === 'lock' && (
        <>
          <Rect x="4" y="11" width="16" height="10" rx="2" {...common} />
          <Path d="M8 11V7a4 4 0 018 0v4" {...common} />
        </>
      )}
      {name === 'unlock' && (
        <>
          <Rect x="4" y="11" width="16" height="10" rx="2" {...common} />
          <Path d="M8 11V7a4 4 0 017.87-1" {...common} />
        </>
      )}
      {name === 'copy' && (
        <>
          <Rect x="9" y="9" width="13" height="13" rx="2" {...common} />
          <Path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" {...common} />
        </>
      )}
      {name === 'externalLink' && (
        <>
          <Path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6" {...common} />
          <Polyline points="15 3 21 3 21 9" {...common} />
          <Line x1="10" y1="14" x2="21" y2="3" {...common} />
        </>
      )}
      {name === 'play' && <Polygon points="6 4 20 12 6 20 6 4" {...common} />}
      {name === 'pause' && (
        <>
          <Rect x="6" y="4" width="4" height="16" rx="1" {...common} />
          <Rect x="14" y="4" width="4" height="16" rx="1" {...common} />
        </>
      )}
      {name === 'eye' && (
        <>
          <Path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z" {...common} />
          <Circle cx="12" cy="12" r="3" {...common} />
        </>
      )}
      {name === 'eyeOff' && (
        <>
          <Path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-10-8-10-8a18.45 18.45 0 015.06-5.94" {...common} />
          <Path d="M9.9 4.24A9.12 9.12 0 0112 4c7 0 10 8 10 8a18.5 18.5 0 01-2.16 3.19" {...common} />
          <Line x1="2" y1="2" x2="22" y2="22" {...common} />
        </>
      )}
      {name === 'folder' && (
        <Path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z" {...common} />
      )}
      {name === 'sync' && (
        <>
          <Polyline points="23 4 23 10 17 10" {...common} />
          <Polyline points="1 20 1 14 7 14" {...common} />
          <Path d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15" {...common} />
        </>
      )}
      {name === 'alert' && (
        <>
          <Path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" {...common} />
          <Line x1="12" y1="9" x2="12" y2="13" {...common} />
          <Circle cx="12" cy="17" r="1" fill={color} stroke="none" />
        </>
      )}
      {name === 'info' && (
        <>
          <Circle cx="12" cy="12" r="9" {...common} />
          <Line x1="12" y1="16" x2="12" y2="12" {...common} />
          <Circle cx="12" cy="8" r="1" fill={color} stroke="none" />
        </>
      )}
      {name === 'message' && (
        <Path d="M21 11.5a8.38 8.38 0 01-.9 3.8 8.5 8.5 0 01-7.6 4.7 8.38 8.38 0 01-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 01-.9-3.8 8.5 8.5 0 014.7-7.6 8.38 8.38 0 013.8-.9h.5a8.48 8.48 0 018 8v.5z" {...common} />
      )}
      {name === 'panelLeft' && (
        <>
          <Rect x="3" y="4" width="18" height="16" rx="2" {...common} />
          <Line x1="9" y1="4" x2="9" y2="20" {...common} />
        </>
      )}
      {name === 'sliders' && (
        <>
          <Line x1="4" y1="21" x2="4" y2="14" {...common} />
          <Line x1="4" y1="10" x2="4" y2="3" {...common} />
          <Line x1="12" y1="21" x2="12" y2="12" {...common} />
          <Line x1="12" y1="8" x2="12" y2="3" {...common} />
          <Line x1="20" y1="21" x2="20" y2="16" {...common} />
          <Line x1="20" y1="12" x2="20" y2="3" {...common} />
          <Line x1="2" y1="14" x2="6" y2="14" {...common} />
          <Line x1="10" y1="8" x2="14" y2="8" {...common} />
          <Line x1="18" y1="16" x2="22" y2="16" {...common} />
        </>
      )}
      {name === 'code' && (
        <>
          <Polyline points="16 18 22 12 16 6" {...common} />
          <Polyline points="8 6 2 12 8 18" {...common} />
        </>
      )}
    </Svg>
  );
}
