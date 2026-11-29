'use client';
import { motion, useReducedMotion } from 'motion/react';
import type { Card } from '@/lib/engine/types';

export function ChoiceCards({ cards, onPick, disabled, label }: { cards: Card[]; onPick: (c: Card) => void; disabled?: boolean; label: string }) {
  const reduce = useReducedMotion();
  if (!cards.length) return null;
  return (
    <div className={`cards${cards.length > 2 ? ' picker' : ''}`} role="group" aria-label={label}>
      {cards.map((c, i) => (
        <motion.button
          key={c.value}
          type="button"
          className="choice"
          data-value={c.value}
          disabled={disabled}
          onClick={() => onPick(c)}
          initial={reduce ? false : { opacity: 0, y: 12, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ type: 'spring', stiffness: 420, damping: 26, delay: reduce ? 0 : i * 0.06 }}
        >
          <span className="em" aria-hidden="true">{c.emoji}</span>
          <span>
            <span translate="no">{c.label}</span>
            {c.sub ? <small>{c.sub}</small> : null}
          </span>
        </motion.button>
      ))}
    </div>
  );
}
