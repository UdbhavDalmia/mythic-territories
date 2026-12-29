import React from 'react';

export default function BattleFormatSelector({ format, setFormat, local = false, disabled = false }) {
  return (
    <div role="group" aria-label="Battle format"
      className={`grid ${local ? 'grid-cols-1 gap-y-8 sm:grid-cols-2' : 'grid-cols-2'}`}>
      {[
        ['quick', 'Quick', '8×8', 6, '5–10'],
        ['classic9', 'Classic', '9×9', 8, '15–25']
      ].map(([id, name, board, units, minutes]) => (
        <button disabled={disabled} key={id} type="button" aria-pressed={format === id}
          onClick={() => setFormat(id)}
          className={`relative cursor-pointer text-center transition-colors duration-200 ${local ? 'py-4' : 'min-h-11 pb-2'} ${format === id
            ? 'text-ember-gold' : 'text-on-surface-variant hover:text-pure-snow'}`}>
          <span className={`font-label-caps block font-bold uppercase tracking-[0.18em] ${local ? 'text-xl sm:text-2xl' : 'text-sm sm:text-base'}`}>
            {name}
          </span>
          <span className={`font-body-md block ${local ? 'mt-2 text-sm' : 'mt-0.5 text-[10px] sm:text-xs'}`}>
            {board} · {units} units per side
          </span>
          <span className={`block opacity-75 ${local ? 'mt-1 text-xs' : 'text-[10px] sm:text-[11px]'}`}>
            About {minutes} min
          </span>
          <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[2px] bg-outline/20">
            <span className={`block h-full bg-ember-gold shadow-[0_0_16px_rgba(245,158,11,0.75)] transition-transform duration-300 ${format === id ? 'scale-x-100' : 'scale-x-0'}`} />
          </span>
        </button>
      ))}
    </div>
  );
}
