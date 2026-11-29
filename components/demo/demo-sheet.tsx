'use client';
import { Sheet } from '@/components/ui/sheet';
import { DEMOS, type Demo } from './scripts';
import type { UiStrings } from '@/lib/client/i18n';

export function DemoSheet({ open, onOpenChange, onRun, t }: { open: boolean; onOpenChange: (o: boolean) => void; onRun: (d: Demo) => void; t: UiStrings }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={t.demo}
      description="Teen chhoti baatcheet. Bachche ki awaaz bhi chalegi, taaki aap poora flow dekh sakein.">
      <div className="demo-list">
        {DEMOS.map((d) => (
          <button key={d.id} type="button" className="btn demo" onClick={() => { onOpenChange(false); onRun(d); }}>
            <b>{d.title}</b>
            <span>{d.blurb}</span>
          </button>
        ))}
      </div>
    </Sheet>
  );
}
