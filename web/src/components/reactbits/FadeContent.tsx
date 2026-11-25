// Adapted from React Bits FadeContent/AnimatedContent (https://reactbits.dev)
// github.com/DavidHDev/react-bits - License: MIT + Commons Clause.
// Ported from the GSAP variant to motion/react (the project's single
// animation library), keeping the fade-in-on-scroll behaviour.
import { motion, useReducedMotion, type MotionStyle } from 'motion/react';
import type { ReactNode, CSSProperties } from 'react';

export interface FadeContentProps {
  children?: ReactNode;
  className?: string;
  style?: CSSProperties;
  /** Offset in px the content slides from while fading in. */
  distance?: number;
  direction?: 'vertical' | 'horizontal';
  duration?: number;
  delay?: number;
  /** Fraction of the element that must be visible before animating. */
  threshold?: number;
  once?: boolean;
}

export function FadeContent({
  children,
  className,
  style,
  distance = 24,
  direction = 'vertical',
  duration = 0.6,
  delay = 0,
  threshold = 0.15,
  once = true,
}: FadeContentProps) {
  const reduce = useReducedMotion();
  const axis = direction === 'vertical' ? { y: distance } : { x: distance };
  if (reduce) {
    return (
      <div className={className} style={style}>
        {children}
      </div>
    );
  }
  return (
    <motion.div
      className={className ?? ""}
      {...(style !== undefined ? { style: style as MotionStyle } : {})}
      initial={{ opacity: 0, ...axis }}
      whileInView={{ opacity: 1, x: 0, y: 0 }}
      viewport={{ once, amount: threshold }}
      transition={{ duration, delay, ease: 'easeOut' }}
    >
      {children}
    </motion.div>
  );
}

export default FadeContent;
