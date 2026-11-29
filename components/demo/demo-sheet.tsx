'use client';
import { Sheet } from '@/components/ui/sheet';
import type { Demo } from './scripts';
import type { UiStrings } from '@/lib/client/i18n';

export function DemoSheet({ open, onOpenChange, onRun, demos, t }: { open: boolean; onOpenChange: (o: boolean) => void; onRun: (d: Demo) => void; demos: Demo[]; t: UiStrings }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={t.demo} description={t.demoIntro} closeLabel={t.close}>
      <div className="demo-list">
        {demos.map((d) => (
          <button key={d.id} type="button" className="btn demo" onClick={() => { onOpenChange(false); onRun(d); }}>
            <b>{d.title}</b>
            <span>{d.blurb}</span>
          </button>
        ))}
      </div>
    </Sheet>
  );
}
