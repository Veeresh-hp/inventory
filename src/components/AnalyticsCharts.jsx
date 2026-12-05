import React from 'react';
import { PieChart, BarChart2, Layers, ClipboardList } from 'lucide-react';

const STATUS_COLORS = {
  'In Stock': { stroke: '#10b981', dot: 'bg-emerald-500', text: 'text-emerald-700' },
  'Low Stock': { stroke: '#f59e0b', dot: 'bg-amber-500', text: 'text-amber-700' },
  'Out of Stock': { stroke: '#f43f5e', dot: 'bg-rose-500', text: 'text-rose-700' },
};

export function StockStatusDonutChart({ data = [] }) {
  const ordered = ['In Stock', 'Low Stock', 'Out of Stock'].map((label) => {
    const found = data.find((d) => d.status === label);
    return {
      status: label,
      count: Number(found?.count) || 0,
      units: Number(found?.units) || 0,
    };
  });

  const totalProducts = ordered.reduce((s, d) => s + d.count, 0);

  if (totalProducts === 0) {
    return (
      <div className="h-56 flex flex-col items-center justify-center text-slate-400 text-sm border border-dashed border-slate-200 rounded-lg bg-slate-50/50">
        <PieChart className="w-8 h-8 mb-2 text-slate-300" />
        <p>No product inventory yet.</p>
      </div>
    );
  }

  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  let offsetAcc = 0;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-6 py-2">
      <div className="relative w-36 h-36 shrink-0">
        <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90">
          <circle
            cx="70"
            cy="70"
            r={radius}
            fill="none"
            stroke="#f1f5f9"
            strokeWidth="18"
          />
          {ordered.map((item) => {
            if (item.count === 0) return null;
            const dash = (item.count / totalProducts) * circumference;
            const strokeDasharray = `${dash} ${circumference - dash}`;
            const strokeDashoffset = -offsetAcc;
            offsetAcc += dash;
            return (
              <circle
                key={item.status}
                cx="70"
                cy="70"
                r={radius}
                fill="none"
                stroke={STATUS_COLORS[item.status].stroke}
                strokeWidth="18"
                strokeDasharray={strokeDasharray}
                strokeDashoffset={strokeDashoffset}
              />
            );
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-2xl font-bold text-slate-900">{totalProducts}</span>
          <span className="text-[11px] text-slate-500">Products</span>
        </div>
      </div>

      <div className="flex-1 w-full space-y-2.5">
        {ordered.map((item) => {
          const pct = Math.round((item.count / totalProducts) * 100);
          const meta = STATUS_COLORS[item.status];
          return (
            <div key={item.status} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-2 font-medium text-slate-700">
                  <span className={`w-2.5 h-2.5 rounded-full ${meta.dot}`} />
                  {item.status}
                </span>
                <span className={`font-semibold ${meta.text}`}>
                  {item.count} ({pct}%) · {item.units} units
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                <div
                  className={`h-full rounded-full ${meta.dot}`}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function CategoryBarChart({ data = [] }) {
  if (!data.length) {
    return (
      <div className="h-56 flex flex-col items-center justify-center text-slate-400 text-sm border border-dashed border-slate-200 rounded-lg bg-slate-50/50">
        <Layers className="w-8 h-8 mb-2 text-slate-300" />
        <p>No category data found.</p>
      </div>
    );
  }

  const maxVal = Math.max(
    1,
    ...data.map((d) =>
      Math.max(
        Number(d.available_units) || 0,
        Number(d.inward_units) || 0,
        Number(d.outward_units) || 0
      )
    )
  );

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-end gap-4 text-[11px] font-medium text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-blue-600" /> Available Units
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" /> Total Inward
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-amber-500" /> Total Outward
        </span>
      </div>

      <div className="space-y-3">
        {data.map((cat) => {
          const avail = Number(cat.available_units) || 0;
          const inward = Number(cat.inward_units) || 0;
          const outward = Number(cat.outward_units) || 0;
          return (
            <div key={cat.category_name} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-800">
                  {cat.category_name}{' '}
                  <span className="font-normal text-slate-400">
                    ({cat.product_count} {cat.product_count === 1 ? 'product' : 'products'})
                  </span>
                </span>
                <span className="text-slate-600 font-medium">
                  Avail: <strong className="text-slate-900">{avail}</strong>
                </span>
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full bg-blue-600 rounded-full transition-all"
                      style={{ width: `${avail > 0 ? Math.max((avail / maxVal) * 100, 3) : 0}%` }}
                    />
                  </div>
                  <span className="w-10 text-right text-[11px] font-medium text-blue-700">
                    {avail}
                  </span>
                </div>
                {(inward > 0 || outward > 0) && (
                  <div className="grid grid-cols-2 gap-2">
                    <div className="flex items-center gap-1.5">
                      <div className="flex-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full bg-emerald-500 rounded-full"
                          style={{
                            width: `${inward > 0 ? Math.max((inward / maxVal) * 100, 3) : 0}%`,
                          }}
                        />
                      </div>
                      <span className="text-[10px] text-emerald-700">+{inward}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <div className="flex-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full bg-amber-500 rounded-full"
                          style={{
                            width: `${outward > 0 ? Math.max((outward / maxVal) * 100, 3) : 0}%`,
                          }}
                        />
                      </div>
                      <span className="text-[10px] text-amber-700">-{outward}</span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function ProductStockBarChart({ data = [] }) {
  if (!data.length) {
    return (
      <div className="h-56 flex flex-col items-center justify-center text-slate-400 text-sm border border-dashed border-slate-200 rounded-lg bg-slate-50/50">
        <BarChart2 className="w-8 h-8 mb-2 text-slate-300" />
        <p>Add products to view stock vs. minimum level chart.</p>
      </div>
    );
  }

  const maxVal = Math.max(
    1,
    ...data.flatMap((p) => [Number(p.available_quantity) || 0, Number(p.minimum_stock_level) || 0])
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-end gap-4 text-[11px] font-medium text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-blue-600" /> Available Qty
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-rose-400" /> Min Stock Level
        </span>
      </div>

      <div className="h-52 flex items-end gap-3 overflow-x-auto pb-2 pt-4 px-1 border-b border-slate-200">
        {data.map((p) => {
          const avail = Number(p.available_quantity) || 0;
          const minLvl = Number(p.minimum_stock_level) || 0;
          const availH = Math.round((avail / maxVal) * 100);
          const minH = Math.round((minLvl / maxVal) * 100);
          const isLow = avail <= minLvl;

          return (
            <div
              key={p.sku}
              className="flex-1 min-w-[64px] h-full flex flex-col items-center justify-end gap-1.5"
              title={`${p.name} (${p.sku}): ${avail} available, min ${minLvl}`}
            >
              <div className="w-full flex-1 flex items-end justify-center gap-1.5">
                <div className="flex flex-col items-center justify-end h-full w-6">
                  <span
                    className={`text-[10px] font-bold mb-0.5 ${
                      isLow ? 'text-rose-600' : 'text-blue-700'
                    }`}
                  >
                    {avail}
                  </span>
                  <div
                    className={`w-full rounded-t-md transition-all ${
                      avail === 0
                        ? 'bg-rose-600'
                        : isLow
                        ? 'bg-amber-500'
                        : 'bg-blue-600'
                    }`}
                    style={{ height: `${avail > 0 ? Math.max(availH, 6) : 2}%` }}
                  />
                </div>
                <div className="flex flex-col items-center justify-end h-full w-4">
                  <span className="text-[10px] text-slate-400 mb-0.5">{minLvl}</span>
                  <div
                    className="w-full bg-rose-300 rounded-t-sm"
                    style={{ height: `${minLvl > 0 ? Math.max(minH, 4) : 0}%` }}
                  />
                </div>
              </div>
              <span className="text-[11px] text-slate-600 truncate max-w-[78px] text-center">
                {p.name}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function OrderPipelineChart({ data = [] }) {
  if (!data.length) {
    return (
      <div className="h-44 flex flex-col items-center justify-center text-slate-400 text-sm border border-dashed border-slate-200 rounded-lg bg-slate-50/50">
        <ClipboardList className="w-7 h-7 mb-1.5 text-slate-300" />
        <p>No procurement orders placed yet.</p>
      </div>
    );
  }

  const maxCount = Math.max(1, ...data.map((d) => Number(d.count) || 0));

  return (
    <div className="space-y-2.5">
      {data.map((row) => {
        const c = Number(row.count) || 0;
        const pct = Math.round((c / maxCount) * 100);
        const color =
          row.status === 'Dispatched'
            ? 'bg-emerald-500'
            : row.status.includes('Rejected')
            ? 'bg-rose-500'
            : row.status.includes('Approval')
            ? 'bg-indigo-500'
            : row.status.includes('Shortage')
            ? 'bg-amber-500'
            : 'bg-blue-600';

        return (
          <div key={row.status} className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-700 font-medium truncate pr-2">{row.status}</span>
              <span className="font-bold text-slate-900 shrink-0">{c}</span>
            </div>
            <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
              <div className={`h-full rounded-full ${color}`} style={{ width: `${pct}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}
