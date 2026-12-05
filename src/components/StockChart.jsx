import React, { useState } from 'react';
import { BarChart3 } from 'lucide-react';

export default function StockChart({ data = [] }) {
  const [hoveredIdx, setHoveredIdx] = useState(null);

  if (!data.length) {
    return (
      <div className="h-64 flex flex-col items-center justify-center text-slate-400 text-sm border border-dashed border-slate-200 rounded-lg bg-slate-50/50">
        <BarChart3 className="w-8 h-8 mb-2 text-slate-300" />
        <p>No stock movement data recorded yet.</p>
        <p className="text-xs mt-1">Record Stock Inward or Outward transactions to see the chart.</p>
      </div>
    );
  }

  const maxRaw = Math.max(
    1,
    ...data.flatMap((d) => [Number(d.inward) || 0, Number(d.outward) || 0])
  );
  // Nice rounded top tick
  const step = Math.max(1, Math.ceil(maxRaw / 4));
  const maxVal = step * 4;
  const ticks = [maxVal, step * 3, step * 2, step, 0];

  const totalIn = data.reduce((sum, d) => sum + (Number(d.inward) || 0), 0);
  const totalOut = data.reduce((sum, d) => sum + (Number(d.outward) || 0), 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-4 text-xs">
          <span className="px-2.5 py-1 rounded-md bg-blue-50 text-blue-700 font-semibold">
            Inward Total: +{totalIn.toLocaleString('en-IN')}
          </span>
          <span className="px-2.5 py-1 rounded-md bg-amber-50 text-amber-700 font-semibold">
            Outward Total: -{totalOut.toLocaleString('en-IN')}
          </span>
        </div>
        <div className="flex items-center gap-5 text-xs font-medium text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm bg-blue-600 inline-block" />
            Stock Inward
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm bg-amber-500 inline-block" />
            Stock Outward
          </span>
        </div>
      </div>

      <div className="relative flex gap-3 pt-4">
        {/* Y-Axis */}
        <div className="flex flex-col justify-between h-52 text-[11px] text-slate-400 text-right pr-1 select-none pb-6">
          {ticks.map((t) => (
            <span key={t}>{t}</span>
          ))}
        </div>

        {/* Plot Area */}
        <div className="relative flex-1 overflow-x-auto">
          {/* Gridlines */}
          <div className="absolute inset-x-0 top-0 bottom-6 flex flex-col justify-between pointer-events-none">
            {ticks.map((t) => (
              <div key={t} className="border-b border-dashed border-slate-200 w-full" />
            ))}
          </div>

          <div className="relative h-52 flex items-end gap-3 pb-6 px-2">
            {data.map((item, idx) => {
              const inward = Number(item.inward) || 0;
              const outward = Number(item.outward) || 0;
              const inwardH = Math.round((inward / maxVal) * 100);
              const outwardH = Math.round((outward / maxVal) * 100);
              const isHovered = hoveredIdx === idx;

              return (
                <div
                  key={item.date}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  className="relative flex-1 min-w-[60px] h-full flex flex-col items-center justify-end"
                >
                  {isHovered && (
                    <div className="absolute -top-2 z-20 px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-[11px] shadow-md whitespace-nowrap pointer-events-none">
                      <div className="font-semibold">{item.date}</div>
                      <div>Inward: +{inward}</div>
                      <div>Outward: -{outward}</div>
                    </div>
                  )}

                  <div className="w-full h-full flex items-end justify-center gap-1.5">
                    <div className="flex flex-col items-center justify-end h-full w-6">
                      {inward > 0 && (
                        <span className="text-[10px] font-semibold text-blue-700 mb-0.5">
                          {inward}
                        </span>
                      )}
                      <div
                        className="w-full bg-blue-600 hover:bg-blue-700 rounded-t-md transition-all"
                        style={{ height: `${inward > 0 ? Math.max(inwardH, 4) : 0}%` }}
                      />
                    </div>
                    <div className="flex flex-col items-center justify-end h-full w-6">
                      {outward > 0 && (
                        <span className="text-[10px] font-semibold text-amber-700 mb-0.5">
                          {outward}
                        </span>
                      )}
                      <div
                        className="w-full bg-amber-500 hover:bg-amber-600 rounded-t-md transition-all"
                        style={{ height: `${outward > 0 ? Math.max(outwardH, 4) : 0}%` }}
                      />
                    </div>
                  </div>
                  <span className="absolute -bottom-6 text-[11px] text-slate-500 whitespace-nowrap">
                    {item.date.slice(5)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
