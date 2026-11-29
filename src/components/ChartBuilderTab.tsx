import React, { useState, useMemo, useEffect } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from 'recharts';
import {
  BarChart3,
  LineChart as LineIcon,
  AreaChart as AreaIcon,
  PieChart as PieIcon,
} from 'lucide-react';
import { QueryResult, TableMetadata, duckdbManager } from '../lib/duckdb';
import { formatCompactNumber, quoteIdent } from '../lib/formatters';

interface ChartBuilderTabProps {
  queryResult: QueryResult | null;
  tables: TableMetadata[];
  activeTable: string | null;
  chartPreferredSource?: string | null;
}

type ChartType = 'bar' | 'line' | 'area' | 'pie';
type AggregationMode = 'auto' | 'none' | 'sum' | 'avg' | 'count';
type SortOrder = 'default' | 'desc' | 'asc';

const ACCENT_COLOR = '#2563eb';
const PIE_COLORS = [
  '#2563eb',
  '#1d4ed8',
  '#3b82f6',
  '#60a5fa',
  '#059669',
  '#0d9488',
  '#475569',
  '#64748b',
];

export const ChartBuilderTab: React.FC<ChartBuilderTabProps> = ({
  queryResult,
  tables,
  activeTable,
  chartPreferredSource,
}) => {
  const [sourceKey, setSourceKey] = useState<string>('query');
  const [tableData, setTableData] = useState<QueryResult | null>(null);
  const [isLoadingTable, setIsLoadingTable] = useState<boolean>(false);

  const [chartType, setChartType] = useState<ChartType>('bar');
  const [xAxisCol, setXAxisCol] = useState<string>('');
  const [yAxisCol, setYAxisCol] = useState<string>('');
  const [aggregation, setAggregation] = useState<AggregationMode>('auto');
  const [sortOrder, setSortOrder] = useState<SortOrder>('default');
  const [hideNullCategories, setHideNullCategories] = useState<boolean>(false);

  // Синхронизация предпочтительного источника при переходе из профиля или после SQL-запроса
  useEffect(() => {
    if (chartPreferredSource) {
      setSourceKey(chartPreferredSource);
      return;
    }
    if (queryResult && queryResult.rows.length > 0) {
      setSourceKey('query');
    } else if (activeTable) {
      setSourceKey(`table:${activeTable}`);
    }
  }, [chartPreferredSource, queryResult, activeTable]);

  // Если выбран источник table:<name>, подгружаем до 5000 строк напрямую без SQL
  useEffect(() => {
    let active = true;
    if (!sourceKey.startsWith('table:')) {
      setTableData(null);
      return;
    }
    const tblName = sourceKey.slice('table:'.length);
    if (!tblName || !tables.some((t) => t.name === tblName)) {
      setTableData(null);
      return;
    }

    setIsLoadingTable(true);
    duckdbManager
      .runQuery(`SELECT * FROM ${quoteIdent(tblName)} LIMIT 5000;`)
      .then((res) => {
        if (active) setTableData(res);
      })
      .catch(() => {
        if (active) setTableData(null);
      })
      .finally(() => {
        if (active) setIsLoadingTable(false);
      });

    return () => {
      active = false;
    };
  }, [sourceKey, tables]);

  const activeData = sourceKey === 'query' ? queryResult : tableData;
  const columns = activeData?.columns ?? [];
  const rows = activeData?.rows ?? [];

  const numericColumns = useMemo(() => {
    if (!activeData || rows.length === 0) return [];
    return columns.filter((col) => {
      for (const row of rows.slice(0, 20)) {
        const val = row[col];
        if (val !== null && val !== undefined) {
          return typeof val === 'number';
        }
      }
      return false;
    });
  }, [activeData, columns, rows]);

  const categoricalColumns = useMemo(() => {
    return columns.filter((c) => !numericColumns.includes(c));
  }, [columns, numericColumns]);

  useEffect(() => {
    if (columns.length > 0) {
      if (!xAxisCol || !columns.includes(xAxisCol)) {
        // Предпочитаем группируемые категории (2..25 уникальных значений), чтобы не рисовать ID/ФИО
        const lowCardinalityCat = categoricalColumns.find((col) => {
          const uniq = new Set(rows.slice(0, 100).map((r) => String(r[col] ?? '')));
          return uniq.size >= 2 && uniq.size <= 25;
        });
        setXAxisCol(lowCardinalityCat || categoricalColumns[0] || columns[0]);
      }
      if (!yAxisCol || !columns.includes(yAxisCol)) {
        const metricCol = numericColumns.find((col) => !/(^id$|_id$|Id$)/i.test(col));
        setYAxisCol(metricCol || numericColumns[0] || columns[1] || columns[0]);
      }
    }
  }, [columns, rows, numericColumns, categoricalColumns, xAxisCol, yAxisCol]);

  const chartData = useMemo(() => {
    if (!rows.length || !xAxisCol || !yAxisCol) return [];

    const hasDuplicateX = (() => {
      const seen = new Set<string>();
      for (const r of rows.slice(0, 200)) {
        const key = String(r[xAxisCol] ?? 'NULL');
        if (seen.has(key)) return true;
        seen.add(key);
      }
      return false;
    })();

    const effectiveMode =
      aggregation === 'auto' ? (hasDuplicateX ? 'sum' : 'none') : aggregation;

    let result: Array<Record<string, string | number>> = [];

    if (effectiveMode === 'none') {
      result = rows.slice(0, 100).map((r) => ({
        [xAxisCol]: String(r[xAxisCol] ?? 'NULL'),
        [yAxisCol]: typeof r[yAxisCol] === 'number' ? r[yAxisCol] : Number(r[yAxisCol]) || 0,
      }));
    } else {
      const grouped = new Map<string, { sum: number; count: number }>();
      for (const r of rows) {
        const key = String(r[xAxisCol] ?? 'NULL');
        const rawY = r[yAxisCol];
        const numY = typeof rawY === 'number' ? rawY : Number(rawY);
        const entry = grouped.get(key) ?? { sum: 0, count: 0 };
        if (!Number.isNaN(numY) && rawY !== null && rawY !== undefined) {
          entry.sum += numY;
        }
        entry.count += 1;
        grouped.set(key, entry);
      }

      result = Array.from(grouped.entries())
        .slice(0, 100)
        .map(([key, stats]) => {
          let value = stats.sum;
          if (effectiveMode === 'avg') {
            value = stats.count > 0 ? Math.round((stats.sum / stats.count) * 100) / 100 : 0;
          } else if (effectiveMode === 'count') {
            value = stats.count;
          } else {
            value = Math.round(stats.sum * 100) / 100;
          }
          return {
            [xAxisCol]: key,
            [yAxisCol]: value,
          };
        });
    }

    if (hideNullCategories) {
      result = result.filter((item) => item[xAxisCol] !== 'NULL');
    }

    if (sortOrder === 'desc') {
      result.sort((a, b) => Number(b[yAxisCol]) - Number(a[yAxisCol]));
    } else if (sortOrder === 'asc') {
      result.sort((a, b) => Number(a[yAxisCol]) - Number(b[yAxisCol]));
    }

    return result;
  }, [rows, xAxisCol, yAxisCol, aggregation, sortOrder, hideNullCategories]);

  if (!activeData || rows.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-zinc-400 text-xs">
        <BarChart3 className="w-8 h-8 text-zinc-300 mb-3" />
        <h3 className="text-sm font-medium text-zinc-800 mb-1">
          {isLoadingTable ? 'Загрузка данных для графика...' : 'Нет данных для графика'}
        </h3>
        <p className="text-zinc-500 text-xs max-w-sm leading-relaxed mb-4">
          Выберите таблицу из загруженных или выполните запрос во вкладке «SQL-редактор».
        </p>
        {tables.length > 0 && (
          <select
            value={sourceKey}
            onChange={(e) => setSourceKey(e.target.value)}
            className="px-3 py-1.5 rounded border border-zinc-300 bg-white text-zinc-800 font-mono text-xs"
          >
            <option value="query">Результат SQL-запроса</option>
            {tables.map((t) => (
              <option key={t.name} value={`table:${t.name}`}>
                Таблица: {t.name} ({t.rowCount})
              </option>
            ))}
          </select>
        )}
      </div>
    );
  }

  return (
    <div className="flex-1 min-w-0 flex flex-col h-full overflow-hidden bg-white">
      {/* Панель настроек графика */}
      <div className="p-3 border-b border-zinc-200 bg-zinc-50 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
        <div className="flex flex-wrap items-center gap-1 bg-white p-1 rounded border border-zinc-200">
          <button
            type="button"
            onClick={() => setChartType('bar')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-colors cursor-pointer ${
              chartType === 'bar'
                ? 'bg-zinc-900 text-white'
                : 'text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Столбцы</span>
          </button>

          <button
            type="button"
            onClick={() => setChartType('line')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-colors cursor-pointer ${
              chartType === 'line'
                ? 'bg-zinc-900 text-white'
                : 'text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100'
            }`}
          >
            <LineIcon className="w-3.5 h-3.5" />
            <span>Линия</span>
          </button>

          <button
            type="button"
            onClick={() => setChartType('area')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-colors cursor-pointer ${
              chartType === 'area'
                ? 'bg-zinc-900 text-white'
                : 'text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100'
            }`}
          >
            <AreaIcon className="w-3.5 h-3.5" />
            <span>Область</span>
          </button>

          <button
            type="button"
            onClick={() => setChartType('pie')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-colors cursor-pointer ${
              chartType === 'pie'
                ? 'bg-zinc-900 text-white'
                : 'text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100'
            }`}
          >
            <PieIcon className="w-3.5 h-3.5" />
            <span>Круговая</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <div className="flex items-center gap-1.5">
            <span className="text-zinc-500 font-mono text-[11px]">Источник:</span>
            <select
              value={sourceKey}
              onChange={(e) => setSourceKey(e.target.value)}
              className="px-2 py-1 rounded border border-zinc-300 bg-white text-zinc-800 font-mono text-xs focus:outline-none focus:border-zinc-500"
            >
              {queryResult && queryResult.rows.length > 0 && (
                <option value="query">SQL-выборка ({queryResult.rowCount})</option>
              )}
              {tables.map((t) => (
                <option key={t.name} value={`table:${t.name}`}>
                  Таблица: {t.name} ({t.rowCount})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-zinc-500 font-mono text-[11px]">Ось X:</span>
            <select
              value={xAxisCol}
              onChange={(e) => setXAxisCol(e.target.value)}
              className="px-2 py-1 rounded border border-zinc-300 bg-white text-zinc-800 font-mono text-xs focus:outline-none focus:border-zinc-500"
            >
              {columns.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-zinc-500 font-mono text-[11px]">Ось Y:</span>
            <select
              value={yAxisCol}
              onChange={(e) => setYAxisCol(e.target.value)}
              className="px-2 py-1 rounded border border-zinc-300 bg-white text-zinc-800 font-mono text-xs focus:outline-none focus:border-zinc-500"
            >
              {columns.map((c) => (
                <option key={c} value={c}>
                  {c} {numericColumns.includes(c) ? '(число)' : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-zinc-500 font-mono text-[11px]">Расчёт:</span>
            <select
              value={aggregation}
              onChange={(e) => setAggregation(e.target.value as AggregationMode)}
              className="px-2 py-1 rounded border border-zinc-300 bg-white text-zinc-800 font-mono text-xs focus:outline-none focus:border-zinc-500"
            >
              <option value="auto">Авто</option>
              <option value="sum">Сумма</option>
              <option value="avg">Среднее</option>
              <option value="count">Количество</option>
              <option value="none">Без группировки</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-zinc-500 font-mono text-[11px]">Порядок:</span>
            <select
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value as SortOrder)}
              className="px-2 py-1 rounded border border-zinc-300 bg-white text-zinc-800 font-mono text-xs focus:outline-none focus:border-zinc-500"
            >
              <option value="default">Как в таблице</option>
              <option value="desc">По убыванию</option>
              <option value="asc">По возрастанию</option>
            </select>
          </div>

          <label className="inline-flex items-center gap-1.5 text-xs text-zinc-600 cursor-pointer select-none px-1">
            <input
              type="checkbox"
              checked={hideNullCategories}
              onChange={(e) => setHideNullCategories(e.target.checked)}
              className="rounded border-zinc-300 text-blue-600 focus:ring-0 cursor-pointer"
            />
            <span>Скрыть NULL</span>
          </label>

          <span className="text-[11px] font-mono text-zinc-400 hidden xl:inline tabular-nums">
            {chartData.length} точек
          </span>
        </div>
      </div>

      {/* Область отрисовки */}
      <div className="flex-1 min-w-0 p-4 sm:p-6 flex flex-col min-h-0">
        {chartData.length === 0 ? (
          <div className="flex-1 flex items-center justify-center text-xs text-zinc-400">
            Нет данных для выбранных осей
          </div>
        ) : (
          <div className="flex-1 w-full min-w-0 h-[380px] min-h-[320px]">
            <ResponsiveContainer width="100%" height="100%">
              {chartType === 'bar' ? (
                <BarChart data={chartData} margin={{ top: 10, right: 16, left: 12, bottom: 50 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f4f4f5" vertical={false} />
                  <XAxis
                    dataKey={xAxisCol}
                    tick={{ fontSize: 11, fill: '#71717a' }}
                    tickFormatter={(v) => {
                      const s = String(v ?? '');
                      return s.length > 18 ? `${s.slice(0, 16)}…` : s;
                    }}
                    interval={chartData.length <= 12 ? 0 : 'preserveStartEnd'}
                    angle={-25}
                    textAnchor="end"
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#71717a' }}
                    tickFormatter={(v) => formatCompactNumber(Number(v))}
                    width={78}
                  />
                  <Tooltip
                    cursor={{ fill: '#f4f4f5' }}
                    formatter={(value) => [
                      typeof value === 'number' ? value.toLocaleString('ru-RU') : String(value ?? ''),
                      yAxisCol,
                    ]}
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      border: '1px solid #e4e4e7',
                      borderRadius: '4px',
                      fontSize: '12px',
                      fontFamily: 'monospace',
                    }}
                  />
                  <Bar dataKey={yAxisCol} fill={ACCENT_COLOR} radius={[3, 3, 0, 0]} />
                </BarChart>
              ) : chartType === 'line' ? (
                <LineChart data={chartData} margin={{ top: 10, right: 16, left: 12, bottom: 50 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f4f4f5" vertical={false} />
                  <XAxis
                    dataKey={xAxisCol}
                    tick={{ fontSize: 11, fill: '#71717a' }}
                    tickFormatter={(v) => {
                      const s = String(v ?? '');
                      return s.length > 18 ? `${s.slice(0, 16)}…` : s;
                    }}
                    interval={chartData.length <= 12 ? 0 : 'preserveStartEnd'}
                    angle={-25}
                    textAnchor="end"
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#71717a' }}
                    tickFormatter={(v) => formatCompactNumber(Number(v))}
                    width={78}
                  />
                  <Tooltip
                    formatter={(value) => [
                      typeof value === 'number' ? value.toLocaleString('ru-RU') : String(value ?? ''),
                      yAxisCol,
                    ]}
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      border: '1px solid #e4e4e7',
                      borderRadius: '4px',
                      fontSize: '12px',
                      fontFamily: 'monospace',
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey={yAxisCol}
                    stroke={ACCENT_COLOR}
                    strokeWidth={2}
                    dot={{ r: 3, fill: ACCENT_COLOR }}
                    activeDot={{ r: 5 }}
                  />
                </LineChart>
              ) : chartType === 'area' ? (
                <AreaChart data={chartData} margin={{ top: 10, right: 16, left: 12, bottom: 50 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f4f4f5" vertical={false} />
                  <XAxis
                    dataKey={xAxisCol}
                    tick={{ fontSize: 11, fill: '#71717a' }}
                    tickFormatter={(v) => {
                      const s = String(v ?? '');
                      return s.length > 18 ? `${s.slice(0, 16)}…` : s;
                    }}
                    interval={chartData.length <= 12 ? 0 : 'preserveStartEnd'}
                    angle={-25}
                    textAnchor="end"
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#71717a' }}
                    tickFormatter={(v) => formatCompactNumber(Number(v))}
                    width={78}
                  />
                  <Tooltip
                    formatter={(value) => [
                      typeof value === 'number' ? value.toLocaleString('ru-RU') : String(value ?? ''),
                      yAxisCol,
                    ]}
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      border: '1px solid #e4e4e7',
                      borderRadius: '4px',
                      fontSize: '12px',
                      fontFamily: 'monospace',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey={yAxisCol}
                    stroke={ACCENT_COLOR}
                    fill="#dbeafe"
                    strokeWidth={2}
                  />
                </AreaChart>
              ) : (
                <PieChart margin={{ top: 10, right: 20, left: 20, bottom: 20 }}>
                  <Tooltip
                    formatter={(value) => [
                      typeof value === 'number' ? value.toLocaleString('ru-RU') : String(value ?? ''),
                      yAxisCol,
                    ]}
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      border: '1px solid #e4e4e7',
                      borderRadius: '4px',
                      fontSize: '12px',
                      fontFamily: 'monospace',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px', fontFamily: 'monospace' }} />
                  <Pie
                    data={chartData.slice(0, 10)}
                    dataKey={yAxisCol}
                    nameKey={xAxisCol}
                    cx="50%"
                    cy="50%"
                    outerRadius={105}
                    innerRadius={45}
                    paddingAngle={2}
                  >
                    {chartData.slice(0, 10).map((_, index) => (
                      <Cell
                        key={`cell-${index}`}
                        fill={PIE_COLORS[index % PIE_COLORS.length]}
                      />
                    ))}
                  </Pie>
                </PieChart>
              )}
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </div>
  );
};
