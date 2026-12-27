"use client";

import { useState } from "react";
import { isCustomUnit, UNITS } from "@/lib/units";

const CUSTOM = "custom";

/** The common unit dropdown, with a text box for custom units. `suffix` tells rows apart. */
export function UnitField({ initial, suffix = "", exclude, customLabel = "Custom unit", onUnitChange }: {
  initial: string;
  suffix?: string;
  exclude?: string;
  customLabel?: string;
  onUnitChange?: (unit: string) => void;
}) {
  const [unit, setUnit] = useState(isCustomUnit(initial) ? CUSTOM : initial);

  function change(event: React.ChangeEvent<HTMLSelectElement>) {
    setUnit(event.target.value);
    onUnitChange?.(event.target.value);
  }

  return (
    <div className="space-y-2">
      <label className="block">
        Unit
        <select name={`unit${suffix}`} value={unit} onChange={change} className="field block h-[calc(1lh+1.125rem)]">
          <option value="">No unit</option>
          {UNITS.filter((option) => option !== exclude).map((option) => <option key={option}>{option}</option>)}
          <option value={CUSTOM}>Custom…</option>
        </select>
      </label>
      {unit === CUSTOM && (
        <input name={`custom-unit${suffix}`} defaultValue={isCustomUnit(initial) ? initial : ""} required maxLength={30} aria-label={customLabel} placeholder="sprigs" className="field" />
      )}
    </div>
  );
}

/** Reads the chosen unit from a submitted form. */
export function readUnit(form: FormData, suffix = "") {
  const unit = String(form.get(`unit${suffix}`) ?? "");
  return unit === CUSTOM ? String(form.get(`custom-unit${suffix}`) ?? "").trim() : unit;
}
