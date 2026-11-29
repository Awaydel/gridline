import React, { useState, useEffect, useMemo, useRef } from 'react';
import CodeMirror, { keymap, Prec } from '@uiw/react-codemirror';
import { sql } from '@codemirror/lang-sql';
import {
  Play,
  Download,
  AlertCircle,
  Clock,
  Database,
  ChevronLeft,
  ChevronRight,
  History,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Copy,
  Check,
  Trash2,
  Maximize2,
  Minimize2,
  ListTree,
  X,
} from 'lucide-react';
import { QueryResult, TableMetadata, duckdbManager } from '../lib/duckdb';

export interface QueryHistoryItem {
  id: number;
  sql: string;
  durationMs: number;
  rowCount: number;
}

interface SqlWorkbenchTabProps {
  tables: TableMetadata[];
  activeTable: string | null;
  queryResult: QueryResult | null;
  queryError: string | null;
  isRunningQuery: boolean;
  onRunQuery: (sql: string) => void;
  sqlQuery: string;
  setSqlQuery: (sql: string) => void;
  queryHistory: QueryHistoryItem[];
}

type SortDirection = 'asc' | 'desc' | null;

export const SqlWorkbenchTab: React.FC<SqlWorkbenchTabProps> = ({
  tables,
  activeTable,
  queryResult,
  queryError,
  isRunningQuery,
  onRunQuery,
  sqlQuery,
  setSqlQuery,
  queryHistory,
}) => {
  const [currentPage, setCurrentPage] = useState(1);
  const [showHistory, setShowHistory] = useState(false);
  const [sortCol, setSortCol] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<SortDirection>(null);
  const [copiedSql, setCopiedSql] = useState(false);
  const [expandedEditor, setExpandedEditor] = useState(false);
  const [explainOutput, setExplainOutput] = useState<{ text: string; durationMs: number } | null>(null);
  const [explainError, setExplainError] = useState<string | null>(null);
  const [isExplaining, setIsExplaining] = useState(false);
  const pageSize = 50;

  const sqlQueryRef = useRef(sqlQuery);
  sqlQueryRef.current = sqlQuery;
  const onRunQueryRef = useRef(onRunQuery);
  onRunQueryRef.current = onRunQuery;

  useEffect(() => {
    setCurrentPage(1);
    setSortCol(null);
    setSortDir(null);
  }, [queryResult]);

  // Автодополнение таблиц и колонок в CodeMirror SQL
  const sqlSchema = useMemo(() => {
    const schema: Record<string, string[]> = {};
    for (const t of tables) {
      schema[t.name] = t.columns.map((c) => c.name);
    }
    return schema;
  }, [tables]);

  const editorExtensions = useMemo(
    () => [
      sql({ schema: sqlSchema }),
      Prec.highest(
        keymap.of([
          {
            key: 'Mod-Enter',
            run: () => {
              const current = sqlQueryRef.current.trim();
              if (current) {
                setCurrentPage(1);
                onRunQueryRef.current(sqlQueryRef.current);
              }
              return true;
            },
          },
        ])
      ),
    ],
    [sqlSchema]
  );

  const currentMeta =
    tables.find((t) => t.name === activeTable) ?? (tables.length > 0 ? tables[0] : null);
  const currentTable = currentMeta?.name ?? 'orders';
  const hasOrdersAndCustomers =
    tables.some((t) => t.name === 'orders') && tables.some((t) => t.name === 'customers');

  const presets = useMemo(() => {
    const base = [
      {
        label: `Выборка (${currentTable})`,
        sql: `SELECT * FROM "${currentTable}" LIMIT 100;`,
      },
    ];

    if (hasOrdersAndCustomers) {
      return [
        ...base,
        {
          label: 'Заказы + клиенты (JOIN)',
          sql: `SELECT\n  o.order_id,\n  c.customer_name,\n  c.region,\n  o.category,\n  o.amount,\n  o.status\nFROM orders o\nLEFT JOIN customers c ON o.customer_id = c.customer_id\nORDER BY o.order_id ASC\nLIMIT 100;`,
        },
        {
          label: 'Выручка по категориям',
          sql: `SELECT\n  TRIM(category) AS category,\n  ROUND(SUM(amount), 2) AS total_revenue,\n  COUNT(*) AS orders_count\nFROM orders\nWHERE amount IS NOT NULL\nGROUP BY TRIM(category)\nORDER BY total_revenue DESC;`,
        },
        {
          label: 'Строки с NULL',
          sql: `SELECT *\nFROM orders\nWHERE amount IS NULL OR category IS NULL OR status IS NULL;`,
        },
      ];
    }

    if (currentMeta && currentMeta.columns.length > 0) {
      const firstCol = currentMeta.columns[0].name;
      const nullConds = currentMeta.columns
        .slice(0, 4)
        .map((c) => `"${c.name}" IS NULL`)
        .join(' OR ');

      return [
        ...base,
        {
          label: `Группировка по ${firstCol}`,
          sql: `SELECT "${firstCol}", COUNT(*) AS rows_count\nFROM "${currentTable}"\nGROUP BY "${firstCol}"\nORDER BY rows_count DESC\nLIMIT 50;`,
        },
        {
          label: 'Поиск NULL',
          sql: `SELECT *\nFROM "${currentTable}"\nWHERE ${nullConds}\nLIMIT 100;`,
        },
      ];
    }

    return base;
  }, [currentTable, currentMeta, hasOrdersAndCustomers]);

  const handleRun = () => {
    if (!sqlQuery.trim()) return;
    setCurrentPage(1);
    setExplainError(null);
    onRunQuery(sqlQuery);
  };

  const handleExplain = async () => {
    if (!sqlQuery.trim()) return;
    setIsExplaining(true);
    setExplainError(null);
    try {
      const res = await duckdbManager.explainQuery(sqlQuery);
      setExplainOutput({ text: res.planText, durationMs: res.durationMs });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setExplainError(msg);
      setExplainOutput(null);
    } finally {
      setIsExplaining(false);
    }
  };

  const handleCopySql = async () => {
    if (!sqlQuery.trim()) return;
    try {
      await navigator.clipboard.writeText(sqlQuery);
      setCopiedSql(true);
      setTimeout(() => setCopiedSql(false), 1500);
    } catch {
      // Игнорируем ошибку буфера обмена в ограниченных окружениях
    }
  };

  const handleExportResult = (format: 'csv' | 'json') => {
    if (!queryResult || queryResult.rows.length === 0) return;
    if (format === 'json') {
      duckdbManager.downloadJson(queryResult.rows, 'query_result.json');
    } else {
      duckdbManager.downloadCsv(queryResult.columns, queryResult.rows, 'query_result.csv');
    }
  };

  const handleSort = (col: string) => {
    if (sortCol !== col) {
      setSortCol(col);
      setSortDir('asc');
    } else if (sortDir === 'asc') {
      setSortDir('desc');
    } else {
      setSortCol(null);
      setSortDir(null);
    }
    setCurrentPage(1);
  };

  const sortedRows = useMemo(() => {
    if (!queryResult?.rows) return [];
    if (!sortCol || !sortDir) return queryResult.rows;

    return [...queryResult.rows].sort((a, b) => {
      const va = a[sortCol];
      const vb = b[sortCol];
      if (va === null || va === undefined) return 1;
      if (vb === null || vb === undefined) return -1;
      let cmp = 0;
      if (typeof va === 'number' && typeof vb === 'number') {
        cmp = va - vb;
      } else {
        cmp = String(va).localeCompare(String(vb), 'ru');
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [queryResult, sortCol, sortDir]);

  const totalRows = sortedRows.length;
  const totalPages = Math.max(1, Math.ceil(totalRows / pageSize));
  const paginatedRows = sortedRows.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const formatCellValue = (val: unknown): string => {
    if (val === null || val === undefined) return 'NULL';
    if (typeof val === 'number') {
      return Number.isInteger(val) ? val.toString() : val.toFixed(2);
    }
    return String(val);
  };

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden">
      {/* Панель пресетов и запуска */}
      <div className="border-b border-zinc-200 bg-white p-3 shrink-0 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {presets.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setSqlQuery(preset.sql);
                  setCurrentPage(1);
                  onRunQuery(preset.sql);
                }}
                className="px-2 py-1 rounded text-xs font-mono border border-zinc-200 bg-zinc-50 hover:bg-zinc-100 hover:border-zinc-300 text-zinc-700 transition-colors cursor-pointer"
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            {queryHistory.length > 0 && (
              <button
                type="button"
                onClick={() => setShowHistory((v) => !v)}
                className={`inline-flex items-center gap-1 px-2 py-1.5 rounded text-xs border transition-colors cursor-pointer ${
                  showHistory
                    ? 'border-zinc-400 bg-zinc-100 text-zinc-900'
                    : 'border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-600'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                <span>История ({queryHistory.length})</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleCopySql}
              disabled={!sqlQuery.trim()}
              title="Копировать SQL"
              className="p-1.5 rounded border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-600 cursor-pointer disabled:opacity-40"
            >
              {copiedSql ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setSqlQuery('')}
              disabled={!sqlQuery}
              title="Очистить редактор"
              className="p-1.5 rounded border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-600 cursor-pointer disabled:opacity-40"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setExpandedEditor((v) => !v)}
              title={expandedEditor ? 'Свернуть редактор' : 'Увеличить редактор'}
              className="p-1.5 rounded border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-600 cursor-pointer"
            >
              {expandedEditor ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
            </button>

            <span className="text-[11px] text-zinc-400 font-mono hidden md:inline px-1">
              Ctrl+Enter
            </span>

            <button
              type="button"
              onClick={handleExplain}
              disabled={isExplaining || isRunningQuery || !sqlQuery.trim()}
              title="Показать план выполнения запроса (EXPLAIN)"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium border border-zinc-300 bg-white hover:bg-zinc-50 text-zinc-800 transition-colors cursor-pointer disabled:opacity-50"
            >
              <ListTree className="w-3.5 h-3.5 text-zinc-500" />
              <span>{isExplaining ? 'План...' : 'План'}</span>
            </button>

            <button
              type="button"
              onClick={handleRun}
              disabled={isRunningQuery || !sqlQuery.trim()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium bg-blue-600 hover:bg-blue-700 text-white transition-colors cursor-pointer disabled:opacity-50"
            >
              <Play className="w-3 h-3 fill-current" />
              <span>{isRunningQuery ? 'Выполнение...' : 'Выполнить'}</span>
            </button>
          </div>
        </div>

        {/* Выпадающая история запросов */}
        {showHistory && queryHistory.length > 0 && (
          <div className="border border-zinc-200 rounded bg-zinc-50 max-h-36 overflow-y-auto divide-y divide-zinc-200">
            {queryHistory.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSqlQuery(item.sql);
                  setShowHistory(false);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-zinc-100 flex items-center justify-between gap-3 cursor-pointer"
              >
                <span className="text-xs font-mono text-zinc-800 truncate">{item.sql}</span>
                <span className="text-[11px] font-mono text-zinc-500 shrink-0 tabular-nums">
                  {item.rowCount} стр. · {item.durationMs} мс
                </span>
              </button>
            ))}
          </div>
        )}

        {/* CodeMirror SQL Editor */}
        <div className="rounded border border-zinc-200 overflow-hidden bg-zinc-50 text-xs font-mono">
          <CodeMirror
            value={sqlQuery}
            height={expandedEditor ? '270px' : '155px'}
            extensions={editorExtensions}
            onChange={(val) => setSqlQuery(val)}
            basicSetup={{
              lineNumbers: true,
              highlightActiveLineGutter: true,
              highlightActiveLine: true,
              foldGutter: false,
            }}
            theme="light"
          />
        </div>
      </div>

      {/* Ошибка SQL */}
      {(queryError || explainError) && (
        <div className="mx-4 my-2 p-3 rounded border border-rose-200 bg-rose-50 text-rose-800 text-xs font-mono flex items-start gap-2 shrink-0">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <div className="overflow-x-auto whitespace-pre-wrap">{queryError || explainError}</div>
        </div>
      )}

      {/* План выполнения запроса (EXPLAIN) */}
      {explainOutput && (
        <div className="mx-4 my-2 rounded border border-zinc-200 bg-zinc-50 shrink-0 overflow-hidden">
          <div className="px-3 py-1.5 border-b border-zinc-200 bg-zinc-100/70 flex items-center justify-between text-[11px] font-mono text-zinc-700">
            <span>План выполнения (EXPLAIN) · {explainOutput.durationMs} мс</span>
            <button
              type="button"
              onClick={() => setExplainOutput(null)}
              className="p-0.5 rounded hover:bg-zinc-200 text-zinc-500 cursor-pointer"
              aria-label="Закрыть план запроса"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <pre className="p-3 text-[11px] font-mono text-zinc-800 overflow-auto max-h-44 leading-[1.35] whitespace-pre">
            {explainOutput.text}
          </pre>
        </div>
      )}

      {/* Строка статуса результатов */}
      <div className="h-9 border-b border-zinc-200 bg-zinc-50 px-4 flex items-center justify-between shrink-0 text-xs font-mono text-zinc-600">
        <div className="flex items-center gap-3">
          <span className="font-semibold text-zinc-800 font-sans">Результат</span>
          {queryResult && (
            <>
              <span className="text-zinc-300">|</span>
              <span className="tabular-nums">
                {queryResult.rowCount.toLocaleString('ru-RU')} строк
              </span>
              <span className="text-zinc-300">|</span>
              <span className="flex items-center gap-1 text-zinc-500 tabular-nums">
                <Clock className="w-3 h-3 text-zinc-400" />
                {queryResult.durationMs} мс
              </span>
            </>
          )}
        </div>

        {queryResult && queryResult.rows.length > 0 && (
          <div className="flex items-center gap-3">
            {totalPages > 1 && (
              <div className="flex items-center gap-1 text-xs">
                <button
                  type="button"
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={currentPage === 1}
                  className="p-1 rounded hover:bg-zinc-200 disabled:opacity-30 disabled:hover:bg-transparent cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <span className="text-[11px] tabular-nums text-zinc-500">
                  {currentPage} / {totalPages}
                </span>
                <button
                  type="button"
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  disabled={currentPage === totalPages}
                  className="p-1 rounded hover:bg-zinc-200 disabled:opacity-30 disabled:hover:bg-transparent cursor-pointer"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleExportResult('csv')}
                className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-sans font-medium border border-zinc-200 bg-white hover:bg-zinc-100 text-zinc-700 cursor-pointer"
              >
                <Download className="w-3 h-3 text-zinc-500" />
                <span>CSV</span>
              </button>
              <button
                type="button"
                onClick={() => handleExportResult('json')}
                className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-sans font-medium border border-zinc-200 bg-white hover:bg-zinc-100 text-zinc-700 cursor-pointer"
              >
                <Download className="w-3 h-3 text-zinc-500" />
                <span>JSON</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Таблица результатов */}
      <div className="flex-1 overflow-auto bg-white">
        {!queryResult || queryResult.rows.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center p-8 text-center text-zinc-400 text-xs">
            <Database className="w-7 h-7 text-zinc-300 mb-2" />
            <p className="text-zinc-600">Нет строк для отображения</p>
            <p className="text-zinc-400 text-[11px] mt-1">
              Выберите готовый запрос выше или нажмите «Выполнить» (Ctrl+Enter).
            </p>
          </div>
        ) : (
          <table className="w-full text-left text-xs border-collapse">
            <thead className="sticky top-0 z-10 bg-zinc-100 border-b border-zinc-200 text-[11px] font-mono text-zinc-600">
              <tr>
                <th className="py-2 px-3 border-r border-zinc-200 w-12 text-center text-zinc-400">
                  #
                </th>
                {queryResult.columns.map((col, idx) => {
                  const isSorted = sortCol === col;
                  return (
                    <th
                      key={col}
                      onClick={() => handleSort(col)}
                      className="py-2 px-3 border-r border-zinc-200 whitespace-nowrap cursor-pointer hover:bg-zinc-200/60 select-none"
                      title="Нажмите для сортировки"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-zinc-800">{col}</span>
                          <span className="text-[10px] text-zinc-400 uppercase font-normal">
                            {queryResult.columnTypes[idx]}
                          </span>
                        </div>
                        {isSorted && sortDir === 'asc' ? (
                          <ArrowUp className="w-3 h-3 text-blue-600 shrink-0" />
                        ) : isSorted && sortDir === 'desc' ? (
                          <ArrowDown className="w-3 h-3 text-blue-600 shrink-0" />
                        ) : (
                          <ArrowUpDown className="w-3 h-3 text-zinc-300 shrink-0" />
                        )}
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 font-mono text-zinc-800">
              {paginatedRows.map((row, rowIdx) => {
                const absRowIndex = (currentPage - 1) * pageSize + rowIdx + 1;
                return (
                  <tr key={absRowIndex} className="hover:bg-zinc-50/80 transition-colors">
                    <td className="py-1.5 px-3 border-r border-zinc-100 text-center text-[10px] text-zinc-400 tabular-nums">
                      {absRowIndex}
                    </td>
                    {queryResult.columns.map((col) => {
                      const val = row[col];
                      const isNull = val === null || val === undefined;
                      const formatted = formatCellValue(val);
                      return (
                        <td
                          key={col}
                          className={`py-1.5 px-3 border-r border-zinc-100 whitespace-nowrap tabular-nums max-w-xs truncate ${
                            isNull ? 'text-zinc-300 italic' : ''
                          }`}
                          title={formatted}
                        >
                          {formatted}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
