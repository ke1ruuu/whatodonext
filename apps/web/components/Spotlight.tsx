'use client';

import React, { useRef, useEffect } from 'react';

interface SpotlightProps {
  className?: string;
  fill?: string;
  size?: number;
  spotlightColor?: string;
}

/**
 * Aceternity-inspired Spotlight component
 * Creates a moving spotlight effect that follows mouse or animates automatically
 * Perfect for drawing attention to important elements
 */
export const Spotlight: React.FC<SpotlightProps> = ({
  className = '',
  fill = 'rgba(0, 0, 0, 0.1)',
  size = 300,
  spotlightColor = 'rgba(0, 0, 0, 0.08)',
}) => {
  const svgRef = useRef<SVGSVGElement>(null);
  const [mousePosition, setMousePosition] = React.useState({ x: 0, y: 0 });
  const [isMouseInside, setIsMouseInside] = React.useState(false);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!svgRef.current) return;
      const rect = svgRef.current.getBoundingClientRect();
      setMousePosition({
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      });
    };

    const handleMouseEnter = () => setIsMouseInside(true);
    const handleMouseLeave = () => setIsMouseInside(false);

    if (svgRef.current) {
      svgRef.current.addEventListener('mousemove', handleMouseMove);
      svgRef.current.addEventListener('mouseenter', handleMouseEnter);
      svgRef.current.addEventListener('mouseleave', handleMouseLeave);

      return () => {
        svgRef.current?.removeEventListener('mousemove', handleMouseMove);
        svgRef.current?.removeEventListener('mouseenter', handleMouseEnter);
        svgRef.current?.removeEventListener('mouseleave', handleMouseLeave);
      };
    }
  }, []);

  return (
    <svg
      ref={svgRef}
      className={`absolute inset-0 pointer-events-none ${className}`}
      width="100%"
      height="100%"
    >
      <defs>
        <radialGradient id="spotlight-gradient">
          <stop offset="0%" stopColor={spotlightColor} stopOpacity="0.4" />
          <stop offset="50%" stopColor={spotlightColor} stopOpacity="0.1" />
          <stop offset="100%" stopColor={spotlightColor} stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Background fill */}
      <rect width="100%" height="100%" fill={fill} />

      {/* Spotlight circle that follows mouse or animates */}
      {isMouseInside && (
        <circle
          cx={mousePosition.x}
          cy={mousePosition.y}
          r={size}
          fill="url(#spotlight-gradient)"
          style={{
            filter: 'blur(20px)',
            transition: 'all 0.1s ease-out',
          }}
        />
      )}

      {/* Animated spotlight for visual interest */}
      <circle
        cx="50%"
        cy="50%"
        r={size * 0.6}
        fill="url(#spotlight-gradient)"
        style={{
          filter: 'blur(25px)',
          opacity: isMouseInside ? 0.3 : 0.5,
          animation: 'spotlight-drift 8s ease-in-out infinite',
        }}
      />

      <style>{`
        @keyframes spotlight-drift {
          0%, 100% {
            cx: 50%;
            cy: 50%;
          }
          25% {
            cx: 60%;
            cy: 40%;
          }
          50% {
            cx: 40%;
            cy: 60%;
          }
          75% {
            cx: 55%;
            cy: 55%;
          }
        }
      `}</style>
    </svg>
  );
};
