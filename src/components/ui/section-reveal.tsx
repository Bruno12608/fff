import { motion } from 'motion/react';
import { type ReactNode } from 'react';
import { cn } from '@/src/lib/utils';

interface SectionRevealProps {
  children: ReactNode;
  className?: string;
  delay?: number;
  immediate?: boolean;
}

/**
 * Adapted from ui-layouts/uilayouts TimelineAnimation.
 * Uses GPU-only opacity/transform transitions with zero layout shift.
 */
export function SectionReveal({
  children,
  className,
  delay = 0,
  immediate = false,
}: SectionRevealProps) {
  if (immediate) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{
          duration: 0.42,
          delay,
          ease: [0.16, 1, 0.3, 1],
        }}
        className={cn(className)}
      >
        {children}
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 'some' }}
      transition={{
        duration: 0.46,
        delay,
        ease: [0.16, 1, 0.3, 1],
      }}
      className={cn(className)}
    >
      {children}
    </motion.div>
  );
}
