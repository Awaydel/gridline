import React, { useState, useEffect } from 'react';
import {
  TableProfile,
  CleaningActionType,
  QueryResult,
  duckdbManager,
} from '../lib/duckdb';
import { hasOuterWhitespace } from '../lib/formatters';
import {
  Download,
  RefreshCw,
  Scissors,
  Filter,
  Eraser,
  AlertCircle,
  Table2,
  Check,
  Eye,
  BarChart,
  RotateCcw,
  BarChart2,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';

interface DataQualityTabProps {
  profile: TableProfile | null;
  isLoading: boolean;
  onRefreshProfile: () => void;
  onOpenChart?: () => void;
}

type ProfileSubView = 'stats' | 'preview';

export const DataQualityTab: React.FC<DataQualityTabProps> = ({
  profile,
  isLoading,
  onRefreshProfile,
  onOpenChart,
}) => {
  const [cleaningAction, setCleaningAction] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [lastActionNote, setLastActionNote] = useState<string | null>(null);
  const [lastExecutedSql, setLastExecutedSql] = useState<string | null>(null);
  const [subView, setSubView] = useState<ProfileSubView>('stats');
  const [previewData, setPreviewData] = useState<QueryResult | null>(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);

  useEffect(() => {
    let active = true;
    if (!profile) {
      setPreviewData(null);
      return;
    }

    setIsLoadingPreview(true);
    duckdbManager
      .getTablePreview(profile.tableName, 25)
      .then((res) => {
        if (active) setPreviewData(res);
      })
      .catch(() => {
        if (active) setPreviewData(null);
      })
      .finally(() => {
        if (active) setIsLoadingPreview(false);
      });

    return () => {
      active = false;
    };
  }, [profile]);

  if (!profile) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-zinc-500">
        <Table2 className="w-8 h-8 text-zinc-300 mb-3" />
        <h3 className="text-sm font-medium text-zinc-800 mb-1">Таблица не выбрана</h3>
        <p className="text-xs text-zinc-500 max-w-sm leading-relaxed">
          Выберите таблицу слева в списке или загрузите CSV / JSON, чтобы посмотреть статистику по колонкам и очистить данные.
        </p>
      </div>
    );
  }

  const handleAction = async (action: CleaningActionType, label: string) => {
    const prevRows = profile.totalRows;
    try {
      setActionError(null);
      setLastActionNote(null);
      setCleaningAction(action);
      const sql = await duckdbManager.applyCleaningAction(profile.tableName, action);
      const updated = await duckdbManager.getTableProfile(profile.tableName);
      const delta =
        updated.totalRows !== prevRows
          ? ` (${prevRows} → ${updated.totalRows} стр.)`
          : '';
      setLastActionNote(`${label}${delta}`);
      setLastExecutedSql(sql || null);
      onRefreshProfile();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setActionError(msg);
    } finally {
      setCleaningAction(null);
    }
  };

  const handleUndo = async () => {
    try {
      setActionError(null);
      setCleaningAction('undo');
      await duckdbManager.undoLastCleaning(profile.tableName);
      setLastActionNote('Изменения отменены');
      setLastExecutedSql(null);
      onRefreshProfile();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setActionError(msg);
    } finally {
      setCleaningAction(null);
    }
  };

  const handleExportCleaned = async (format: 'csv' | 'json') => {
    try {
      setActionError(null);
      if (format === 'json') {
        await duckdbManager.exportTableToJson(profile.tableName);
      } else {
        await duckdbManager.exportTableToCsv(profile.tableName);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setActionError(msg);
    }
  };

  const formatVal = (v: unknown): string => {
    if (v === null || v === undefined) return '—';
    if (typeof v === 'number') {
      return Number.isInteger(v) ? v.toString() : v.toFixed(2);
    }
    return String(v);
  };

  return (
    <div className="flex-1 overflow-y-auto p-5 space-y-5">
      {/* Заголовок таблицы */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h2 className="text-base font-semibold text-zinc-900 font-mono">
            {profile.tableName}
          </h2>
          <span className="text-[11px] px-2 py-0.5 rounded bg-zinc-100 text-zinc-600 font-mono border border-zinc-200 tabular-nums">
            {profile.totalRows.toLocaleString('ru-RU')} × {profile.totalColumns}
          </span>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          {onOpenChart && (
            <button
              type="button"
              onClick={onOpenChart}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium border border-blue-200 bg-blue-50/70 hover:bg-blue-100/70 text-blue-700 cursor-pointer disabled:opacity-50"
              title="Перейти к построению графика по этой таблице"
            >
              <BarChart2 className="w-3.5 h-3.5" />
              <span>Построить график</span>
            </button>
          )}

          <button
            type="button"
            onClick={onRefreshProfile}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium border border-zinc-300 bg-white hover:bg-zinc-50 text-zinc-700 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-zinc-500 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Обновить</span>
          </button>
        </div>
      </div>

      {/* Понятное резюме состояния таблицы */}
      {profile.duplicateRows > 0 || profile.missingCellsCount > 0 ? (
        <div className="px-3.5 py-2.5 rounded border border-amber-200 bg-amber-50/70 text-amber-900 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            В таблице найдены недочёты: <strong>{profile.duplicateRows}</strong> дубл. и{' '}
            <strong>{profile.missingCellsCount}</strong> пустых ячеек (NULL). При необходимости
            очистите их кнопками ниже или посмотрите строки в «Первые 25 строк».
          </span>
        </div>
      ) : (
        <div className="px-3.5 py-2.5 rounded border border-emerald-200 bg-emerald-50/70 text-emerald-900 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>
            Дубликатов и пропущенных значений (NULL) не обнаружено — таблица готова к анализу и выгрузке.
          </span>
        </div>
      )}

      {/* Сводная полоса метрик */}
      <div className="grid grid-cols-2 sm:grid-cols-5 border border-zinc-200 rounded bg-white divide-y sm:divide-y-0 sm:divide-x divide-zinc-200">
        <div className="p-3.5">
          <div className="text-[11px] font-medium text-zinc-500">Строк</div>
          <div className="text-lg font-semibold font-mono text-zinc-900 mt-0.5 tabular-nums">
            {profile.totalRows.toLocaleString('ru-RU')}
          </div>
        </div>

        <div className="p-3.5">
          <div className="text-[11px] font-medium text-zinc-500">Колонок</div>
          <div className="text-lg font-semibold font-mono text-zinc-900 mt-0.5 tabular-nums">
            {profile.totalColumns}
          </div>
        </div>

        <div className="p-3.5">
          <div className="text-[11px] font-medium text-zinc-500">Полных дубликатов</div>
          <div
            className={`text-lg font-semibold font-mono mt-0.5 tabular-nums ${
              profile.duplicateRows > 0 ? 'text-amber-700' : 'text-zinc-900'
            }`}
          >
            {profile.duplicateRows.toLocaleString('ru-RU')}
          </div>
        </div>

        <div className="p-3.5">
          <div className="text-[11px] font-medium text-zinc-500">Пропусков (NULL)</div>
          <div
            className={`text-lg font-semibold font-mono mt-0.5 tabular-nums ${
              profile.missingCellsCount > 0 ? 'text-amber-700' : 'text-zinc-900'
            }`}
          >
            {profile.missingCellsCount.toLocaleString('ru-RU')}{' '}
            <span className="text-xs font-normal text-zinc-500">
              ({profile.missingCellsPercentage}%)
            </span>
          </div>
        </div>

        <div className="p-3.5 col-span-2 sm:col-span-1">
          <div className="text-[11px] font-medium text-zinc-500">Заполненность</div>
          <div className="text-lg font-semibold font-mono text-zinc-900 mt-0.5 tabular-nums">
            {profile.completenessPercentage}%
          </div>
        </div>
      </div>

      {/* Панель преобразований таблицы */}
      <div className="p-3.5 rounded border border-zinc-200 bg-white space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-medium text-zinc-800">Очистка таблицы</span>
          {lastActionNote && (
            <span className="inline-flex items-center gap-1 text-[11px] font-mono text-emerald-700">
              <Check className="w-3 h-3" />
              {lastActionNote}
            </span>
          )}
        </div>

        {actionError && (
          <div className="p-2.5 rounded border border-rose-200 bg-rose-50 text-rose-800 text-xs font-mono flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span>{actionError}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleAction('remove_duplicates', 'Дубликаты удалены')}
            disabled={isLoading || profile.duplicateRows === 0 || cleaningAction !== null}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium border border-zinc-200 bg-zinc-50 hover:bg-zinc-100 text-zinc-800 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            title="CREATE OR REPLACE TABLE ... AS SELECT DISTINCT *"
          >
            <Scissors className="w-3.5 h-3.5 text-zinc-500" />
            <span>Удалить дубликаты</span>
            {profile.duplicateRows > 0 && (
              <span className="px-1.5 py-0.2 bg-amber-100 text-amber-800 rounded font-mono text-[10px] tabular-nums">
                {profile.duplicateRows}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => handleAction('drop_nulls', 'Строки с NULL удалены')}
            disabled={isLoading || profile.missingCellsCount === 0 || cleaningAction !== null}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium border border-zinc-200 bg-zinc-50 hover:bg-zinc-100 text-zinc-800 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            title="Удалить строки, где хотя бы одно поле равно NULL"
          >
            <Filter className="w-3.5 h-3.5 text-zinc-500" />
            <span>Удалить строки с NULL</span>
          </button>

          <button
            type="button"
            onClick={() => handleAction('trim_whitespace', 'Лишние пробелы обрезаны')}
            disabled={isLoading || cleaningAction !== null}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium border border-zinc-200 bg-zinc-50 hover:bg-zinc-100 text-zinc-800 transition-colors cursor-pointer disabled:opacity-40"
            title="TRIM() для всех строковых колонок (VARCHAR)"
          >
            <Eraser className="w-3.5 h-3.5 text-zinc-500" />
            <span>Убрать пробелы по краям</span>
          </button>

          {duckdbManager.hasUndoSnapshot(profile.tableName) && (
            <button
              type="button"
              onClick={handleUndo}
              disabled={isLoading || cleaningAction !== null}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium border border-zinc-300 bg-white hover:bg-zinc-50 text-zinc-700 transition-colors cursor-pointer disabled:opacity-40"
              title="Вернуть таблицу к состоянию до последнего действия очистки"
            >
              <RotateCcw className="w-3.5 h-3.5 text-zinc-500" />
              <span>Отменить</span>
            </button>
          )}

          <div className="flex items-center gap-1.5 sm:ml-auto">
            <button
              type="button"
              onClick={() => handleExportCleaned('csv')}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium border border-zinc-300 bg-white hover:bg-zinc-50 text-zinc-800 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-zinc-500" />
              <span>CSV</span>
            </button>
            <button
              type="button"
              onClick={() => handleExportCleaned('json')}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium border border-zinc-300 bg-white hover:bg-zinc-50 text-zinc-800 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-zinc-500" />
              <span>JSON</span>
            </button>
          </div>
        </div>

        {lastExecutedSql && (
          <div className="px-2.5 py-1.5 rounded bg-zinc-50 border border-zinc-200 text-[11px] font-mono text-zinc-600 truncate" title={lastExecutedSql}>
            SQL: {lastExecutedSql}
          </div>
        )}
      </div>

      {/* Таблица статистики / Предпросмотра строк */}
      <div className="rounded border border-zinc-200 bg-white overflow-hidden">
        <div className="px-3 py-2 border-b border-zinc-200 bg-zinc-50 flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1 bg-white p-0.5 rounded border border-zinc-200">
            <button
              type="button"
              onClick={() => setSubView('stats')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-colors cursor-pointer ${
                subView === 'stats'
                  ? 'bg-zinc-900 text-white'
                  : 'text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100'
              }`}
            >
              <BarChart className="w-3.5 h-3.5" />
              <span>Статистика колонок</span>
            </button>

            <button
              type="button"
              onClick={() => setSubView('preview')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-colors cursor-pointer ${
                subView === 'preview'
                  ? 'bg-zinc-900 text-white'
                  : 'text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Первые 25 строк</span>
            </button>
          </div>

          <span className="text-[11px] font-mono text-zinc-500 tabular-nums">
            {subView === 'stats'
              ? `${profile.columns.length} колонок`
              : `${previewData?.rows.length ?? 0} из ${profile.totalRows} стр.`}
          </span>
        </div>

        {subView === 'stats' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-zinc-200 bg-zinc-50/70 text-[11px] font-medium text-zinc-500 font-mono">
                  <th className="py-2 px-3">Колонка</th>
                  <th className="py-2 px-3">Тип</th>
                  <th className="py-2 px-3 text-right">NULL</th>
                  <th className="py-2 px-3 text-right">Уникальных</th>
                  <th className="py-2 px-3 text-right">Мин</th>
                  <th className="py-2 px-3 text-right">Медиана (p50)</th>
                  <th className="py-2 px-3 text-right">Среднее</th>
                  <th className="py-2 px-3 text-right">Макс</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 font-mono text-zinc-800">
                {profile.columns.map((col) => {
                  const fillWidth = Math.max(0, Math.min(100, 100 - col.nullPercentage));
                  return (
                    <tr key={col.columnName} className="hover:bg-zinc-50/80 transition-colors">
                      <td className="py-2 px-3 font-medium text-zinc-900">{col.columnName}</td>
                      <td className="py-2 px-3 text-zinc-500 text-[11px]">
                        <span className="px-1.5 py-0.5 rounded bg-zinc-100 border border-zinc-200">
                          {col.columnType}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-right tabular-nums">
                        <div className="inline-flex items-center justify-end gap-2">
                          <span
                            className={
                              col.nullCount > 0 ? 'text-amber-700 font-medium' : 'text-zinc-500'
                            }
                          >
                            {col.nullCount} ({col.nullPercentage}%)
                          </span>
                          <span
                            className="w-10 h-1.5 bg-zinc-100 rounded-full overflow-hidden hidden md:inline-block"
                            title={`Заполнено ${fillWidth.toFixed(1)}%`}
                          >
                            <span
                              className={`block h-full ${
                                col.nullCount > 0 ? 'bg-amber-500' : 'bg-zinc-400'
                              }`}
                              style={{ width: `${fillWidth}%` }}
                            />
                          </span>
                        </div>
                      </td>
                      <td className="py-2 px-3 text-right tabular-nums text-zinc-700">
                        {col.approxUnique.toLocaleString('ru-RU')}
                      </td>
                      <td
                        className="py-2 px-3 text-right tabular-nums text-zinc-600 max-w-[130px] truncate"
                        title={formatVal(col.min)}
                      >
                        {formatVal(col.min)}
                      </td>
                      <td
                        className="py-2 px-3 text-right tabular-nums text-zinc-600 max-w-[110px] truncate"
                        title={formatVal(col.q50)}
                      >
                        {formatVal(col.q50)}
                      </td>
                      <td
                        className="py-2 px-3 text-right tabular-nums text-zinc-600 max-w-[110px] truncate"
                        title={formatVal(col.avg)}
                      >
                        {formatVal(col.avg)}
                      </td>
                      <td
                        className="py-2 px-3 text-right tabular-nums text-zinc-600 max-w-[130px] truncate"
                        title={formatVal(col.max)}
                      >
                        {formatVal(col.max)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            {isLoadingPreview ? (
              <div className="p-6 text-center text-xs font-mono text-zinc-400">
                Загрузка строк...
              </div>
            ) : !previewData || previewData.rows.length === 0 ? (
              <div className="p-6 text-center text-xs font-mono text-zinc-400">
                Таблица пуста
              </div>
            ) : (
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-zinc-200 bg-zinc-50/70 text-[11px] font-medium text-zinc-600 font-mono">
                    <th className="py-2 px-3 border-r border-zinc-200 w-10 text-center text-zinc-400">
                      #
                    </th>
                    {previewData.columns.map((col) => (
                      <th key={col} className="py-2 px-3 border-r border-zinc-200 whitespace-nowrap">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 font-mono text-zinc-800">
                  {previewData.rows.map((row, idx) => (
                    <tr key={idx} className="hover:bg-zinc-50/80 transition-colors">
                      <td className="py-1.5 px-3 border-r border-zinc-100 text-center text-[10px] text-zinc-400 tabular-nums">
                        {idx + 1}
                      </td>
                      {previewData.columns.map((col) => {
                        const val = row[col];
                        const isNull = val === null || val === undefined;
                        const dirtySpaces = !isNull && hasOuterWhitespace(val);
                        const text = isNull ? 'NULL' : String(val);

                        return (
                          <td
                            key={col}
                            className={`py-1.5 px-3 border-r border-zinc-100 whitespace-nowrap tabular-nums max-w-[220px] truncate ${
                              isNull
                                ? 'text-zinc-300 italic'
                                : dirtySpaces
                                ? 'bg-amber-50/80 text-amber-900'
                                : ''
                            }`}
                            title={
                              dirtySpaces
                                ? `Лишние пробелы по краям: "${text}"`
                                : text
                            }
                          >
                            {dirtySpaces ? `"${text}"` : text}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
