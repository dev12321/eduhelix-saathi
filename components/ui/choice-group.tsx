// A row of radio cards in plain words (used for picking a model and a thinking effort).
export interface Choice { id: string; label: string; hint: string }

export function ChoiceGroup({ name, legend, items, value, onChange, disabled }: { name: string; legend: string; items: Choice[]; value: string; onChange: (v: string) => void; disabled?: boolean }) {
  return (
    <fieldset className="choice-group" disabled={disabled}>
      <legend>{legend}</legend>
      <div className="choice-row">
        {items.map((c) => (
          <label key={c.id} className="choice-card" data-on={c.id === value}>
            <input type="radio" name={name} value={c.id} checked={c.id === value} onChange={() => onChange(c.id)} />
            <b>{c.label}</b>
            <span>{c.hint}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
