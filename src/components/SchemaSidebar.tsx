import React, { useState } from 'react';
import { TableMetadata } from '../lib/duckdb';
import { ChevronRight, ChevronDown, Table2, Trash2, Search } from 'lucide-react';

interface SchemaSidebarProps {
  tables: TableMetadata[];
  activeTable: string | null;
  engineVersion: string;
  onSelectTable: (tableName: string) => void;
  onDropTable: (tableName: string) => void;
  onPreviewTable: (tableName: string) => void;
  onInsertColumn?: (tableName: string, columnName: string) => void;
}

export const SchemaSidebar: React.FC<SchemaSidebarProps> = ({
  tables,
  activeTable,
  engineVersion,
  onSelectTable,
  onDropTable,
  onPreviewTable,
  onInsertColumn,
}) => {
  const [expandedTables, setExpandedTables] = useState<Record<string, boolean>>({
    orders: true,
    customers: true,
  });
  const [searchQuery, setSearchQuery] = useState('');

  const toggleExpand = (tableName: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setExpandedTables((prev) => ({
      ...prev,
      [tableName]: !prev[tableName],
    }));
  };

  const filteredTables = tables.filter(
    (t) =>
      t.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      t.columns.some((c) => c.name.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  return (
    <aside className="w-52 md:w-60 border-r border-zinc-200 bg-zinc-50 flex flex-col h-full shrink-0 select-none">
      <div className="p-3 border-b border-zinc-200">
        <div className="flex items-center justify-between mb-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
            Таблицы БД
          </span>
          <span className="text-[11px] font-mono text-zinc-500 bg-zinc-200/70 px-1.5 py-0.5 rounded tabular-nums">
            {tables.length}
          </span>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Фильтр таблиц и полей..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full text-xs pl-8 pr-2.5 py-1.5 rounded border border-zinc-200 bg-white placeholder-zinc-400 focus:outline-none focus:border-zinc-400 text-zinc-800"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {tables.length === 0 ? (
          <div className="p-4 text-center">
            <p className="text-xs text-zinc-500 mb-1">Таблицы не загружены</p>
            <p className="text-[11px] text-zinc-400 leading-relaxed">
              Нажмите «Примеры данных» или перетащите CSV / JSON в окно браузера.
            </p>
          </div>
        ) : filteredTables.length === 0 ? (
          <div className="p-4 text-center text-xs text-zinc-400">
            Ничего не найдено
          </div>
        ) : (
          filteredTables.map((table) => {
            const isExpanded = expandedTables[table.name] ?? false;
            const isActive = activeTable === table.name;

            return (
              <div
                key={table.name}
                className={`rounded border transition-colors ${
                  isActive
                    ? 'border-zinc-300 bg-white'
                    : 'border-transparent hover:border-zinc-200 hover:bg-zinc-100/70'
                }`}
              >
                <div
                  onClick={() => {
                    onSelectTable(table.name);
                    onPreviewTable(table.name);
                  }}
                  className="flex items-center justify-between px-2 py-1.5 cursor-pointer group"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <button
                      type="button"
                      onClick={(e) => toggleExpand(table.name, e)}
                      className="p-0.5 hover:bg-zinc-200 rounded text-zinc-400 hover:text-zinc-700 cursor-pointer"
                      aria-label={isExpanded ? 'Свернуть колонки' : 'Развернуть колонки'}
                    >
                      {isExpanded ? (
                        <ChevronDown className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <Table2 className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                    <span className="text-xs font-mono font-medium text-zinc-800 truncate">
                      {table.name}
                    </span>
                  </div>

                  <div className="flex items-center gap-1">
                    <span className="text-[11px] font-mono text-zinc-500 px-1.5 py-0.5 rounded bg-zinc-100 tabular-nums">
                      {table.rowCount}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDropTable(table.name);
                      }}
                      title="Удалить таблицу"
                      className="opacity-0 group-hover:opacity-100 p-1 hover:bg-zinc-200 rounded text-zinc-400 hover:text-rose-600 transition-opacity cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="border-t border-zinc-100 px-2 py-1 space-y-0.5 bg-zinc-50/60">
                    {table.columns.map((col) => (
                      <button
                        key={col.name}
                        type="button"
                        onClick={() => onInsertColumn?.(table.name, col.name)}
                        title="Кликните, чтобы добавить колонку в SQL-редактор"
                        className="w-full flex items-center justify-between text-[11px] font-mono py-0.5 px-1.5 rounded hover:bg-zinc-200/60 text-left cursor-pointer"
                      >
                        <span className="text-zinc-700 truncate mr-2">{col.name}</span>
                        <span className="text-[10px] text-zinc-400 uppercase shrink-0">
                          {col.type}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      <div className="px-3 py-2 border-t border-zinc-200 bg-zinc-100/50 text-[11px] text-zinc-500 font-mono flex items-center justify-between">
        <span>Локально (WASM)</span>
        <span className="text-zinc-400">{engineVersion || 'DuckDB'}</span>
      </div>
    </aside>
  );
};
