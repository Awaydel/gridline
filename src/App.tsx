import React, { useState, useEffect, useCallback, useRef, Suspense, lazy } from 'react';
import {
  duckdbManager,
  TableMetadata,
  TableProfile,
  QueryResult,
} from './lib/duckdb';
import { ORDERS_CSV, CUSTOMERS_CSV } from './data/samples';
import { Header } from './components/Header';
import { SchemaSidebar } from './components/SchemaSidebar';
import { DataQualityTab } from './components/DataQualityTab';
import type { QueryHistoryItem } from './components/SqlWorkbenchTab';
import { FileDropOverlay } from './components/FileDropOverlay';
import { BarChart2, Loader2, AlertCircle, X, Terminal, TableProperties, PanelLeftClose, PanelLeftOpen } from 'lucide-react';

const SqlWorkbenchTab = lazy(() =>
  import('./components/SqlWorkbenchTab').then((m) => ({ default: m.SqlWorkbenchTab }))
);
const ChartBuilderTab = lazy(() =>
  import('./components/ChartBuilderTab').then((m) => ({ default: m.ChartBuilderTab }))
);

type TabType = 'quality' | 'sql' | 'chart';

export const App: React.FC = () => {
  const [tables, setTables] = useState<TableMetadata[]>([]);
  const [activeTable, setActiveTable] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabType>('quality');
  const [tableProfile, setTableProfile] = useState<TableProfile | null>(null);
  const [queryResult, setQueryResult] = useState<QueryResult | null>(null);
  const [queryError, setQueryError] = useState<string | null>(null);
  const [sqlQuery, setSqlQuery] = useState<string>('SELECT * FROM "orders" LIMIT 100;');
  const [queryHistory, setQueryHistory] = useState<QueryHistoryItem[]>([]);
  const [engineVersion, setEngineVersion] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRunningQuery, setIsRunningQuery] = useState<boolean>(false);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [appError, setAppError] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(true);
  const [chartPreferredSource, setChartPreferredSource] = useState<string | null>(null);

  const refreshTables = useCallback(async () => {
    try {
      const tbls = await duckdbManager.getTables();
      setTables(tbls);

      if (tbls.length > 0) {
        if (!activeTable || !tbls.some((t) => t.name === activeTable)) {
          setActiveTable(tbls[0].name);
        }
      } else {
        setActiveTable(null);
        setTableProfile(null);
      }
    } catch (err) {
      console.error('Не удалось обновить список таблиц:', err);
    }
  }, [activeTable]);

  const loadProfile = useCallback(async (tableName: string) => {
    setIsLoading(true);
    try {
      const prof = await duckdbManager.getTableProfile(tableName);
      setTableProfile(prof);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setAppError(`Ошибка профилирования «${tableName}»: ${msg}`);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const executeQuery = useCallback(async (sql: string) => {
    setIsRunningQuery(true);
    setQueryError(null);
    try {
      const res = await duckdbManager.runQuery(sql);
      setQueryResult(res);
      setChartPreferredSource('query');
      setQueryHistory((prev) => {
        const trimmed = sql.trim();
        const filtered = prev.filter((h) => h.sql !== trimmed);
        return [
          {
            id: Date.now(),
            sql: trimmed,
            durationMs: res.durationMs,
            rowCount: res.rowCount,
          },
          ...filtered,
        ].slice(0, 15);
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      setQueryError(message);
    } finally {
      setIsRunningQuery(false);
    }
  }, []);

  const handleLoadSamples = useCallback(async () => {
    setIsLoading(true);
    setAppError(null);
    try {
      await duckdbManager.loadTextAsTable('orders', ORDERS_CSV);
      await duckdbManager.loadTextAsTable('customers', CUSTOMERS_CSV);
      const tbls = await duckdbManager.getTables();
      setTables(tbls);
      setActiveTable('orders');
      const defaultSql = 'SELECT * FROM "orders" LIMIT 100;';
      setSqlQuery(defaultSql);
      await loadProfile('orders');
      await executeQuery(defaultSql);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setAppError(`Не удалось загрузить тестовые данные: ${msg}`);
    } finally {
      setIsLoading(false);
    }
  }, [loadProfile, executeQuery]);

  useEffect(() => {
    let isMounted = true;
    (async () => {
      try {
        await duckdbManager.getDB();
        const ver = await duckdbManager.getEngineVersion();
        if (isMounted) {
          setEngineVersion(ver);
          await handleLoadSamples();
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (isMounted) {
          setAppError(`Ошибка инициализации DuckDB-Wasm: ${msg}`);
          setIsLoading(false);
        }
      }
    })();
    return () => {
      isMounted = false;
    };
  }, [handleLoadSamples]);

  useEffect(() => {
    if (activeTable) {
      loadProfile(activeTable);
    }
  }, [activeTable, loadProfile]);

  const handleDropTable = async (tableName: string) => {
    try {
      await duckdbManager.dropTable(tableName);
      await refreshTables();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setAppError(`Не удалось удалить таблицу «${tableName}»: ${msg}`);
    }
  };

  const handlePreviewTable = (tableName: string) => {
    setActiveTable(tableName);
    const previewSql = `SELECT * FROM "${tableName}" LIMIT 100;`;
    setSqlQuery(previewSql);
    executeQuery(previewSql);
  };

  const handleInsertColumn = (_tableName: string, columnName: string) => {
    setActiveTab('sql');
    setSqlQuery((prev) => {
      const separator = prev.trim().length > 0 && !prev.endsWith(' ') && !prev.endsWith('\n') ? ' ' : '';
      return `${prev}${separator}"${columnName}"`;
    });
  };

  const handleFileUpload = useCallback(
    async (fileList: FileList) => {
      setIsLoading(true);
      setAppError(null);
      try {
        let lastTableName = '';
        for (let i = 0; i < fileList.length; i++) {
          const file = fileList[i];
          lastTableName = await duckdbManager.registerAndLoadFile(file);
        }
        const tbls = await duckdbManager.getTables();
        setTables(tbls);
        if (lastTableName) {
          setActiveTable(lastTableName);
          const query = `SELECT * FROM "${lastTableName}" LIMIT 100;`;
          setSqlQuery(query);
          await executeQuery(query);
          await loadProfile(lastTableName);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setAppError(`Ошибка импорта файла: ${msg}`);
      } finally {
        setIsLoading(false);
      }
    },
    [executeQuery, loadProfile]
  );

  const handleFileUploadRef = useRef(handleFileUpload);
  handleFileUploadRef.current = handleFileUpload;

  useEffect(() => {
    const handleDragOver = (e: DragEvent) => {
      e.preventDefault();
      setIsDragging(true);
    };

    const handleDragLeave = (e: DragEvent) => {
      if (e.relatedTarget === null) {
        setIsDragging(false);
      }
    };

    const handleDrop = async (e: DragEvent) => {
      e.preventDefault();
      setIsDragging(false);
      if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
        await handleFileUploadRef.current(e.dataTransfer.files);
      }
    };

    window.addEventListener('dragover', handleDragOver);
    window.addEventListener('dragleave', handleDragLeave);
    window.addEventListener('drop', handleDrop);

    return () => {
      window.removeEventListener('dragover', handleDragOver);
      window.removeEventListener('dragleave', handleDragLeave);
      window.removeEventListener('drop', handleDrop);
    };
  }, []);

  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden bg-zinc-50">
      <FileDropOverlay isDragging={isDragging} />

      <Header
        onLoadSamples={handleLoadSamples}
        onFileUpload={handleFileUpload}
        activeTable={activeTable}
        engineVersion={engineVersion}
        isLoading={isLoading}
      />

      {appError && (
        <div className="px-4 py-2 bg-rose-50 border-b border-rose-200 text-rose-800 text-xs font-mono flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
            <span className="truncate">{appError}</span>
          </div>
          <button
            type="button"
            onClick={() => setAppError(null)}
            className="p-0.5 rounded hover:bg-rose-100 text-rose-600 cursor-pointer"
            aria-label="Скрыть ошибку"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="flex flex-1 min-h-0 overflow-hidden">
        {sidebarOpen && (
          <SchemaSidebar
            tables={tables}
            activeTable={activeTable}
            engineVersion={engineVersion}
            onSelectTable={(tableName) => setActiveTable(tableName)}
            onDropTable={handleDropTable}
            onPreviewTable={handlePreviewTable}
            onInsertColumn={handleInsertColumn}
          />
        )}

        <main className="flex-1 min-w-0 flex flex-col h-full overflow-hidden bg-white">
          {/* Вкладки */}
          <div className="h-10 border-b border-zinc-200 bg-zinc-50 px-3 flex items-center justify-between gap-2 shrink-0 select-none overflow-x-auto">
            <div className="flex items-center gap-1 whitespace-nowrap">
              <button
                type="button"
                onClick={() => setSidebarOpen((v) => !v)}
                title={sidebarOpen ? 'Скрыть панель таблиц' : 'Показать панель таблиц'}
                className="p-1.5 mr-1 rounded text-zinc-500 hover:text-zinc-900 hover:bg-zinc-200/70 transition-colors cursor-pointer shrink-0"
              >
                {sidebarOpen ? (
                  <PanelLeftClose className="w-3.5 h-3.5" />
                ) : (
                  <PanelLeftOpen className="w-3.5 h-3.5" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('quality')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-t text-xs font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'quality'
                    ? 'border-blue-600 text-blue-600 bg-white font-semibold'
                    : 'border-transparent text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100'
                }`}
              >
                <TableProperties className="w-3.5 h-3.5 shrink-0" />
                <span>Профиль данных</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('sql')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-t text-xs font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'sql'
                    ? 'border-blue-600 text-blue-600 bg-white font-semibold'
                    : 'border-transparent text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100'
                }`}
              >
                <Terminal className="w-3.5 h-3.5 shrink-0" />
                <span>SQL-редактор</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('chart')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-t text-xs font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'chart'
                    ? 'border-blue-600 text-blue-600 bg-white font-semibold'
                    : 'border-transparent text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100'
                }`}
              >
                <BarChart2 className="w-3.5 h-3.5 shrink-0" />
                <span>Графики</span>
              </button>
            </div>

            {isLoading && (
              <div className="flex items-center gap-1.5 text-xs text-zinc-500 font-mono">
                <Loader2 className="w-3 h-3 animate-spin text-zinc-400" />
                <span className="text-[11px]">Обработка...</span>
              </div>
            )}
          </div>

          <div className="flex-1 flex flex-col overflow-hidden relative">
            {activeTab === 'quality' && (
              <DataQualityTab
                profile={tableProfile}
                isLoading={isLoading}
                onRefreshProfile={() => {
                  if (activeTable) loadProfile(activeTable);
                  refreshTables();
                }}
                onOpenChart={() => {
                  if (activeTable) {
                    setChartPreferredSource(`table:${activeTable}`);
                  }
                  setActiveTab('chart');
                }}
              />
            )}

            {activeTab === 'sql' && (
              <Suspense
                fallback={
                  <div className="flex-1 flex items-center justify-center text-xs font-mono text-zinc-400 gap-2">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Загрузка SQL-редактора...</span>
                  </div>
                }
              >
                <SqlWorkbenchTab
                  tables={tables}
                  activeTable={activeTable}
                  queryResult={queryResult}
                  queryError={queryError}
                  isRunningQuery={isRunningQuery}
                  onRunQuery={executeQuery}
                  sqlQuery={sqlQuery}
                  setSqlQuery={setSqlQuery}
                  queryHistory={queryHistory}
                />
              </Suspense>
            )}

            {activeTab === 'chart' && (
              <Suspense
                fallback={
                  <div className="flex-1 flex items-center justify-center text-xs font-mono text-zinc-400 gap-2">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Загрузка графиков...</span>
                  </div>
                }
              >
                <ChartBuilderTab
                  queryResult={queryResult}
                  tables={tables}
                  activeTable={activeTable}
                  chartPreferredSource={chartPreferredSource}
                />
              </Suspense>
            )}
          </div>
        </main>
      </div>
    </div>
  );
};

export default App;
