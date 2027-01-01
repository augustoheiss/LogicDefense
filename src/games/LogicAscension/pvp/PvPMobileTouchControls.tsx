/**
 * PvPMobileTouchControls — Brawl Stars / Wild Rift-style Twin-Stick Touch Controls for Mobile PvP
 * - Bottom-Left: 360° smooth analog virtual joystick with pointer capture (true multi-touch!)
 * - Bottom-Right: Big hold-to-fire button (with smart auto-aim), Dash, Super Nova [Q], and nearby Runa [E] button
 */

import React, { useRef, useState } from 'react';

export interface MobileAnalogVector {
  mr: number;
  mc: number;
}

interface PvPMobileTouchControlsProps {
  analogMoveRef: React.MutableRefObject<MobileAnalogVector>;
  onFireChange: (firing: boolean) => void;
  onDash: () => void;
  onNova: () => void;
  onTouchNearAltar: () => void;
  novaCharges: number;
  hasAura: boolean;
  hasNearAltar: boolean;
  quiver: number;
}

const JOY_RADIUS = 46;

export function PvPMobileTouchControls({
  analogMoveRef,
  onFireChange,
  onDash,
  onNova,
  onTouchNearAltar,
  novaCharges,
  hasAura,
  hasNearAltar,
  quiver,
}: PvPMobileTouchControlsProps) {
  const joyBaseRef = useRef<HTMLDivElement>(null);
  const joyPointerIdRef = useRef<number | null>(null);
  const firePointerIdRef = useRef<number | null>(null);
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [firingVisual, setFiringVisual] = useState(false);

  const updateJoystickFromClient = (clientX: number, clientY: number) => {
    const base = joyBaseRef.current;
    if (!base) return;
    const rect = base.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = clientX - cx;
    const dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(JOY_RADIUS, dist);
    const ang = Math.atan2(dy, dx);
    const ox = Math.cos(ang) * clamped;
    const oy = Math.sin(ang) * clamped;
    setKnobOffset({ x: ox, y: oy });

    if (dist < 7) {
      analogMoveRef.current.mr = 0;
      analogMoveRef.current.mc = 0;
    } else {
      const mag = Math.min(1, dist / JOY_RADIUS);
      // Screen X -> arena col (mc), Screen Y -> arena row (mr)
      analogMoveRef.current.mc = Math.cos(ang) * mag;
      analogMoveRef.current.mr = Math.sin(ang) * mag;
    }
  };

  const resetJoystick = () => {
    joyPointerIdRef.current = null;
    analogMoveRef.current.mr = 0;
    analogMoveRef.current.mc = 0;
    setKnobOffset({ x: 0, y: 0 });
  };

  return (
    <>
      {/* Bottom-Left: 360° Virtual Analog Joystick */}
      <div
        ref={joyBaseRef}
        onPointerDown={(e) => {
          e.stopPropagation();
          e.preventDefault();
          if (joyPointerIdRef.current !== null) return;
          joyPointerIdRef.current = e.pointerId;
          e.currentTarget.setPointerCapture(e.pointerId);
          updateJoystickFromClient(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (e.pointerId !== joyPointerIdRef.current) return;
          e.stopPropagation();
          e.preventDefault();
          updateJoystickFromClient(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          if (e.pointerId !== joyPointerIdRef.current) return;
          e.stopPropagation();
          resetJoystick();
        }}
        onPointerCancel={(e) => {
          if (e.pointerId !== joyPointerIdRef.current) return;
          resetJoystick();
        }}
        style={{
          position: 'absolute',
          left: 16,
          bottom: 18,
          zIndex: 30,
          width: 118,
          height: 118,
          borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(15, 23, 42, 0.45) 0%, rgba(56, 189, 248, 0.16) 100%)',
          border: '2px solid rgba(56, 189, 248, 0.55)',
          boxShadow: '0 8px 24px rgba(0, 0, 0, 0.45)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          touchAction: 'none',
          userSelect: 'none',
          WebkitUserSelect: 'none',
        }}
        aria-label="Joystick de movimento"
      >
        {/* Subtle cardinal direction ticks */}
        <span style={{ position: 'absolute', top: 6, fontSize: 10, color: 'rgba(125,211,252,0.65)', pointerEvents: 'none' }}>▲</span>
        <span style={{ position: 'absolute', bottom: 6, fontSize: 10, color: 'rgba(125,211,252,0.65)', pointerEvents: 'none' }}>▼</span>
        <span style={{ position: 'absolute', left: 8, fontSize: 10, color: 'rgba(125,211,252,0.65)', pointerEvents: 'none' }}>◀</span>
        <span style={{ position: 'absolute', right: 8, fontSize: 10, color: 'rgba(125,211,252,0.65)', pointerEvents: 'none' }}>▶</span>

        {/* Draggable thumb knob */}
        <div
          style={{
            width: 50,
            height: 50,
            borderRadius: '50%',
            background: 'radial-gradient(circle at 35% 35%, #7dd3fc, #0284c7)',
            border: '2px solid #e0f2fe',
            boxShadow: '0 4px 14px rgba(14, 165, 233, 0.55)',
            transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
            pointerEvents: 'none',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 14,
            fontWeight: 900,
            color: '#020617',
          }}
        >
          🕹️
        </div>
      </div>

      {/* Bottom-Right: Wild-Rift / Brawl-Stars Action Button Cluster */}
      <div
        style={{
          position: 'absolute',
          right: 14,
          bottom: 16,
          zIndex: 30,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-end',
          gap: 10,
          touchAction: 'none',
          userSelect: 'none',
          WebkitUserSelect: 'none',
        }}
      >
        {/* Top contextual row: Nearby Runa + Super Nova */}
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          {hasNearAltar && (
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
                onTouchNearAltar();
              }}
              style={{
                width: 60,
                height: 60,
                borderRadius: '50%',
                background: 'linear-gradient(135deg, #22c55e, #0ea5e9)',
                border: '2px solid #fde047',
                color: '#020617',
                fontSize: 10.5,
                fontWeight: 950,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                lineHeight: 1.05,
                boxShadow: '0 0 18px rgba(250, 204, 21, 0.65)',
                touchAction: 'none',
              }}
            >
              <span style={{ fontSize: 18 }}>🧮</span>
              <span>RUNA</span>
            </button>
          )}

          {novaCharges > 0 && (
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
                onNova();
              }}
              style={{
                width: 58,
                height: 58,
                borderRadius: '50%',
                background: 'linear-gradient(135deg, #f59e0b, #ea580c)',
                border: '2px solid #fef08a',
                color: '#020617',
                fontSize: 10,
                fontWeight: 950,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                lineHeight: 1.05,
                boxShadow: '0 0 18px rgba(245, 158, 11, 0.65)',
                touchAction: 'none',
              }}
            >
              <span style={{ fontSize: 18 }}>☄️</span>
              <span>NOVA ×{novaCharges}</span>
            </button>
          )}
        </div>

        {/* Bottom row: Dash + Primary Hold-to-Fire Auto-Aim Button */}
        <div style={{ display: 'flex', gap: 12, alignItems: 'flex-end' }}>
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.preventDefault();
              onDash();
            }}
            style={{
              width: 60,
              height: 60,
              borderRadius: '50%',
              background: 'rgba(15, 23, 42, 0.88)',
              border: '2px solid #38bdf8',
              color: '#e0f2fe',
              fontSize: 10.5,
              fontWeight: 900,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              lineHeight: 1.1,
              boxShadow: '0 6px 18px rgba(0, 0, 0, 0.5)',
              touchAction: 'none',
            }}
          >
            <span style={{ fontSize: 18 }}>💨</span>
            <span>DASH</span>
          </button>

          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.preventDefault();
              firePointerIdRef.current = e.pointerId;
              e.currentTarget.setPointerCapture(e.pointerId);
              setFiringVisual(true);
              onFireChange(true);
            }}
            onPointerUp={(e) => {
              if (e.pointerId !== firePointerIdRef.current) return;
              e.stopPropagation();
              firePointerIdRef.current = null;
              setFiringVisual(false);
              onFireChange(false);
            }}
            onPointerCancel={(e) => {
              if (e.pointerId !== firePointerIdRef.current) return;
              firePointerIdRef.current = null;
              setFiringVisual(false);
              onFireChange(false);
            }}
            style={{
              width: 86,
              height: 86,
              borderRadius: '50%',
              background: hasAura
                ? 'radial-gradient(circle at 35% 35%, #fef08a, #f59e0b)'
                : firingVisual
                  ? 'radial-gradient(circle at 35% 35%, #7dd3fc, #0284c7)'
                  : 'radial-gradient(circle at 35% 35%, #38bdf8, #1d4ed8)',
              border: `3px solid ${hasAura ? '#ffffff' : '#bae6fd'}`,
              color: hasAura ? '#020617' : '#ffffff',
              fontSize: 11,
              fontWeight: 950,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              lineHeight: 1.05,
              transform: firingVisual ? 'scale(0.94)' : 'scale(1)',
              transition: 'transform 70ms ease',
              boxShadow: hasAura
                ? '0 0 26px rgba(250, 204, 21, 0.75)'
                : '0 8px 24px rgba(14, 165, 233, 0.55)',
              touchAction: 'none',
            }}
          >
            <span style={{ fontSize: 24 }}>🏹</span>
            <span>ATIRAR</span>
            <span style={{ fontSize: 9.5, opacity: 0.9 }}>
              {hasAura ? '∞ SUPER' : `${quiver}/12`}
            </span>
          </button>
        </div>
      </div>
    </>
  );
}
