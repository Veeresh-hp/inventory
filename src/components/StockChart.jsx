import React from 'react';
import { BarChart3 } from 'lucide-react';

export default function StockChart({ data = [] }) {
  if (!data.length) {
    return (
      <div className="h-64 flex flex-col items-center justify-center text-slate-400 text-sm border border-dashed border-slate-200 rounded-lg bg-slate-50/50">
        <BarChart3 className="w-8 h-8 mb-2 text-slate-300" />
        <p>No stock movement data recorded yet.</p>
        <p className="text-xs mt-1">Record Stock Inward or Outward transactions to see the chart.</p>
      </div>
    );
  }

  const maxVal = Math.max(
    1,
    ...data.flatMap((d) => [Number(d.inward) || 0, Number(d.outward) || 0])
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-end gap-5 text-xs font-medium text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-sm bg-blue-600 inline-block" />
          Stock Inward
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-sm bg-amber-500 inline-block" />
          Stock Outward
        </span>
      </div>

      <div className="h-56 flex items-end gap-3 overflow-x-auto pb-2 pt-4 px-1 border-b border-slate-200">
        {data.map((item) => {
          const inwardH = Math.round(((Number(item.inward) || 0) / maxVal) * 100);
          const outwardH = Math.round(((Number(item.outward) || 0) / maxVal) * 100);
          return (
            <div
              key={item.date}
              className="flex-1 min-w-[54px] flex flex-col items-center gap-2 group"
            >
              <div className="w-full h-44 flex items-end justify-center gap-1.5">
                <div className="flex flex-col items-center justify-end h-full w-5">
                  <span className="text-[10px] font-semibold text-blue-700 mb-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    {item.inward}
                  </span>
                  <div
                    className="w-full bg-blue-600 hover:bg-blue-700 rounded-t-sm transition-all"
                    style={{ height: `${Math.max(inwardH, item.inward > 0 ? 4 : 0)}%` }}
                    title={`Inward (${item.date}): ${item.inward}`}
                  />
                </div>
                <div className="flex flex-col items-center justify-end h-full w-5">
                  <span className="text-[10px] font-semibold text-amber-700 mb-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    {item.outward}
                  </span>
                  <div
                    className="w-full bg-amber-500 hover:bg-amber-600 rounded-t-sm transition-all"
                    style={{ height: `${Math.max(outwardH, item.outward > 0 ? 4 : 0)}%` }}
                    title={`Outward (${item.date}): ${item.outward}`}
                  />
                </div>
              </div>
              <span className="text-[11px] text-slate-500 whitespace-nowrap">
                {item.date.slice(5)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
